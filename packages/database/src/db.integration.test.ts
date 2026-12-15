/**
 * Database integration tests (RLS, owner claim, budget enforcement).
 * Runs only when TEST_DATABASE_URL points at a disposable Postgres with all migrations applied
 * (see docs/development/SETUP.md). Every test runs in a transaction that is rolled back.
 * TEST DATA ONLY: the users and amounts below are synthetic.
 */
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import pg from "pg";

const url = process.env["TEST_DATABASE_URL"];
const OWNER = "00000000-0000-4000-8000-000000000001";
const INTRUDER = "00000000-0000-4000-8000-000000000002";
const VIEWER = "00000000-0000-4000-8000-000000000003";

describe.skipIf(!url)("database (integration, TEST DATA)", () => {
  let client: pg.Client;

  beforeAll(async () => {
    client = new pg.Client({ connectionString: url });
    await client.connect();
  });
  afterAll(async () => client?.end());

  beforeEach(async () => {
    await client.query("begin");
    await client.query("insert into auth.users (id, email) values ($1, 'owner@test.invalid'), ($2, 'intruder@test.invalid')", [OWNER, INTRUDER]);
  });
  afterEach(async () => client.query("rollback"));

  const asUser = async (id: string) => {
    await client.query("set local role authenticated");
    // Hosted Supabase reads request.jwt.claims; the bare postgres image's auth.uid() stub reads request.jwt.claim.sub.
    await client.query("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)", [
      JSON.stringify({ sub: id, role: "authenticated" }),
      id,
    ]);
  };
  const asService = async () => {
    await client.query("reset role");
    await client.query("select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true)");
  };
  /** Runs a statement expected to fail, inside a savepoint so the test transaction stays usable. */
  const expectFail = async (sql: string, params: unknown[], pattern: RegExp) => {
    await client.query("savepoint expect_fail");
    await expect(client.query(sql, params)).rejects.toThrow(pattern);
    await client.query("rollback to savepoint expect_fail");
  };
  const reserve = async (provider: string, cost: number) =>
    (await client.query<{ id: string | null }>("select app.budget_reserve($1, 'test-endpoint', $2) as id", [provider, cost])).rows[0]!.id;

  it("makes the first user the owner and seeds default budgets", async () => {
    const owner = await client.query("select user_id from app.owner");
    expect(owner.rows).toEqual([{ user_id: OWNER }]);
    const caps = await client.query("select scope, monthly_cap_usd::float as cap from public.budget_limits order by scope");
    expect(caps.rows).toEqual([
      { scope: "anthropic", cap: 4 },
      { scope: "apify", cap: 0 },
      { scope: "scrapecreators", cap: 0 },
      { scope: "total", cap: 20 },
      { scope: "x", cap: 7 },
    ]);
  });

  it("refuses a total cap above the $20 hard ceiling", async () => {
    await expectFail("update public.budget_limits set monthly_cap_usd = 25 where scope = 'total'", [], /total_hard_ceiling/);
  });

  it("server-side inserts are stamped with the owner id", async () => {
    await asService();
    await client.query("insert into public.saved_items (entity_type, entity_id) values ('topic', 'test-topic')");
    const r = await client.query("select owner_id from public.saved_items");
    expect(r.rows).toEqual([{ owner_id: OWNER }]);
  });

  it("row level security hides the owner's rows from any other account", async () => {
    await client.query("insert into public.saved_items (owner_id, entity_type, entity_id) values ($1, 'topic', 'test-topic')", [OWNER]);
    await asUser(INTRUDER);
    expect((await client.query("select * from public.saved_items")).rowCount).toBe(0);
    expect((await client.query("select * from public.budget_limits")).rowCount).toBe(0);
    await expectFail("insert into public.saved_items (owner_id, entity_type, entity_id) values ($1, 'topic', 'x')", [OWNER], /row-level security/);
    await client.query("reset role");
    await asUser(OWNER);
    expect((await client.query("select * from public.saved_items")).rowCount).toBe(1);
  });

  it("the owner can insert without specifying owner_id", async () => {
    await asUser(OWNER);
    await client.query("insert into public.saved_filters (name, view, filters) values ('test filter', 'videos', '{}')");
    expect((await client.query("select owner_id from public.saved_filters")).rows).toEqual([{ owner_id: OWNER }]);
  });

  it("signed-in users cannot call budget functions or write the usage ledger", async () => {
    await asUser(OWNER);
    await expectFail("select app.budget_reserve('x', 'e', 0.01)", [], /permission denied/);
    await expectFail("select public.svc_budget_reserve('x', 'e', 0.01)", [], /permission denied/);
    await expectFail("insert into public.api_usage (provider, endpoint, est_cost_usd, status) values ('x','e',0,'charged')", [], /row-level security/);
  });

  it("the real service_role (Edge Functions) can read and write app tables; anon gets nothing", async () => {
    await client.query("set local role service_role");
    await client.query("select value from public.app_state where key = 'monitoring_enabled'");
    await client.query("insert into public.job_runs (owner_id, job, status) values ($1, 'test-job', 'running')", [OWNER]);
    await client.query("reset role");
    await client.query("set local role anon");
    await expectFail("select * from public.app_state", [], /permission denied/);
    await client.query("reset role");
    await asUser(OWNER);
    await expectFail("insert into public.genres (slug, name) values ('test-genre', 'Test')", [], /permission denied/);
  });

  it("settling a free (zero-cost) call succeeds and keeps it out of spend", async () => {
    await asService();
    const ok = await reserve("youtube", 0);
    await client.query("select app.budget_settle($1, 0, true)", [ok]);
    const bad = await reserve("youtube", 0);
    await client.query("select app.budget_settle($1, 0, false)", [bad]);
    const rows = await client.query("select id, status from public.api_usage where id = any($1) order by id", [[ok, bad]]);
    expect(rows.rows.map((r: { status: string }) => r.status)).toEqual(["free", "failed"]);
  });

  it("OAuth tokens in Vault are reachable by Edge Functions only, never by the signed-in app", async () => {
    await client.query("set local role service_role");
    await client.query("select public.svc_vault_put('test_tokens', '{\"accessToken\":\"TEST\"}')");
    expect((await client.query("select public.svc_vault_get('test_tokens') as v")).rows[0].v).toContain("TEST");
    await client.query("reset role");
    await asUser(OWNER);
    await expectFail("select public.svc_vault_get('test_tokens')", [], /permission denied/);
    await expectFail("select * from public.oauth_states", [], /permission denied/);
  });

  it("reserves within the provider cap and blocks the request that would exceed it", async () => {
    await asService();
    expect(await reserve("x", 6.5)).not.toBeNull();
    expect(await reserve("x", 0.5)).not.toBeNull(); // exactly $7.00
    expect(await reserve("x", 0.01)).toBeNull();
    const blocked = await client.query("select reason from public.api_usage where status = 'blocked'");
    expect(blocked.rows).toEqual([{ reason: "provider monthly cap reached" }]);
  });

  it("blocks providers with a $0 cap and providers with no configured budget", async () => {
    await asService();
    expect(await reserve("apify", 0.01)).toBeNull();
    expect(await reserve("unknown-provider", 0.01)).toBeNull();
    expect(await reserve("unknown-provider", 0)).not.toBeNull(); // free calls are logged, never blocked
  });

  it("enforces the total ceiling across providers", async () => {
    await asService();
    await client.query("update public.budget_limits set monthly_cap_usd = 20 where scope in ('x','anthropic')");
    expect(await reserve("x", 15)).not.toBeNull();
    expect(await reserve("anthropic", 5.01)).toBeNull();
    const r = await client.query("select reason from public.api_usage where status = 'blocked'");
    expect(r.rows[0]).toEqual({ reason: "total monthly cap reached" });
  });

  it("releases a failed reservation and counts actual cost when charged", async () => {
    await asService();
    const a = await reserve("anthropic", 3);
    await client.query("select app.budget_settle($1, null, false)", [a]);
    const b = await reserve("anthropic", 3.5); // allowed because the failed one was released
    expect(b).not.toBeNull();
    await client.query("select app.budget_settle($1, 1.25, true)", [b]);
    await asUser(OWNER);
    const status = await client.query("select scope, spent_usd::float as spent from public.budget_status() where scope in ('anthropic','total')");
    expect(status.rows).toEqual([
      { scope: "total", spent: 1.25 },
      { scope: "anthropic", spent: 1.25 },
    ]);
  });

  it("blocks all optional paid requests when the owner turns them off", async () => {
    await asService();
    await client.query("update public.app_state set value = 'false' where key = 'optional_paid_enabled'");
    expect(await reserve("x", 0.01)).toBeNull();
  });

  it("retention deletes YouTube data older than 30 days and rolls up other platforms", async () => {
    await asService();
    const ins = async (platform: string, ext: string, retention: string, lastSeenDaysAgo: number) =>
      (await client.query<{ id: string }>(
        `insert into public.content_items (platform_id, content_type, external_id, url, retention_class, last_seen_at)
         values ($1, 'video', $2, 'https://example.test/' || $2, $3, now() - make_interval(days => $4)) returning id`,
        [platform, ext, retention, lastSeenDaysAgo],
      )).rows[0]!.id;
    const oldYt = await ins("youtube", "TEST-old", "youtube_30d", 31);
    const freshYt = await ins("youtube", "TEST-fresh", "youtube_30d", 1);
    const tw = await ins("twitch", "TEST-tw", "standard", 0);
    for (const [id, hoursAgo, views] of [[freshYt, 24 * 31, 1], [freshYt, 1, 2], [tw, 2, 10], [tw, 1, 15]] as const) {
      await client.query(
        "insert into public.content_observations (item_id, observed_at, views, source_provider, source_endpoint) values ($1, now() - make_interval(hours => $2), $3, 'test', 'test')",
        [id, hoursAgo, views],
      );
    }
    await client.query("select app.rollup_and_retention()");
    const items = await client.query("select external_id from public.content_items order by external_id");
    expect(items.rows.map((r) => r.external_id)).toEqual(["TEST-fresh", "TEST-tw"]);
    expect((await client.query("select views from public.content_observations where item_id = $1", [freshYt])).rows).toEqual([{ views: "2" }]);
    const daily = await client.query("select views_last, n_obs from public.content_observations_daily where item_id = $1", [tw]);
    expect(daily.rows.length).toBeGreaterThanOrEqual(1);
    expect(daily.rows.some((r) => r.views_last === "15")).toBe(true);
    void oldYt;
  });
  it("trend engine scores items from real deltas, flags regressions, and builds hashtag topics and genre popularity", async () => {
    await asService();
    const creators: string[] = [];
    for (const n of [1, 2, 3]) {
      creators.push((await client.query<{ id: string }>(
        "insert into public.creators (platform_id, external_id) values ('youtube', $1) returning id", [`TEST-c${n}`])).rows[0]!.id);
    }
    const tag = (await client.query<{ id: string }>("insert into public.hashtags (platform_id, tag) values ('youtube', 'testtrend') returning id")).rows[0]!.id;
    const stopTag = (await client.query<{ id: string }>("insert into public.hashtags (platform_id, tag) values ('youtube', 'shorts') returning id")).rows[0]!.id;
    // 12 synthetic videos: views 2h ago and now. TEST-v0 is small but explodes; TEST-v11 goes down (regression).
    const ids: string[] = [];
    for (let n = 0; n < 12; n++) {
      const id = (await client.query<{ id: string }>(
        `insert into public.content_items (platform_id, content_type, external_id, url, creator_id, category_hint, published_at, last_seen_at)
         values ('youtube', 'video', $1, 'https://example.test/' || $1, $2, '20', now() - interval '2 days', now()) returning id`,
        [`TEST-v${n}`, creators[n % 3]])).rows[0]!.id;
      ids.push(id);
      const before = n === 0 ? 100 : 100_000 * (n + 1);
      const after = n === 0 ? 50_000 : n === 11 ? before - 10 : before + 1_000 * n;
      for (const [hoursAgo, views] of [[2, before], [0, after]] as const) {
        await client.query(
          "insert into public.content_observations (item_id, observed_at, views, likes, source_provider, source_endpoint) values ($1, now() - make_interval(hours => $2), $3, $4, 'test', 'test')",
          [id, hoursAgo, views, Math.floor(views / 50)]);
      }
      if (n < 4) await client.query("insert into public.item_hashtags (item_id, hashtag_id) values ($1, $2), ($1, $3)", [id, tag, stopTag]);
    }
    const res = (await client.query("select app.compute_trends() as r")).rows[0].r;
    expect(res.items_scored).toBe(12);

    const score = async (ext: string) => (await client.query(
      "select s.* from public.item_scores s join public.content_items i on i.id = s.item_id where i.external_id = $1", [ext])).rows[0];
    const early = await score("TEST-v0");
    expect(early.stage).toBe("early");
    expect(early.components.basis).toBe("interval");
    expect(early.velocity).toBeCloseTo((50_000 - 100) / 2, 0);
    const regressed = await score("TEST-v11");
    expect(regressed.velocity).toBeNull();
    expect(regressed.confidence).toBe("insufficient");
    expect((await client.query("select count(*)::int as n from public.data_quality_flags where flag = 'metric_regression'")).rows[0].n).toBe(1);

    const topics = await client.query("select t.key, o.stage, o.source_count from public.topics t join public.topic_observations o on o.topic_id = t.id");
    expect(topics.rows.map((r) => r.key)).toEqual(["hashtag:youtube:testtrend"]); // stop-listed #shorts is ignored
    expect(topics.rows[0].source_count).toBe(3);

    const genres = await client.query("select slug, (stage_mix->>'items')::int as items from public.genre_popularity_latest");
    expect(genres.rows).toEqual([{ slug: "gaming", items: 12 }]);

    // The desktop app reads through security-invoker views as the signed-in owner; other accounts see nothing.
    await asUser(OWNER);
    const top = await client.query("select title, stage, genre_slug, views from public.v_trending_items order by score desc");
    expect(top.rows).toHaveLength(12);
    expect(top.rows.every((r) => r.genre_slug === "gaming")).toBe(true);
    expect((await client.query("select count(*)::int as n from public.v_rising_creators")).rows[0].n).toBe(3);
    expect((await client.query("select label from public.v_topics_latest")).rows).toEqual([{ label: "#testtrend" }]);
    await client.query("reset role");
    await asUser(INTRUDER);
    expect((await client.query("select count(*)::int as n from public.v_trending_items")).rows[0].n).toBe(0);
  });
  it("creator scores combine real follower growth with item scores and appear in v_rising_creators", async () => {
    await asService();
    const ids: string[] = [];
    for (let n = 0; n < 9; n++) {
      const c = (await client.query<{ id: string }>(
        "insert into public.creators (platform_id, external_id, avatar_url) values ('youtube', $1, 'https://example.test/av.jpg') returning id", [`TEST-cr${n}`])).rows[0]!.id;
      ids.push(c);
      const item = (await client.query<{ id: string }>(
        `insert into public.content_items (platform_id, content_type, external_id, url, creator_id, published_at, last_seen_at)
         values ('youtube', 'video', $1, 'https://example.test/' || $1, $2, now() - interval '1 day', now()) returning id`, [`TEST-cv${n}`, c])).rows[0]!.id;
      for (const [h, v] of [[2, 1000], [0, 2000 + n]] as const) {
        await client.query("insert into public.content_observations (item_id, observed_at, views, source_provider, source_endpoint) values ($1, now() - make_interval(hours => $2), $3, 'test', 'test')", [item, h, v]);
      }
      // Creator 0 doubles its subscribers in a day; others grow under 1%. Creator 8 has no earlier snapshot.
      const prev = 10_000 * (n + 1);
      const now = n === 0 ? prev * 2 : prev + 37 * n * n;
      if (n !== 8) await client.query("insert into public.creator_observations (creator_id, observed_at, followers, source_provider, source_endpoint) values ($1, now() - interval '24 hours', $2, 'test', 'test')", [c, prev]);
      await client.query("insert into public.creator_observations (creator_id, observed_at, followers, source_provider, source_endpoint) values ($1, now() - interval '1 hour', $2, 'test', 'test')", [c, now]);
    }
    await client.query("select app.compute_trends()");
    const res = (await client.query("select app.compute_creator_scores() as r")).rows[0].r;
    expect(res.creators_scored).toBe(9);
    const s = async (i: number) => (await client.query("select * from public.creator_scores where creator_id = $1", [ids[i]])).rows[0];
    const star = await s(0);
    expect(star.growth_rate).toBeCloseTo(1, 5);
    expect(Number(star.components.followers_per_day)).toBeGreaterThan(9000);
    const noHistory = await s(8);
    expect(noHistory.growth_rate).toBeNull();
    expect(noHistory.components.growth_component).toBeNull();
    expect(Number(star.score)).toBeGreaterThan(Number((await s(1)).score));

    await asUser(OWNER);
    const rows = (await client.query("select creator_id, creator_score, followers, follower_growth_rate, avatar_url from public.v_rising_creators order by creator_score desc")).rows;
    expect(rows).toHaveLength(9);
    expect(rows.filter((r) => r.follower_growth_rate !== null)).toHaveLength(8);
    const fastest = [...rows].sort((a, b) => Number(b.follower_growth_rate ?? -1) - Number(a.follower_growth_rate ?? -1))[0];
    expect(fastest.creator_id).toBe(ids[0]);
    expect(Number(fastest.followers)).toBe(20_000);
    expect(fastest.avatar_url).toBe("https://example.test/av.jpg");
    const comp = (await client.query("select (components->>'growth_component')::float as g from public.creator_scores order by g desc nulls last limit 1")).rows[0];
    expect(comp.g).toBeGreaterThan(99);
  });
  it("data-quality checks flag stale or failing collectors, implausible jumps and impossible engagement, and resolve when healthy", async () => {
    await asService();
    await client.query("delete from public.job_runs where job in ('collect-youtube', 'collect-twitch', 'collect-own')");
    // YouTube last succeeded 10h ago (schedule 3h) -> stale. Twitch failed 3 times in a row. collect-own never ran -> not flagged.
    await client.query("insert into public.job_runs (job, status, started_at, finished_at) values ('collect-youtube', 'succeeded', now() - interval '10 hours', now() - interval '10 hours')");
    for (const h of [1, 2, 3]) {
      await client.query("insert into public.job_runs (job, platform_id, status, started_at, finished_at, error) values ('collect-twitch', 'twitch', 'failed', now() - make_interval(hours => $1), now(), 'TEST')", [h]);
    }
    const item = (await client.query<{ id: string }>(
      "insert into public.content_items (platform_id, content_type, external_id, url, last_seen_at) values ('youtube', 'video', 'TEST-dq', 'https://example.test/dq', now()) returning id")).rows[0]!.id;
    for (const [h, v, l] of [[2, 2000, 10], [0, 500_000, 900_000]] as const) {
      await client.query("insert into public.content_observations (item_id, observed_at, views, likes, source_provider, source_endpoint) values ($1, now() - make_interval(hours => $2), $3, $4, 'test', 'test')", [item, h, v, l]);
    }
    const r1 = (await client.query("select app.check_data_quality() as r")).rows[0].r;
    expect(r1.new_flags).toBe(4);
    const again = (await client.query("select app.check_data_quality() as r")).rows[0].r;
    expect(again.new_flags).toBe(0); // no duplicates while a flag is open

    await asUser(OWNER);
    const open = (await client.query("select entity_id, flag, severity, item_title from public.v_data_quality order by flag, entity_id")).rows;
    expect(open.map((r) => [r.entity_id === item ? "item" : r.entity_id, r.flag])).toEqual([
      ["item", "implausible_jump"],
      ["collect-twitch", "stale"],
      ["collect-youtube", "stale"],
      ["item", "suspicious_engagement"],
    ]);
    await client.query("reset role");
    await asUser(INTRUDER);
    expect((await client.query("select count(*)::int as n from public.v_data_quality")).rows[0].n).toBe(0);

    await asService();
    await client.query("insert into public.job_runs (job, status, started_at, finished_at) values ('collect-youtube', 'succeeded', now(), now())");
    const r2 = (await client.query("select app.check_data_quality() as r")).rows[0].r;
    expect(r2.resolved).toBe(1);
    expect((await client.query("select count(*)::int as n from public.data_quality_flags where entity_id = 'collect-youtube' and resolved_at is null")).rows[0].n).toBe(0);
  });

  it("alerts: new emerging, rapid growth and saved-item jumps, deduped daily, switchable per kind", async () => {
    await asService();
    const item = (await client.query<{ id: string }>(
      "insert into public.content_items (platform_id, content_type, external_id, url, title) values ('youtube', 'video', 'TEST-alert', 'https://example.test/a', 'TEST video') returning id")).rows[0]!.id;
    const ins = "insert into public.item_scores (item_id, computed_at, score, stage, confidence, velocity, velocity_z, components) values ($1, now() - make_interval(hours => $2), $3, $4, 'moderate', $5, $6, '{}')";
    await client.query(ins, [item, 1, 60, null, 100, 0.5]);
    await client.query(ins, [item, 0, 85, "emerging", 9000, 3.6]);

    await asUser(OWNER);
    await client.query("insert into public.saved_items (entity_type, entity_id) values ('item', $1)", [item]);
    const saved = (await client.query("select label, score, stage from public.v_saved")).rows;
    expect(saved).toEqual([{ label: "TEST video", score: 85, stage: "emerging" }]);

    await asService();
    expect((await client.query("select app.generate_alerts() as r")).rows[0].r.alerts).toBe(3);
    expect((await client.query("select app.generate_alerts() as r")).rows[0].r.alerts).toBe(0); // same day: deduped
    const kinds = (await client.query("select rule_kind from public.alerts order by rule_kind")).rows.map((r) => r.rule_kind);
    expect(kinds).toEqual(["new_emerging", "rapid_growth", "saved_topic"]);

    await asUser(OWNER);
    await client.query("insert into public.notification_rules (kind, enabled) values ('rapid_growth', false)");
    await asService();
    await client.query("delete from public.alerts");
    expect((await client.query("select app.generate_alerts() as r")).rows[0].r.alerts).toBe(2);

    await asUser(INTRUDER);
    expect((await client.query("select count(*)::int as n from public.alerts")).rows[0].n).toBe(0);
    expect((await client.query("select count(*)::int as n from public.v_saved")).rows[0].n).toBe(0);
  });
  it("the owner can change collection schedules (safe intervals only) and budget caps (within the $20 ceiling)", async () => {
    await asUser(OWNER);
    const r = (await client.query("select public.set_collection_schedule('collect-twitch', 30) as r")).rows[0].r;
    expect(r.cron).toBe("15,45 * * * *");
    const sched = (await client.query("select job, every_minutes, cron from public.get_collection_schedules() order by job")).rows;
    expect(sched.find((x) => x.job === "collect-twitch")).toMatchObject({ every_minutes: 30, cron: "15,45 * * * *" });
    await expectFail("select public.set_collection_schedule('collect-twitch', 5)", [], /not allowed/);
    await expectFail("select public.set_collection_schedule('compute-trends', 60)", [], /unknown job/);

    await client.query("select public.set_budget_cap('x', 5)");
    expect((await client.query("select monthly_cap_usd from public.budget_limits where scope = 'x'")).rows[0].monthly_cap_usd).toBe("5.00");
    await expectFail("select public.set_budget_cap('total', 25)", [], /between/);
    await expectFail("select public.set_budget_cap('anthropic', 21)", [], /between/);
    await expectFail("select public.set_budget_cap('total', 4)", [], /provider caps first/);
    await client.query("select public.set_budget_cap('total', 10)");
    await expectFail("select public.set_budget_cap('x', 11)", [], /above the total/);

    await client.query("reset role");
    await asUser(INTRUDER);
    await expectFail("select public.set_collection_schedule('collect-twitch', 60)", [], /only the owner/);
    expect((await client.query("select count(*)::int as n from public.get_collection_schedules()")).rows[0].n).toBe(0);
    await expectFail("select public.set_budget_cap('x', 1)", [], /only the owner/);
    await client.query("reset role");
    await asService();
    expect((await client.query("select monthly_cap_usd from public.budget_limits where scope = 'x'")).rows[0].monthly_cap_usd).toBe("5.00");
  });
  describe("viewer role (TEST DATA)", () => {
    beforeEach(async () => {
      await client.query("insert into auth.users (id, email) values ($1, 'viewer@test.invalid')", [VIEWER]);
      await asService();
      await client.query("select public.svc_set_viewer($1)", [VIEWER]);
    });
    const item = async () =>
      (await client.query<{ id: string }>(
        `insert into public.content_items (platform_id, content_type, external_id, url, last_seen_at)
         values ('youtube', 'video', 'TEST-v1', 'https://example.test/v1', now()) returning id`,
      )).rows[0]!.id;

    it("reads the owner's collected data but cannot change it", async () => {
      const id = await item();
      await asUser(VIEWER);
      expect((await client.query("select public.my_role() as r")).rows[0].r).toBe("viewer");
      expect((await client.query("select id from public.content_items")).rows).toEqual([{ id }]);
      await client.query("savepoint s");
      const upd = await client.query("update public.content_items set title = 'changed' where id = $1", [id]);
      expect(upd.rowCount).toBe(0);
      await client.query("rollback to savepoint s");
      await expectFail(
        "insert into public.content_items (platform_id, content_type, external_id, url, last_seen_at) values ('youtube','video','TEST-x','https://example.test/x', now())",
        [], /row-level security/,
      );
      expect((await client.query("delete from public.content_items")).rowCount).toBe(0);
      await expectFail("insert into public.job_runs (job, status) values ('test-job', 'running')", [], /row-level security/);
    });

    it("cannot see or change budget, schedules, pause switch or connected accounts", async () => {
      await asUser(VIEWER);
      expect((await client.query("select * from public.budget_limits")).rowCount).toBe(0);
      expect((await client.query("select * from public.app_state")).rowCount).toBe(0);
      expect((await client.query("select * from public.budget_status()")).rowCount).toBe(0);
      expect((await client.query("select * from public.get_collection_schedules()")).rowCount).toBe(0);
      expect((await client.query("select * from public.get_viewer()")).rowCount).toBe(0);
      await expectFail("select public.set_collection_schedule('collect-twitch', 60)", [], /only the owner/);
      await expectFail("select public.set_budget_cap('x', 1)", [], /only the owner/);
      await expectFail("select public.set_monitoring(false)", [], /only the owner/);
      await expectFail("insert into public.app_state (key, value) values ('monitoring_enabled', 'false')", [], /row-level security/);
      await expectFail("insert into public.budget_limits (scope, monthly_cap_usd) values ('x', 1)", [], /row-level security/);
      await expectFail("insert into public.connected_accounts (platform_id, external_id) values ('youtube', 'TEST-acct')", [], /permission denied|row-level security/);
      await expectFail("select public.svc_set_viewer($1)", [VIEWER], /permission denied/);
      await client.query("reset role");
      await asService();
      expect((await client.query("select monthly_cap_usd from public.budget_limits where scope = 'total'")).rows[0].monthly_cap_usd).toBe("20.00");
    });

    it("keeps their own saved items and alert switches, separate from the owner's", async () => {
      await asUser(OWNER);
      await client.query("insert into public.saved_items (entity_type, entity_id) values ('topic', 'owner-topic')");
      await client.query("reset role");
      await asUser(VIEWER);
      expect((await client.query("select * from public.saved_items")).rowCount).toBe(0);
      await client.query("insert into public.saved_items (entity_type, entity_id) values ('topic', 'viewer-topic')");
      await client.query("insert into public.notification_rules (kind, enabled) values ('rapid_growth', false)");
      expect((await client.query("select entity_id, owner_id from public.saved_items")).rows).toEqual([{ entity_id: "viewer-topic", owner_id: VIEWER }]);
      await client.query("reset role");
      await asUser(OWNER);
      expect((await client.query("select entity_id from public.saved_items")).rows).toEqual([{ entity_id: "owner-topic" }]);
      expect((await client.query("select * from public.notification_rules")).rowCount).toBe(0);
      expect((await client.query("select public.my_role() as r")).rows[0].r).toBe("owner");
      expect((await client.query("select email from public.get_viewer()")).rows).toEqual([{ email: "viewer@test.invalid" }]);
      // An account that is neither owner nor viewer cannot store anything.
      await client.query("reset role");
      await asUser(INTRUDER);
      expect((await client.query("select public.my_role() as r")).rows[0].r).toBeNull();
      expect((await client.query("select * from public.content_items")).rowCount).toBe(0);
      await expectFail("insert into public.saved_items (entity_type, entity_id) values ('topic', 'x')", [], /row-level security/);
    });

    it("gets a copy of each new owner alert unless they switched that kind off", async () => {
      await asUser(VIEWER);
      await client.query("insert into public.notification_rules (kind, enabled) values ('rapid_growth', false)");
      await client.query("reset role");
      await asService();
      for (const kind of ["new_emerging", "rapid_growth"]) {
        await client.query(
          "insert into public.alerts (owner_id, rule_kind, entity_type, entity_id, importance, title, body, dedupe_key) values ($1, $2, 'item', 'TEST', 2, 't', 'b', $2 || ':TEST')",
          [OWNER, kind],
        );
      }
      const rows = (await client.query("select owner_id, rule_kind from public.alerts order by owner_id, rule_kind")).rows;
      expect(rows).toEqual([
        { owner_id: OWNER, rule_kind: "new_emerging" },
        { owner_id: OWNER, rule_kind: "rapid_growth" },
        { owner_id: VIEWER, rule_kind: "new_emerging" },
      ]);
      await asUser(VIEWER);
      expect((await client.query("update public.alerts set read_at = now()")).rowCount).toBe(1);
    });

    it("allows up to 100 people, never the owner", async () => {
      await asService();
      await expectFail("select public.svc_set_viewer($1)", [OWNER], /owner cannot/);
      const extra = Array.from({ length: 99 }, (_, i) => `00000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`);
      for (const [i, id] of extra.entries()) {
        await client.query("insert into auth.users (id, email) values ($1, $2)", [id, `viewer${i}@test.invalid`]);
        await client.query("select public.svc_set_viewer($1, $2)", [id, `Viewer ${i}`]);
      }
      expect((await client.query("select count(*)::int as n from app.viewer")).rows[0].n).toBe(100);
      await expectFail("select public.svc_set_viewer($1)", [INTRUDER], /up to 100 people/);
      expect((await client.query("select public.svc_is_viewer($1) as v", [extra[0]])).rows[0].v).toBe(true);
      expect((await client.query("select public.svc_is_viewer($1) as v", [INTRUDER])).rows[0].v).toBe(false);
      await asUser(extra[3]!);
      expect((await client.query("select public.my_role() as r")).rows[0].r).toBe("viewer");
    });

    it("syncs usage: each login writes only its own, the owner reads everyone's", async () => {
      const today = new Date().toISOString().slice(0, 10);
      await asUser(VIEWER);
      await client.query("select public.report_usage($1, $2)", [
        JSON.stringify([{ date: today, openMinutes: 30, activeMinutes: 20, launches: 2 }, { date: "1999-01-01", openMinutes: 5, activeMinutes: 5, launches: 1 }]),
        JSON.stringify({ overview: 600, "trending-now": 120, "BAD KEY": 5 }),
      ]);
      // Same or smaller numbers never lower the totals; bigger ones raise them.
      await client.query("select public.report_usage($1, $2)", [
        JSON.stringify([{ date: today, openMinutes: 10, activeMinutes: 25, launches: 1 }]), JSON.stringify({ overview: 60 }),
      ]);
      expect((await client.query("select day::text, open_minutes, active_minutes, launches, last_active_at is not null as used from public.usage_days")).rows)
        .toEqual([{ day: today, open_minutes: 30, active_minutes: 25, launches: 2, used: true }]);
      expect((await client.query("select page, seconds::int from public.usage_pages order by page")).rows)
        .toEqual([{ page: "overview", seconds: 600 }, { page: "trending-now", seconds: 120 }]);
      await expectFail("insert into public.usage_days (user_id, day) values ($1, current_date)", [VIEWER], /permission denied/);
      await client.query("insert into public.saved_items (entity_type, entity_id) values ('topic', 'viewer-topic')");
      expect((await client.query("select public.viewer_details($1) as d", [VIEWER])).rows[0].d).toBeNull();
      expect((await client.query("select * from public.get_viewers()")).rowCount).toBe(0);
      const mine = (await client.query("select public.my_lifetime() as l")).rows[0].l;
      expect(mine.saved).toBe(1);
      expect(mine.pages).toEqual({ overview: 600, "trending-now": 120 });

      await client.query("reset role");
      await asUser(INTRUDER);
      await expectFail("select public.report_usage('[]'::jsonb)", [], /not allowed/);
      expect((await client.query("select * from public.usage_days")).rowCount).toBe(0);
      expect((await client.query("select public.my_lifetime() as l")).rows[0].l).toBeNull();

      await client.query("reset role");
      await asUser(OWNER);
      await client.query("select public.report_usage($1)", [JSON.stringify([{ date: today, openMinutes: 9, activeMinutes: 9, launches: 1 }])]);
      expect((await client.query("select count(*)::int as n from public.usage_days")).rows[0].n).toBe(2);
      const list = (await client.query("select email, active_minutes::int, active_minutes_7d::int, days_used::int, launches::int, saved::int, last_used_at is not null as used from public.get_viewers()")).rows;
      expect(list).toEqual([{ email: "viewer@test.invalid", active_minutes: 25, active_minutes_7d: 25, days_used: 1, launches: 2, saved: 1, used: true }]);
      const d = (await client.query("select public.viewer_details($1) as d", [VIEWER])).rows[0].d;
      expect(d.days).toEqual([{ date: today, openMinutes: 30, activeMinutes: 25, launches: 2 }]);
      expect(d.pages[0]).toEqual({ page: "overview", seconds: 600 });
      expect(d.saved).toHaveLength(1);
      expect(d.saved[0].entityType).toBe("topic");
      expect((await client.query("select public.viewer_details($1) as d", [INTRUDER])).rows[0].d).toBeNull();
      // The owner's lifetime counts only the owner's own minutes.
      expect((await client.query("select public.my_lifetime() as l")).rows[0].l.days).toEqual([{ date: today, openMinutes: 9, activeMinutes: 9, launches: 1 }]);
    });
  });

  describe("tracked accounts and highlights (TEST DATA)", () => {
    beforeEach(async () => {
      await client.query("insert into auth.users (id, email) values ($1, 'viewer@test.invalid')", [VIEWER]);
      await asService();
      await client.query("select public.svc_set_viewer($1)", [VIEWER]);
    });

    it("tracked accounts are personal: everyone keeps their own list, nobody sees anyone else's", async () => {
      await asUser(OWNER);
      await client.query("insert into public.tracked_accounts (platform_id, input) values ('youtube', '@test-channel')");
      await expectFail("insert into public.tracked_accounts (platform_id, input) values ('youtube', '@test-channel')", [], /duplicate key/);
      await expectFail("insert into public.tracked_accounts (platform_id, input) values ('x', 'test')", [], /check constraint/);
      expect((await client.query("select input, status from public.v_tracked_accounts")).rows).toEqual([{ input: "@test-channel", status: "pending" }]);
      await asUser(VIEWER);
      expect((await client.query("select input from public.tracked_accounts")).rowCount).toBe(0);
      await client.query("insert into public.tracked_accounts (platform_id, input) values ('twitch', 'testlogin')");
      await client.query("insert into public.tracked_accounts (platform_id, input) values ('youtube', '@test-channel')");
      expect((await client.query("select input from public.v_tracked_accounts order by input")).rows).toEqual([{ input: "@test-channel" }, { input: "testlogin" }]);
      expect((await client.query("delete from public.tracked_accounts where platform_id = 'twitch'")).rowCount).toBe(1);
      await asUser(OWNER);
      expect((await client.query("select input from public.tracked_accounts")).rows).toEqual([{ input: "@test-channel" }]);
      await asUser(INTRUDER);
      expect((await client.query("select * from public.v_tracked_accounts")).rowCount).toBe(0);
    });

    it("accepts Kick tracked accounts and reports live status from the collector", async () => {
      await asUser(OWNER);
      await client.query("insert into public.tracked_accounts (platform_id, input) values ('kick', 'test-streamer')");
      await asService();
      await client.query("update public.tracked_accounts set is_live = true, last_checked_at = now(), status = 'active' where input = 'test-streamer'");
      await asUser(OWNER);
      expect((await client.query("select platform_id, live_now from public.v_tracked_accounts")).rows).toEqual([{ platform_id: "kick", live_now: true }]);
    });

    it("caps tracked accounts at 25", async () => {
      await asUser(OWNER);
      await client.query("insert into public.tracked_accounts (platform_id, input) select 'twitch', 'test_login_' || g from generate_series(1, 25) g");
      await expectFail("insert into public.tracked_accounts (platform_id, input) values ('twitch', 'test_login_26')", [], /up to 25 accounts/);
    });

    it("highlights are written by the service role only and readable through v_highlights", async () => {
      await asService();
      const creator = (await client.query<{ id: string }>(
        "insert into public.creators (platform_id, external_id, display_name) values ('twitch', 'TEST-u1', 'Test Streamer') returning id")).rows[0]!.id;
      const itemId = (await client.query<{ id: string }>(
        `insert into public.content_items (platform_id, content_type, external_id, url, creator_id, duration_s, last_seen_at)
         values ('twitch', 'vod', 'TEST-vod1', 'https://example.test/vod1', $1, 3600, now()) returning id`, [creator])).rows[0]!.id;
      await client.query("insert into public.tracked_accounts (platform_id, input, creator_id, status) values ('twitch', 'test_streamer', $1, 'active')", [creator]);
      await client.query(
        `insert into public.highlights (item_id, source, rank, start_s, end_s, label, score, mentions, views, url)
         values ($1, 'twitch_clips', 1, 754, 784, 'TEST clutch', 1200, 3, 1200, 'https://example.test/vod1?t=0h12m34s')`, [itemId]);
      await expectFail(
        "insert into public.highlights (item_id, source, rank, start_s, score, mentions, url) values ($1, 'twitch_clips', 2, 10, 1, 1, 'javascript:alert(1)')",
        [itemId], /check constraint/,
      );
      await asUser(OWNER);
      expect((await client.query("select start_s, item_title, creator_name, tracked from public.v_highlights")).rows)
        .toEqual([{ start_s: 754, item_title: null, creator_name: "Test Streamer", tracked: true }]);
      expect((await client.query("select highlight_count::int as n from public.v_tracked_items")).rows).toEqual([{ n: 1 }]);
      await expectFail("insert into public.highlights (item_id, source, rank, start_s, score, mentions, url) values ($1, 'twitch_clips', 2, 10, 1, 1, 'https://example.test')", [itemId], /permission denied/);
      await asUser(VIEWER);
      expect((await client.query("select count(*)::int as n from public.v_highlights")).rows[0].n).toBe(1);
    });
  });

  describe("public release: co-owners, access requests, clean slate (TEST DATA)", () => {
    const CO = "00000000-0000-4000-8000-000000000004";
    const PENDING = "00000000-0000-4000-8000-000000000005";
    beforeEach(async () => {
      await client.query("insert into auth.users (id, email) values ($1, 'viewer@test.invalid'), ($2, 'co@test.invalid'), ($3, 'pending@test.invalid')", [VIEWER, CO, PENDING]);
      await asService();
      await client.query("select public.svc_set_viewer($1)", [VIEWER]);
      await client.query("select public.svc_set_viewer($1, 'Co', 'co_owner')", [CO]);
      await client.query("select public.svc_add_access_request($1, 'Pending@Test.invalid', 'Pat', 'saw it on Discord')", [PENDING]);
    });

    it("reports each role, to the app and to Edge Functions", async () => {
      const roles = (await client.query("select public.svc_user_role(x) as r from unnest($1::uuid[]) with ordinality u(x, n) order by n", [[OWNER, CO, VIEWER, PENDING, INTRUDER]])).rows;
      expect(roles.map((r) => r.r)).toEqual(["owner", "co_owner", "member", "pending", null]);
      for (const [id, role] of [[OWNER, "owner"], [CO, "co_owner"], [VIEWER, "viewer"], [PENDING, "pending"], [INTRUDER, null]] as const) {
        await asUser(id);
        expect((await client.query("select public.my_role() as r")).rows[0].r).toBe(role);
        await client.query("reset role");
      }
    });

    it("a waiting (pending) login reads and writes nothing", async () => {
      await asService();
      await client.query("insert into public.content_items (platform_id, content_type, external_id, url, last_seen_at) values ('youtube', 'video', 'TEST-v1', 'https://example.test/v1', now())");
      await asUser(PENDING);
      for (const t of ["content_items", "saved_items", "tracked_accounts", "connected_accounts", "performance_links", "alerts", "app_state", "budget_limits", "feedback", "usage_days"]) {
        expect((await client.query(`select * from public.${t}`)).rowCount, t).toBe(0);
      }
      expect((await client.query("select * from public.get_access_requests()")).rowCount).toBe(0);
      expect((await client.query("select public.my_lifetime() as l")).rows[0].l).toBeNull();
      await expectFail("insert into public.saved_items (entity_type, entity_id) values ('topic', 'x')", [], /row-level security/);
      await expectFail("insert into public.tracked_accounts (platform_id, input) values ('twitch', 'testlogin')", [], /row-level security/);
      await expectFail("select public.set_youtube_link('@testchannel')", [], /not allowed/);
    });

    it("the owner and co-owners see waiting requests; approving makes a member and clears the request", async () => {
      await asUser(CO);
      expect((await client.query("select email, name, note from public.get_access_requests()")).rows)
        .toEqual([{ email: "pending@test.invalid", name: "Pat", note: "saw it on Discord" }]);
      await asUser(VIEWER);
      expect((await client.query("select * from public.get_access_requests()")).rowCount).toBe(0);
      await asService();
      await client.query("select public.svc_set_viewer($1, 'Pat')", [PENDING]);
      expect((await client.query("select public.svc_user_role($1) as r", [PENDING])).rows[0].r).toBe("member");
      expect((await client.query("select public.svc_waiting_requests() as n")).rows[0].n).toBe(0);
    });

    it("co-owners get the owner's settings and panels; members don't", async () => {
      await asUser(CO);
      expect((await client.query("select scope from public.budget_limits")).rowCount).toBe(5);
      expect((await client.query("select * from public.budget_status()")).rowCount).toBe(5);
      expect((await client.query("select count(*)::int as n from public.get_collection_schedules()")).rows[0].n).toBe(4);
      await client.query("select public.set_collection_schedule('collect-twitch', 120)");
      await client.query("select public.set_budget_cap('x', 3)");
      await client.query("select public.set_monitoring(false)");
      expect((await client.query("select value from public.app_state where key = 'monitoring_enabled'")).rows).toEqual([{ value: false }]);
      expect((await client.query("select email, role from public.get_viewers()")).rows)
        .toEqual([{ email: "co@test.invalid", role: "co_owner" }, { email: "viewer@test.invalid", role: "member" }]);
      expect((await client.query("select public.viewer_details($1) as d", [VIEWER])).rows[0].d).not.toBeNull();
      // Co-owners can't write the owner's rows directly: only through the checked functions above.
      expect((await client.query("update public.budget_limits set monthly_cap_usd = 0")).rowCount).toBe(0);
      expect((await client.query("update public.app_state set value = 'true' where key = 'monitoring_enabled'")).rowCount).toBe(0);

      await asService();
      expect((await client.query("select owner_id, value from public.app_state where key = 'monitoring_enabled'")).rows).toEqual([{ owner_id: OWNER, value: false }]);
      expect((await client.query("select monthly_cap_usd from public.budget_limits where scope = 'x'")).rows[0].monthly_cap_usd).toBe("3.00");
      await asUser(VIEWER);
      expect((await client.query("select * from public.get_viewers()")).rowCount).toBe(0);
      await expectFail("select public.set_monitoring(true)", [], /only the owner/);
    });

    it("clean slate: nobody sees the owner's saves, tracked accounts, Performance accounts or alerts about saves", async () => {
      await asService();
      const item = (await client.query<{ id: string }>(
        "insert into public.content_items (platform_id, content_type, external_id, url, last_seen_at) values ('youtube', 'video', 'TEST-v1', 'https://example.test/v1', now()) returning id")).rows[0]!.id;
      const acct = (await client.query<{ id: string }>(
        "insert into public.connected_accounts (owner_id, platform_id, external_id, handle) values ($1, 'youtube', 'TEST-UC1', '@ownerchannel') returning id", [OWNER])).rows[0]!.id;
      await client.query("insert into public.own_account_observations (owner_id, account_id, followers, observed_at) values ($1, $2, 1234, now())", [OWNER, acct]);
      await client.query("insert into public.own_content_observations (owner_id, account_id, item_id, views, observed_at) values ($1, $2, $3, 99, now())", [OWNER, acct, item]);
      await client.query("insert into public.performance_links (owner_id, youtube_handle) values ($1, '@ownerchannel')", [OWNER]);
      await client.query("insert into public.tracked_accounts (owner_id, platform_id, input) values ($1, 'twitch', 'ownerpick')", [OWNER]);
      await client.query("insert into public.saved_items (owner_id, entity_type, entity_id) values ($1, 'item', $2)", [OWNER, item]);
      await client.query("insert into public.watchlist_terms (owner_id, term) values ($1, 'owner secret term')", [OWNER]);
      // A saved-item alert for the owner must not be copied; a trend alert is.
      for (const kind of ["saved_topic", "new_emerging"]) {
        await client.query("insert into public.alerts (owner_id, rule_kind, entity_type, entity_id, importance, title, body, dedupe_key) values ($1, $2, 'item', $3, 2, 't', 'b', $2 || ':x')", [OWNER, kind, item]);
      }
      for (const who of [VIEWER, CO]) {
        await asUser(who);
        for (const t of ["saved_items", "tracked_accounts", "v_tracked_accounts", "connected_accounts", "v_own_accounts", "v_own_account_history", "v_own_content", "own_account_observations", "performance_links", "watchlist_terms"]) {
          expect((await client.query(`select * from public.${t}`)).rowCount, `${t} as ${who}`).toBe(0);
        }
        expect((await client.query("select rule_kind from public.alerts")).rows).toEqual([{ rule_kind: "new_emerging" }]);
        expect((await client.query("select (public.my_lifetime()->>'trackedAccounts')::int as n")).rows[0].n).toBe(0);
        expect((await client.query("select count(*)::int as n from public.content_items")).rows[0].n).toBe(1); // shared trend data
        await client.query("reset role");
      }
      await asUser(OWNER);
      expect((await client.query("select handle, followers::int from public.v_own_accounts")).rows).toEqual([{ handle: "@ownerchannel", followers: 1234 }]);
    });

    it("each person links their own YouTube channel; changing it drops the old channel's numbers", async () => {
      await asUser(VIEWER);
      expect((await client.query("select public.set_youtube_link('my.channel') as h")).rows[0].h).toBe("@my.channel");
      await expectFail("select public.set_youtube_link('not a handle!')", [], /doesn't look like/);
      await asService();
      const acct = (await client.query<{ id: string }>(
        "insert into public.connected_accounts (owner_id, platform_id, external_id, handle) values ($1, 'youtube', 'TEST-UC2', '@my.channel') returning id", [VIEWER])).rows[0]!.id;
      await client.query("insert into public.own_account_observations (owner_id, account_id, followers, observed_at) values ($1, $2, 10, now())", [VIEWER, acct]);
      await asUser(VIEWER);
      expect((await client.query("select followers::int from public.v_own_accounts")).rows).toEqual([{ followers: 10 }]);
      await expectFail("insert into public.own_account_observations (account_id, followers) values ($1, 1)", [acct], /permission denied/);
      await client.query("select public.set_youtube_link('@my.channel')"); // same handle: kept
      expect((await client.query("select count(*)::int as n from public.v_own_accounts")).rows[0].n).toBe(1);
      await client.query("select public.set_youtube_link('@other_channel')");
      expect((await client.query("select count(*)::int as n from public.v_own_accounts")).rows[0].n).toBe(0);
      expect((await client.query("select youtube_handle from public.performance_links")).rows).toEqual([{ youtube_handle: "@other_channel" }]);
      await asUser(OWNER);
      expect((await client.query("select * from public.performance_links")).rowCount).toBe(0);
    });

    it("members track up to 10 accounts, co-owners 25; at most 150 different YouTube channels overall", async () => {
      await asUser(VIEWER);
      await client.query("insert into public.tracked_accounts (platform_id, input) select 'twitch', 'test_login_' || g from generate_series(1, 10) g");
      await expectFail("insert into public.tracked_accounts (platform_id, input) values ('twitch', 'test_login_11')", [], /up to 10 accounts/);
      await asUser(CO);
      await client.query("insert into public.tracked_accounts (platform_id, input) select 'twitch', 'test_login_' || g from generate_series(1, 25) g");
      await expectFail("insert into public.tracked_accounts (platform_id, input) values ('twitch', 'test_login_26')", [], /up to 25 accounts/);
      await asService();
      const many = Array.from({ length: 6 }, (_, i) => `00000000-0000-4000-8000-0000000002${String(i).padStart(2, "0")}`);
      for (const [i, id] of many.entries()) {
        await client.query("insert into auth.users (id, email) values ($1, $2)", [id, `m${i}@test.invalid`]);
        await client.query("select public.svc_set_viewer($1, null, 'co_owner')", [id]);
        await client.query("insert into public.tracked_accounts (owner_id, platform_id, input) select $1, 'youtube', '@test_yt_' || ($2 * 25 + g) from generate_series(1, 25) g", [id, i]);
      }
      await asUser(OWNER);
      await expectFail("insert into public.tracked_accounts (platform_id, input) values ('youtube', '@brand_new')", [], /shared limit of 150/);
      await client.query("insert into public.tracked_accounts (platform_id, input) values ('youtube', '@test_yt_1')"); // already tracked by someone: fine
    });

    it("alerts about saved things are made from each person's own saves", async () => {
      await asService();
      const item = (await client.query<{ id: string }>(
        "insert into public.content_items (platform_id, content_type, external_id, url, title, last_seen_at) values ('youtube', 'video', 'TEST-v1', 'https://example.test/v1', 'TEST title', now()) returning id")).rows[0]!.id;
      await client.query("insert into public.item_scores (owner_id, item_id, computed_at, score, stage, confidence, components) values ($1, $2, now() - interval '1 hour', 40, 'established', 'moderate', '{}'), ($1, $2, now(), 60, 'established', 'moderate', '{}')", [OWNER, item]);
      await client.query("insert into public.saved_items (owner_id, entity_type, entity_id) values ($1, 'item', $2)", [VIEWER, item]);
      await client.query("select app.generate_alerts()");
      expect((await client.query("select owner_id from public.alerts where rule_kind = 'saved_topic'")).rows).toEqual([{ owner_id: VIEWER }]);
    });

    it("Discover reset: owner and co-owners only, keeps saved, tracked and own items, once per 10 minutes", async () => {
      await asService();
      const newItem = async (ext: string, creator: string | null = null) => (await client.query<{ id: string }>(
        "insert into public.content_items (platform_id, content_type, external_id, url, creator_id, last_seen_at) values ('youtube', 'video', $1, 'https://example.test/' || $1, $2, now()) returning id", [ext, creator])).rows[0]!.id;
      const creator = (await client.query<{ id: string }>("insert into public.creators (platform_id, external_id) values ('youtube', 'TEST-tracked') returning id")).rows[0]!.id;
      const plain = await newItem("TEST-plain");
      const saved = await newItem("TEST-saved");
      const tracked = await newItem("TEST-tracked-v", creator);
      const own = await newItem("TEST-own");
      await client.query("insert into public.tracked_accounts (owner_id, platform_id, input, creator_id) values ($1, 'youtube', '@test_tracked', $2)", [VIEWER, creator]);
      await client.query("insert into public.saved_items (owner_id, entity_type, entity_id) values ($1, 'item', $2)", [VIEWER, saved]);
      const acct = (await client.query<{ id: string }>("insert into public.connected_accounts (owner_id, platform_id, external_id, handle) values ($1, 'youtube', 'TEST-UC9', '@own') returning id", [OWNER])).rows[0]!.id;
      await client.query("insert into public.own_content_observations (owner_id, account_id, item_id, views, observed_at) values ($1, $2, $3, 5, now())", [OWNER, acct, own]);
      for (const id of [plain, saved, tracked, own]) {
        await client.query("insert into public.item_scores (owner_id, item_id, computed_at, score, stage, confidence, components) values ($1, $2, now(), 50, 'established', 'moderate', '{}')", [OWNER, id]);
      }
      const topic = async (label: string) => (await client.query<{ id: string }>("insert into public.topics (owner_id, label) values ($1, $2) returning id", [OWNER, label])).rows[0]!.id;
      const keptTopic = await topic("#kept");
      await topic("#gone");
      await client.query("insert into public.saved_items (owner_id, entity_type, entity_id) values ($1, 'topic', $2)", [CO, keptTopic]);

      await asUser(VIEWER);
      await expectFail("select public.reset_discover()", [], /only the owner or a co-owner/);
      expect((await client.query("select public.discover_reset_info() as i")).rows[0].i).toBeNull();

      await asUser(CO);
      const r = (await client.query("select public.reset_discover() as r")).rows[0].r;
      expect([r.items, r.topics, r.collecting]).toEqual([1, 1, true]);
      expect((await client.query("select public.discover_reset_info() as i")).rows[0].i).toMatchObject({ by: "Co", items: 1, topics: 1 });
      await expectFail("select public.reset_discover()", [], /less than 10 minutes ago/);

      await asService();
      const left = (await client.query<{ external_id: string }>("select external_id from public.content_items order by external_id")).rows.map((x) => x.external_id);
      expect(left).toEqual(["TEST-own", "TEST-saved", "TEST-tracked-v"]);
      expect((await client.query("select count(*)::int as n from public.item_scores")).rows[0].n).toBe(0);
      expect((await client.query("select label from public.topics")).rows).toEqual([{ label: "#kept" }]);
      expect((await client.query("select count(*)::int as n from cron.job where jobname = 'discover-reset-followup'")).rows[0].n).toBe(1);
      // The follow-up waits ~4 minutes, then scores and removes itself; 30 minutes on it gives up.
      await client.query("select app.discover_reset_followup()");
      expect((await client.query("select count(*)::int as n from cron.job where jobname = 'discover-reset-followup'")).rows[0].n).toBe(1);
      await client.query("update public.app_state set value = jsonb_set(value, '{at}', to_jsonb(now() - interval '5 minutes')) where key = 'discover_reset'");
      await client.query("select app.discover_reset_followup()");
      expect((await client.query("select count(*)::int as n from cron.job where jobname = 'discover-reset-followup'")).rows[0].n).toBe(0);
    });
  });

  describe("profiles, usernames, inventory, banner drops and themes (TEST DATA)", () => {
    const CO = "00000000-0000-4000-8000-000000000004";
    const PENDING = "00000000-0000-4000-8000-000000000005";
    beforeEach(async () => {
      await client.query("insert into auth.users (id, email) values ($1, 'viewer@test.invalid'), ($2, 'co@test.invalid'), ($3, 'pending@test.invalid')", [VIEWER, CO, PENDING]);
      await asService();
      await client.query("select public.svc_set_viewer($1)", [VIEWER]);
      await client.query("select public.svc_set_viewer($1, 'Co', 'co_owner')", [CO]);
      await client.query("select public.svc_add_access_request($1, 'pending@test.invalid', null, null)", [PENDING]);
    });
    const profile = async () => (await client.query("select public.my_profile() as p")).rows[0].p as Record<string, unknown> & { inventory: { itemId: string; source: string }[]; drop: { bannerIds: string[] } };
    const call = async (sql: string, params: unknown[] = []) => (await client.query(`select ${sql} as r`, params)).rows[0].r as unknown;

    it("seeds 50 drop banners, special banners and at least 30 themes", async () => {
      const r = (await client.query("select kind, source, count(*)::int as n from public.cosmetics group by 1, 2 order by 1, 2")).rows;
      expect(r).toEqual(expect.arrayContaining([{ kind: "banner", source: "drop", n: 50 }, { kind: "theme", source: "free", n: 2 }]));
      expect(r.find((x) => x.kind === "theme" && x.source === "unlock").n).toBeGreaterThanOrEqual(30);
    });

    it("makes a profile with a 5-banner drop and the owner's Founder banner; waiting logins get nothing", async () => {
      await asUser(OWNER);
      const p = await profile();
      expect(p.username).toBeNull();
      expect(p.drop.bannerIds).toHaveLength(5);
      expect(new Set(p.drop.bannerIds).size).toBe(5);
      expect(p.inventory.map((i) => i.itemId)).toEqual(expect.arrayContaining(["banner.owner", ...p.drop.bannerIds]));
      expect(p.themeUnlocksLeft).toBeNull(); // the owner has every theme through their role (migration 000080)
      expect((await profile()).drop.bannerIds).toEqual(p.drop.bannerIds); // same drop all period
      await asUser(CO);
      expect((await profile()).inventory.map((i) => i.itemId)).toContain("banner.coowner");
      await asUser(PENDING);
      expect(await call("public.my_profile()")).toBeNull();
      expect(await call("public.set_my_username('pendingpat')")).toBe("Sign in first.");
    });

    it("never repeats the previous drop", async () => {
      await asUser(VIEWER);
      const first = (await profile()).drop.bannerIds;
      for (let k = 1; k <= 6; k++) {
        await asService();
        // Pretend the last drop was one period earlier, so a new one is due.
        await client.query("update public.banner_drops set period = app.drop_period() - 100 + $2 where user_id = $1 and period = app.drop_period()", [VIEWER, k]);
        await asUser(VIEWER);
        const prev = (await client.query("select banner_ids from public.banner_drops where user_id = $1 order by period desc limit 1", [VIEWER])).rows[0].banner_ids as string[];
        const next = (await profile()).drop.bannerIds;
        expect(next.some((b) => prev.includes(b))).toBe(false);
      }
      expect(first).toHaveLength(5);
      // Banners from earlier drops are kept.
      expect((await profile()).inventory.filter((i) => i.source === "drop").length).toBeGreaterThanOrEqual(10);
    });

    it("checks usernames: format, profanity, reserved names and case-insensitive uniqueness", async () => {
      await asUser(VIEWER);
      expect(await call("public.set_my_username('waytoolongname')")).toMatch(/at most 12/);
      expect(await call("public.set_my_username('bad name')")).toMatch(/Only letters/);
      expect(await call("public.set_my_username('sh1tpost')")).toMatch(/isn't allowed/);
      expect(await call("public.set_my_username('f.u.c.k')")).toMatch(/isn't allowed/);
      expect(await call("public.set_my_username('Admin')")).toMatch(/reserved/);
      expect(await call("public.set_my_username('grapes')")).toBeNull(); // "rape" inside a harmless word is fine
      expect(await call("public.set_my_username('Trend.Fox')")).toBeNull(); // first change after the first pick
      await asUser(CO);
      expect(await call("public.set_my_username('trend.fox')")).toBeNull(); // display names aren't unique (000150)
      expect(await call("public.set_my_username('co_pilot')")).toBeNull();
      await asUser(VIEWER);
      expect(await call("public.set_my_username('fox2')")).toMatch(/again on/); // 14-day rule
      const h = (await client.query("select old_username, new_username from public.username_history where user_id = $1 order by id", [VIEWER])).rows;
      expect(h).toEqual([{ old_username: null, new_username: "grapes" }, { old_username: "grapes", new_username: "Trend.Fox" }]);
      expect((await client.query("select count(*)::int as n from public.username_history")).rows[0].n).toBe(2); // own rows only
      await asUser(CO);
      expect((await client.query("select count(*)::int as n from public.username_history")).rows[0].n).toBe(4); // admins see all
    });

    it("gives everyone a unique @ handle, changeable once every 30 days", async () => {
      await asUser(VIEWER);
      const p = await profile();
      expect(p.handle).toBe("viewer"); // from the email, nothing else picked yet
      expect(p.nextHandleChangeAt).toBeNull();
      await asUser(CO);
      expect(await call("public.set_my_username('viewer')")).toBeNull();
      await asService();
      await client.query("update public.profiles set handle = null where user_id = $1", [CO]);
      await asUser(CO);
      expect((await profile()).handle).toBe("viewer2"); // taken: digits added
      expect(await call("public.set_my_handle('VIEWER')")).toBe("That @ is taken."); // case ignored
      expect(await call("public.set_my_handle('waytoolonghandle17')")).toMatch(/at most 16/);
      expect(await call("public.set_my_handle('bad handle')")).toMatch(/Only letters/);
      expect(await call("public.set_my_handle('sh1t.lord')")).toMatch(/isn't allowed/);
      expect(await call("public.set_my_handle('@co.pilot-17chars.x')")).toMatch(/at most 16/);
      expect(await call("public.set_my_handle('@co.pilot_2026')")).toBeNull(); // first change is free, @ is dropped
      const q = await profile();
      expect(q.handle).toBe("co.pilot_2026");
      expect(q.nextHandleChangeAt).not.toBeNull();
      expect(await call("public.set_my_handle('other')")).toMatch(/again on/); // 30-day rule
      await asUser(PENDING);
      expect(await call("public.set_my_handle('pendingpat')")).toBe("Sign in first.");
    });

    it("claims achievement tags and shows up to 3 that the person owns", async () => {
      await asUser(VIEWER);
      expect(await call("public.set_my_tags(array['tag.newbie'])")).toMatch(/haven't earned/);
      expect(await call("public.claim_rewards(array['tag.newbie', 'tag.voice', 'tag.on-fire', 'tag.oracle'])")).toBe(4);
      expect(await call("public.set_my_tags(array['tag.newbie', 'tag.voice', 'tag.on-fire', 'tag.oracle'])")).toMatch(/up to 3/);
      expect(await call("public.set_my_tags(array['tag.voice', 'tag.voice'])")).toMatch(/only be shown once/);
      expect(await call("public.set_my_tags(array['tag.oracle', 'tag.newbie'])")).toBeNull();
      const p = await profile();
      expect(p.tags).toEqual(["tag.oracle", "tag.newbie"]);
      expect(p.inventory.filter((i) => i.itemId.startsWith("tag.")).length).toBe(4);
      await asService();
      expect(await call("app.revoke_item($1, 'tag.oracle', $2)", [VIEWER, OWNER])).toBe(true);
      await asUser(VIEWER);
      expect((await profile()).tags).toEqual(["tag.newbie"]); // taken away: no longer shown
      await asUser(CO);
      expect(await call("public.set_my_tags(array['tag.completionist'])")).toBeNull(); // co-owners own every tag
    });

    it("lets VIP wear a photo banner; wearing a normal banner takes it off", async () => {
      const pic = "data:image/webp;base64,UklGRg==";
      await asUser(VIEWER);
      expect(await call("public.set_my_custom_banner('upload', $1)", [pic])).toMatch(/VIP perk/);
      await asUser(CO); // co-owners have VIP through their role
      expect(await call("public.set_my_custom_banner('upload', 'not a picture')")).toMatch(/can't be used/);
      expect(await call("public.set_my_custom_banner('upload', $1)", [pic])).toBeNull();
      let p = await profile();
      expect(p).toMatchObject({ customBanner: pic, customBannerOn: true, bannerId: null });
      expect(await call("public.equip_banner('banner.coowner')")).toBeNull();
      p = await profile();
      expect(p).toMatchObject({ customBanner: pic, customBannerOn: false, bannerId: "banner.coowner" });
      expect(await call("public.set_my_custom_banner('wear')")).toBeNull();
      expect(await profile()).toMatchObject({ customBannerOn: true, bannerId: null });
      expect(await call("public.set_my_custom_banner('remove')")).toBeNull();
      expect(await profile()).toMatchObject({ customBanner: null, customBannerOn: false });
      expect(await call("public.set_my_custom_banner('wear')")).toMatch(/Pick a photo first/);
    });

    it("drops 4 borders a week, never last week's, and lets people wear ones they own", async () => {
      await asUser(VIEWER);
      const first = (await profile()).borderDrop as { borderIds: string[] };
      expect(first.borderIds).toHaveLength(4);
      expect((await profile()).borderDrop).toEqual(first); // same all week
      for (let k = 1; k <= 4; k++) {
        await asService();
        await client.query("update public.border_drops set week = app.border_week() - 100 + $2 where user_id = $1 and week = app.border_week()", [VIEWER, k]);
        await asUser(VIEWER);
        const prev = (await client.query("select border_ids from public.border_drops where user_id = $1 order by week desc limit 1", [VIEWER])).rows[0].border_ids as string[];
        const next = ((await profile()).borderDrop as { borderIds: string[] }).borderIds;
        expect(next).toHaveLength(4);
        expect(next.some((b) => prev.includes(b))).toBe(false);
      }
      const ownedBorders = (await profile()).inventory.filter((i) => i.itemId.startsWith("border.")).map((i) => i.itemId);
      expect(ownedBorders.length).toBeGreaterThanOrEqual(12);
      const notMine = (await client.query("select id from public.cosmetics where kind = 'border' and id <> all($1::text[]) limit 1", [ownedBorders])).rows[0]?.id as string | undefined;
      if (notMine) expect(await call("public.equip_border($1)", [notMine])).toMatch(/don't own/);
      expect(await call("public.equip_border($1)", [ownedBorders[0]])).toBeNull();
      expect((await profile()).borderId).toBe(ownedBorders[0]);
      expect(await call("public.equip_border(null)")).toBeNull();
    });

    it("admin helpers change usernames without the 14-day rule and add or take away items", async () => {
      await asUser(VIEWER);
      await call("public.set_my_username('first1')");
      await call("public.set_my_username('second2')");
      await asService();
      expect(await call("app.set_username($1, 'renamed', $2, 'old name broke the rules')", [VIEWER, OWNER])).toBeNull();
      expect(await call("app.grant_item($1, 'banner.vip', 'admin', $2)", [VIEWER, OWNER])).toBe(true);
      await asUser(VIEWER);
      const p = await profile();
      expect(p.username).toBe("renamed");
      expect(p.inventory.map((i) => i.itemId)).toContain("banner.vip");
      expect(await call("public.equip_banner('banner.vip')")).toBeNull();
      await asService();
      expect(await call("app.revoke_item($1, 'banner.vip', $2)", [VIEWER, OWNER])).toBe(true);
      await asUser(VIEWER);
      const q = await profile();
      expect(q.bannerId).toBeNull();
      expect(q.inventory.map((i) => i.itemId)).not.toContain("banner.vip");
      expect(await call("public.equip_banner('banner.vip')")).toMatch(/don't own/);
      await expectFail("select app.set_username($1, 'hacked', $1, null)", [VIEWER], /permission denied/);
      await expectFail("select app.grant_item($1, 'banner.vip', 'admin', $1)", [VIEWER], /permission denied/);
      await expectFail("update public.profiles set username = 'direct' where user_id = $1", [VIEWER], /permission denied/);
      await expectFail("insert into public.inventory (user_id, item_id, kind, source) values ($1, 'banner.vip', 'banner', 'admin')", [VIEWER], /permission denied/);
    });

    it("claims only reward banners, and a revoked one stays revoked", async () => {
      await asUser(VIEWER);
      expect(await call("public.claim_rewards(array['banner.lv10', 'banner.vip', 'banner.owner', 'banner.nope'])")).toBe(1);
      expect(await call("public.claim_rewards(array['banner.lv10'])")).toBe(0);
      await asService();
      await call("app.revoke_item($1, 'banner.lv10', $2)", [VIEWER, OWNER]);
      await asUser(VIEWER);
      expect(await call("public.claim_rewards(array['banner.lv10'])")).toBe(0);
      expect((await profile()).inventory.map((i) => i.itemId)).not.toContain("banner.lv10");
    });

    it("free accounts unlock 10 themes; the default themes are always free", async () => {
      await asUser(VIEWER);
      expect(await call("public.set_my_theme('theme.light')")).toBeNull();
      expect(await call("public.set_my_theme('theme.galaxy')")).toMatch(/Unlock/);
      const ids = (await client.query("select id from public.cosmetics where kind = 'theme' and source = 'unlock' order by sort limit 11")).rows.map((r) => r.id as string);
      for (const id of ids.slice(0, 10)) expect(await call("public.unlock_theme($1)", [id])).toBeNull();
      expect(await call("public.unlock_theme($1)", [ids[0]])).toBeNull(); // already unlocked: no extra cost
      expect(await call("public.unlock_theme($1)", [ids[10]])).toMatch(/all 10/);
      expect((await profile()).themeUnlocksLeft).toBe(0);
      expect(await call("public.set_my_theme($1)", [ids[3]])).toBeNull();
      expect((await profile()).themeId).toBe(ids[3]);
    });

    it("pictures must be small PNG, JPEG or WebP data", async () => {
      await asUser(VIEWER);
      expect(await call("public.set_my_avatar('data:image/png;base64,iVBORw0KGgo=')")).toBeNull();
      expect(await call("public.set_my_avatar('https://example.test/a.png')")).toMatch(/too big or not/);
      expect(await call("public.set_my_avatar(null)")).toBeNull();
    });
  });
  describe("wide scan and storage pruning (TEST DATA)", () => {
    const UC = (n: number) => "UC" + String(n).padStart(22, "0");
    const item = async (ext: string, lastSeenDaysAgo: number, creatorId: string | null = null, retention = "youtube_30d") =>
      (await client.query<{ id: string }>(
        `insert into public.content_items (platform_id, content_type, external_id, url, retention_class, last_seen_at, creator_id)
         values ('youtube', 'video', $1, 'https://example.test/' || $1, $2, now() - make_interval(days => $3), $4) returning id`,
        [ext, retention, lastSeenDaysAgo, creatorId],
      )).rows[0]!.id;
    const score = (id: string, hoursAgo: number, value: number) => client.query(
      `insert into public.item_scores (item_id, computed_at, score, confidence, components) values ($1, now() - make_interval(hours => $2), $3, 'low', '{}')`,
      [id, hoursAgo, value],
    );

    it("keeps a pool of North American channels and hands out feeds that are due", async () => {
      await asService();
      await client.query("insert into public.creators (platform_id, external_id, last_seen_at) values ('youtube', $1, now()), ('youtube', $2, now()), ('youtube', $3, now()), ('youtube', 'not-a-channel', now())", [UC(1), UC(2), UC(3)]);
      expect((await client.query("select public.svc_pool_seed() as n")).rows[0].n).toBe(3);
      expect((await client.query("select public.svc_pool_add($1, 'featured') as n", [[UC(3), UC(4), "bad"]])).rows[0].n).toBe(1);
      expect((await client.query("select public.svc_pool_unknown(10) as ids")).rows[0].ids).toHaveLength(4);
      // UC1 US, UC2 doesn't say, UC3 Brazil (dropped), UC4 no longer exists (dropped).
      await client.query("select public.svc_pool_set_countries($1::jsonb, $2)", [
        JSON.stringify([{ id: UC(1), country: "us", subscribers: 900 }, { id: UC(2), country: null, subscribers: 5 }, { id: UC(3), country: "BR", subscribers: 1 }]), [UC(4)],
      ]);
      expect((await client.query("select channel_id, country, na_ok from public.youtube_channel_pool order by 1")).rows).toEqual([
        { channel_id: UC(1), country: "US", na_ok: true }, { channel_id: UC(2), country: null, na_ok: true },
      ]);
      expect((await client.query("select public.svc_pool_countries() as c")).rows[0].c.sort()).toEqual([`${UC(1)}=US`, `${UC(2)}=`]);
      expect((await client.query("select public.svc_pool_expand_batch(1) as ids")).rows[0].ids).toEqual([UC(1)]);
      expect((await client.query("select public.svc_pool_expand_batch(5) as ids")).rows[0].ids).toEqual([UC(2)]);
      const due = (await client.query("select channel_id from public.svc_pool_feed_batch(10) order by 1")).rows.map((r) => r.channel_id);
      expect(due).toEqual([UC(1), UC(2)]);
      expect((await client.query("select count(*)::int as n from public.svc_pool_feed_batch(10)")).rows[0].n).toBe(0); // just read
      await client.query("select public.svc_pool_feed_results($1::jsonb)", [JSON.stringify([{ id: UC(1), latest: "2026-12-14T10:00:00Z", gone: false }, { id: UC(2), latest: null, gone: true }])]);
      expect((await client.query("select channel_id, last_upload_at is not null as up from public.youtube_channel_pool")).rows).toEqual([{ channel_id: UC(1), up: true }]);
      const guard = (await client.query("select public.svc_scan_guard() as g")).rows[0].g;
      expect(guard).toMatchObject({ pool_size: 1, youtube_units_24h: 0 });
      expect(guard.db_mb).toBeGreaterThan(0);
    });

    it("the pool and its helpers are for the collectors only", async () => {
      await asUser(OWNER);
      await expectFail("select * from public.youtube_channel_pool", [], /permission denied/);
      await expectFail("select public.svc_scan_guard()", [], /permission denied/);
      await expectFail("select app.prune_storage()", [], /permission denied/);
    });

    it("prunes old low-scoring items and thins history, but never saved or tracked items", async () => {
      await asService();
      const tracked = (await client.query<{ id: string }>("insert into public.creators (platform_id, external_id, last_seen_at) values ('youtube', $1, now()) returning id", [UC(9)])).rows[0]!.id;
      await client.query("insert into public.tracked_accounts (owner_id, platform_id, input, creator_id) values ($1, 'youtube', '@tracked-test', $2)", [OWNER, tracked]);
      const lowOld = await item("TEST-low-old", 5);
      const highOld = await item("TEST-high-old", 5);
      const savedOld = await item("TEST-saved-old", 25);
      const trackedOld = await item("TEST-tracked-old", 25, tracked);
      const veryOld = await item("TEST-very-old", 25);
      const fresh = await item("TEST-fresh", 0);
      const own = await item("TEST-own", 25, null, "own");
      await client.query("insert into public.saved_items (owner_id, entity_type, entity_id) values ($1, 'item', $2)", [OWNER, savedOld]);
      await score(lowOld, 100, 30);
      await score(highOld, 100, 80);
      await score(veryOld, 100, 95);
      // Fresh item: hourly scores today stay; yesterday's (2 days ago) are thinned to the day's last one; a low day is dropped.
      for (const h of [1, 2, 3]) await score(fresh, h, 50);
      for (const h of [48, 49, 50]) await score(fresh, h, 60);
      for (const h of [96, 97]) await score(fresh, h, 10);
      for (const h of [1, 2, 60, 61, 62]) {
        await client.query("insert into public.content_observations (item_id, observed_at, views, source_provider, source_endpoint) values ($1, now() - make_interval(hours => $2), 1, 'test', 'test')", [fresh, h]);
      }
      const cr = (await client.query<{ id: string }>("insert into public.creators (platform_id, external_id, last_seen_at) values ('youtube', $1, now()) returning id", [UC(8)])).rows[0]!.id;
      for (const h of [1, 72]) {
        await client.query("insert into public.creator_scores (creator_id, computed_at, score, components) values ($1, now() - make_interval(hours => $2), 50, '{}')", [cr, h]);
      }
      const r = (await client.query("select app.prune_storage() as r")).rows[0].r;
      expect((await client.query("select count(*)::int as n from public.creator_scores where creator_id = $1", [cr])).rows[0].n).toBe(1);
      expect(r.tight).toBe(false);
      const left = (await client.query("select external_id from public.content_items order by 1")).rows.map((x) => x.external_id);
      expect(left).toEqual(["TEST-fresh", "TEST-high-old", "TEST-own", "TEST-saved-old", "TEST-tracked-old"]);
      const freshScores = (await client.query("select score from public.item_scores where item_id = $1 order by computed_at", [fresh])).rows.map((x) => x.score);
      expect(freshScores.filter((x) => x === 10)).toHaveLength(0);
      expect(freshScores.filter((x) => x === 50)).toHaveLength(3);
      expect(freshScores.filter((x) => x === 60).length).toBeGreaterThanOrEqual(1);
      expect(freshScores.filter((x) => x === 60).length).toBeLessThanOrEqual(2);
      const obs = (await client.query("select count(*)::int as n from public.content_observations where item_id = $1", [fresh])).rows[0].n;
      expect(obs).toBeGreaterThanOrEqual(3);
      expect(obs).toBeLessThanOrEqual(4);
      expect((await client.query("select value->'removed'->>'items' as n from public.app_state where key = 'storage'")).rows[0].n).toBe("2");
      void own; void trackedOld; void veryOld;
    });

    it("storage report is for the owner and co-owners only", async () => {
      await asUser(OWNER);
      const rep = (await client.query("select public.storage_report() as r")).rows[0].r;
      expect(rep.limit_mb).toBe(500);
      expect(Array.isArray(rep.tables)).toBe(true);
      await client.query("reset role");
      await asUser(INTRUDER);
      expect((await client.query("select public.storage_report() as r")).rows[0].r).toBeNull();
    });
  });
});
