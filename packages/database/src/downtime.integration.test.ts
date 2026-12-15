/**
 * Downtime (migration 20261215140000). Same setup as admin.integration.test.ts: runs only when TEST_DATABASE_URL points
 * at a disposable Postgres with all migrations applied. TEST DATA ONLY.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";

const url = process.env["TEST_DATABASE_URL"];
const OWNER = "00000000-0000-4000-8000-0000000000d1";
const CO = "00000000-0000-4000-8000-0000000000d2";
const MEMBER = "00000000-0000-4000-8000-0000000000d3";

type Status = { isAdmin: boolean; paused: { feature: string; note: string | null; since: string; by: string | null }[] };

describe.skipIf(!url)("downtime (integration, TEST DATA)", () => {
  let client: pg.Client;
  beforeAll(async () => { client = new pg.Client({ connectionString: url }); await client.connect(); });
  afterAll(async () => client?.end());

  const asUser = async (id: string) => {
    await client.query("set local role authenticated");
    await client.query("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)", [JSON.stringify({ sub: id, role: "authenticated" }), id]);
  };
  const asAnon = async () => {
    await client.query("set local role anon");
    await client.query("select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true)");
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
  const status = async () => (await client.query("select public.downtime_status() as s")).rows[0].s as Status;
  const set = async (feature: string, on: boolean, note: string | null = null) =>
    (await client.query("select public.admin_set_downtime($1, $2, $3, $4) as s", [feature, on, note, `Label ${feature}`])).rows[0].s as Status;

  beforeEach(async () => {
    await client.query("begin");
    await client.query("insert into auth.users (id, email) values ($1, 'owner@test.invalid')", [OWNER]);
    await client.query("insert into auth.users (id, email) values ($1, 'co@test.invalid'), ($2, 'm@test.invalid')", [CO, MEMBER]);
    await asService();
    await client.query("select public.svc_set_viewer($1, 'Co', 'co_owner')", [CO]);
    await client.query("select public.svc_set_viewer($1, 'M')", [MEMBER]);
  });
  afterEach(async () => client.query("rollback"));

  it("co-owners pause and un-pause; everyone (even signed out) sees it; only admins see who", async () => {
    await asUser(CO);
    let s = await set("link.youtube-analytics", true, "Google is down");
    expect(s.isAdmin).toBe(true);
    expect(s.paused).toEqual([expect.objectContaining({ feature: "link.youtube-analytics", note: "Google is down", by: "co@test.invalid" })]);

    await asUser(MEMBER);
    s = await status();
    expect(s.isAdmin).toBe(false);
    expect(s.paused).toEqual([expect.objectContaining({ feature: "link.youtube-analytics", note: "Google is down", by: null })]);

    await asAnon();
    expect((await status()).paused.map((p) => p.feature)).toEqual(["link.youtube-analytics"]);

    await asUser(OWNER);
    await set("link.youtube-analytics", true, "Back tonight"); // note change
    await set("link.youtube-analytics", true, "Back tonight"); // no change: not logged again
    s = await set("link.youtube-analytics", false);
    expect(s.paused).toEqual([]);

    const log = (await client.query("select public.admin_downtime_history(50) as l")).rows[0].l as { action: string; actor: string; detail: Record<string, unknown> }[];
    expect(log.map((l) => l.action)).toEqual(["downtime_off", "downtime_note", "downtime_on"]);
    expect(log[2]).toMatchObject({ actor: "co@test.invalid", detail: { feature: "link.youtube-analytics", label: "Label link.youtube-analytics", note: "Google is down" } });
    expect(log[0]).toMatchObject({ actor: "owner@test.invalid", detail: { note: "Back tonight", minutes: 0 } });
    // It's in the general Records activity too.
    const all = (await client.query("select public.get_admin_log(null, 10) as l")).rows[0].l as { action: string }[];
    expect(all.map((l) => l.action)).toContain("downtime_on");
  });

  it("refuses members, signed-out callers and bad input", async () => {
    await asUser(MEMBER);
    await expectFail("select public.admin_set_downtime('videos', true)", [], /Only the owner or a co-owner/);
    await expectFail("select public.admin_downtime_history()", [], /Only the owner or a co-owner/);
    await expectFail("select * from app.downtime", [], /permission denied/);
    await asAnon();
    await expectFail("select public.admin_set_downtime('videos', true)", [], /permission denied/);
    await asUser(OWNER);
    await expectFail("select public.admin_set_downtime('Bad Id!', true)", [], /isn't a feature/);
    await expectFail("select public.admin_set_downtime('videos', true, $1)", ["x".repeat(501)], /under 500/);
  });
});
