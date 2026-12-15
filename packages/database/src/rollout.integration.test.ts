/**
 * Update rollout (migration 000060). Same setup as db.integration.test.ts: runs only when TEST_DATABASE_URL points at
 * a disposable Postgres with all migrations applied. TEST DATA ONLY.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";

const url = process.env["TEST_DATABASE_URL"];
const OWNER = "00000000-0000-4000-8000-0000000000b1";
const CO = "00000000-0000-4000-8000-0000000000b2";
const BETA = "00000000-0000-4000-8000-0000000000b3";
const MEMBER = "00000000-0000-4000-8000-0000000000b4";
const PENDING = "00000000-0000-4000-8000-0000000000b5";

describe.skipIf(!url)("update rollout (integration, TEST DATA)", () => {
  let client: pg.Client;
  beforeAll(async () => { client = new pg.Client({ connectionString: url }); await client.connect(); });
  afterAll(async () => client?.end());

  const asUser = async (id: string) => {
    await client.query("set local role authenticated");
    await client.query("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)", [JSON.stringify({ sub: id, role: "authenticated" }), id]);
  };
  const asService = async () => {
    await client.query("reset role");
    await client.query("select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true)");
  };
  const expectFail = async (sql: string, params: unknown[], pattern: RegExp) => {
    await client.query("savepoint f");
    await expect(client.query(sql, params)).rejects.toThrow(pattern);
    await client.query("rollback to savepoint f");
  };
  const one = async (sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows[0] as Record<string, unknown>;
  const check = async (id: string, current = "0.2.2") => {
    await asUser(id);
    const r = (await one("select public.my_update_check($1) as r", [current])).r as { allowed: string[]; blocked: string[] };
    return { allowed: [...r.allowed].sort(), blocked: [...r.blocked].sort() };
  };
  const set = async (who: string, version: string, betaAt: string | null, everyoneAt: string | null, paused = false) => {
    await asUser(who);
    await client.query("select public.admin_set_rollout($1, $2::timestamptz, $3::timestamptz, $4)", [version, betaAt, everyoneAt, paused]);
  };

  beforeEach(async () => {
    await client.query("begin");
    await client.query("insert into auth.users (id, email) values ($1, 'owner@test.invalid')", [OWNER]);
    await client.query("insert into auth.users (id, email) values ($1, 'co@test.invalid'), ($2, 'beta@test.invalid'), ($3, 'member@test.invalid'), ($4, 'pending@test.invalid')", [CO, BETA, MEMBER, PENDING]);
    await asService();
    await client.query("select public.svc_set_viewer($1, 'Co', 'co_owner')", [CO]);
    await client.query("select public.svc_set_viewer($1, 'Bea')", [BETA]);
    await client.query("select public.svc_set_viewer($1, 'Mem')", [MEMBER]);
    await client.query("select public.svc_add_access_request($1, 'pending@test.invalid', 'Pat', null)", [PENDING]);
    await client.query("select public.svc_set_flags($1, $2, null, true)", [OWNER, BETA]);
  });
  afterEach(async () => client.query("rollback"));

  it("only the owner and co-owners manage rollouts", async () => {
    await asUser(MEMBER);
    await expectFail("select public.admin_get_rollouts()", [], /Only the owner or a co-owner/);
    await expectFail("select public.admin_set_rollout('0.3.0', now(), null)", [], /Only the owner or a co-owner/);
    await expectFail("select public.admin_rollout_person('0.3.0', $1, true)", [MEMBER], /Only the owner or a co-owner/);
    await expectFail("select * from app.update_rollouts", [], /permission denied/);
    await asUser(CO);
    await expectFail("select public.admin_set_rollout('0.3', now(), null)", [], /not a version number/);
    await expectFail("select public.admin_rollout_person('0.3.0', $1, true)", [PENDING], /Only people who have access/);
    await set(CO, "0.3.0", null, null);
    const ov = (await one("select public.admin_get_rollouts() as o")).o as { rollouts: Record<string, unknown>[]; people: Record<string, unknown>[]; betaTesters: number };
    expect(ov.rollouts).toMatchObject([{ version: "0.3.0", betaAt: null, everyoneAt: null, paused: false, updatedBy: "co@test.invalid" }]);
    expect(ov.people.map((p) => p["email"])).toEqual(["owner@test.invalid", "co@test.invalid", "beta@test.invalid", "member@test.invalid"]);
    expect(ov.betaTesters).toBe(1);
    const log = (await one("select public.get_admin_log() as l")).l as { action: string; detail: Record<string, unknown> }[];
    expect(log[0]).toMatchObject({ action: "rollout", detail: { version: "0.3.0", paused: false } });
  });

  it("held, beta, picked people, everyone, paused", async () => {
    // Held: nobody gets it, and it's blocked for everyone.
    await set(OWNER, "0.3.0", null, null);
    for (const id of [OWNER, CO, BETA, MEMBER]) expect(await check(id)).toEqual({ allowed: [], blocked: ["0.3.0"] });

    // Beta now: beta testers, the owner and co-owners.
    await set(OWNER, "0.3.0", new Date(Date.now() - 60_000).toISOString(), null);
    for (const id of [OWNER, CO, BETA]) expect((await check(id)).allowed).toEqual(["0.3.0"]);
    expect(await check(MEMBER)).toEqual({ allowed: [], blocked: ["0.3.0"] });

    // A hand-picked member gets it too; taking them off takes it back.
    await asUser(CO);
    await client.query("select public.admin_rollout_person('0.3.0', $1, true)", [MEMBER]);
    expect((await check(MEMBER)).allowed).toEqual(["0.3.0"]);
    await asUser(CO);
    await client.query("select public.admin_rollout_person('0.3.0', $1, false)", [MEMBER]);
    expect((await check(MEMBER)).allowed).toEqual([]);

    // Everyone scheduled in the future: not yet. In the past: everyone.
    await set(OWNER, "0.3.0", new Date(Date.now() - 60_000).toISOString(), new Date(Date.now() + 3_600_000).toISOString());
    expect((await check(MEMBER)).allowed).toEqual([]);
    await asService();
    expect((await one("select public.svc_rollouts() as r")).r).toEqual([{ version: "0.3.0", public: false, githubPublic: null }]);
    await set(OWNER, "0.3.0", new Date(Date.now() - 60_000).toISOString(), new Date(Date.now() - 1_000).toISOString());
    expect((await check(MEMBER)).allowed).toEqual(["0.3.0"]);
    await asService();
    expect((await one("select public.svc_rollouts() as r")).r).toEqual([{ version: "0.3.0", public: true, githubPublic: null }]);

    // Paused: nobody new, even beta testers.
    await set(CO, "0.3.0", new Date(Date.now() - 60_000).toISOString(), new Date(Date.now() - 1_000).toISOString(), true);
    for (const id of [OWNER, BETA, MEMBER]) expect(await check(id)).toEqual({ allowed: [], blocked: ["0.3.0"] });
  });

  it("records each person's version; waiting logins get nothing and record nothing", async () => {
    await check(MEMBER, "0.3.0");
    await check(BETA, "0.2.2");
    await check(PENDING, "0.2.2");
    await asUser(OWNER);
    const ov = (await one("select public.admin_get_rollouts() as o")).o as { people: { email: string; version: string | null }[] };
    expect(Object.fromEntries(ov.people.map((p) => [p.email, p.version]))).toEqual({
      "owner@test.invalid": null, "co@test.invalid": null, "beta@test.invalid": "0.2.2", "member@test.invalid": "0.3.0",
    });
    await asService();
    expect((await one("select count(*)::int as n from app.client_versions where user_id = $1", [PENDING])).n).toBe(0);
  });

  it("sync-releases records the download page state", async () => {
    await set(OWNER, "0.3.0", null, null);
    await asUser(MEMBER);
    await expectFail("select public.svc_rollout_synced('0.3.0', true)", [], /permission denied/);
    await asService();
    await client.query("select public.svc_rollout_synced('0.3.0', false, null)");
    await asUser(OWNER);
    const ov = (await one("select public.admin_get_rollouts() as o")).o as { rollouts: Record<string, unknown>[] };
    expect(ov.rollouts[0]).toMatchObject({ githubPublic: false, githubError: null });
    expect(ov.rollouts[0]!["githubSyncedAt"]).not.toBeNull();
  });
});
