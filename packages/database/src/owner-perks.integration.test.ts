/**
 * Owner lock, admin perks and bulk item grants (migration 000080). Same setup as admin.integration.test.ts: runs only
 * when TEST_DATABASE_URL points at a disposable Postgres with all migrations applied. TEST DATA ONLY.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";

const url = process.env["TEST_DATABASE_URL"];
const OWNER = "00000000-0000-4000-8000-0000000000b1";
const CO = "00000000-0000-4000-8000-0000000000b2";
const MEMBER = "00000000-0000-4000-8000-0000000000b3";
const MEMBER2 = "00000000-0000-4000-8000-0000000000b4";
const CO2 = "00000000-0000-4000-8000-0000000000b5";

describe.skipIf(!url)("owner lock, admin perks, bulk give (integration, TEST DATA)", () => {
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
  type Profile = { isVip: boolean; isBeta: boolean; perksByRole: boolean; themeUnlocksLeft: number | null; inventory: { itemId: string; source: string }[] };
  const profile = async () => (await one("select public.my_profile() as p")).p as Profile;
  const paidItems = async () => (await client.query("select id from public.cosmetics where source <> 'free' order by id")).rows.map((r) => r.id as string);

  beforeEach(async () => {
    await client.query("begin");
    await client.query("insert into auth.users (id, email) values ($1, 'owner@test.invalid')", [OWNER]);
    await client.query("insert into auth.users (id, email) values ($1, 'co@test.invalid'), ($2, 'm1@test.invalid'), ($3, 'm2@test.invalid'), ($4, 'co2@test.invalid')", [CO, MEMBER, MEMBER2, CO2]);
    await asService();
    await client.query("select public.svc_set_viewer($1, 'Co', 'co_owner')", [CO]);
    await client.query("select public.svc_set_viewer($1, 'Co2', 'co_owner')", [CO2]);
    await client.query("select public.svc_set_viewer($1, 'M1')", [MEMBER]);
    await client.query("select public.svc_set_viewer($1, 'M2')", [MEMBER2]);
  });
  afterEach(async () => client.query("rollback"));

  it("owner and co-owners have every cosmetic, VIP and beta through their role, including items added later", async () => {
    const all = await paidItems();
    for (const who of [OWNER, CO]) {
      await asUser(who);
      const p = await profile();
      expect(p).toMatchObject({ isVip: true, isBeta: true, perksByRole: true, themeUnlocksLeft: null });
      expect(p.inventory.map((i) => i.itemId).sort()).toEqual(all);
      expect((await one("select public.equip_banner('banner.lv50') as r")).r).toBeNull(); // a reward banner they never earned
      expect((await one("select public.equip_banner('banner.vip') as r")).r).toBeNull();
      expect((await one("select public.set_my_theme('theme.galaxy') as r")).r).toBeNull();
      expect((await one("select public.my_status() as s")).s).toMatchObject({ isVip: true, isBeta: true, byRole: true });
    }
    // Nothing was written to their inventory for the role perks (only Founder / Co-owner banners and drops).
    const rows = (await client.query("select item_id from public.inventory where user_id = $1 and source not in ('drop', 'special')", [CO])).rows;
    expect(rows).toEqual([]);

    // A cosmetic added in the future is theirs straight away.
    await asService();
    await client.query("insert into public.cosmetics (id, kind, name, rarity, source, sort) values ('banner.future', 'banner', 'Future', 'legendary', 'reward', 999)");
    await asUser(CO);
    expect((await profile()).inventory.map((i) => i.itemId)).toContain("banner.future");
    expect((await one("select app.owns_item($1, 'banner.future') as o", [CO])).o).toBe(true);

    // Members don't.
    await asUser(MEMBER);
    const m = await profile();
    expect(m).toMatchObject({ isVip: false, isBeta: false, perksByRole: false, themeUnlocksLeft: 10 });
    expect((await one("select public.equip_banner('banner.lv50') as r")).r).toMatch(/don't own/);
    expect((await one("select public.set_my_theme('theme.galaxy') as r")).r).toMatch(/Unlock/);

    // Made a member again: the perks go away by themselves.
    await asService();
    await client.query("select public.svc_set_viewer($1, 'Co', 'member')", [CO]);
    expect((await one("select app.is_vip($1) as v, app.is_beta($1) as b, app.owns_item($1, 'banner.lv50') as o", [CO]))).toEqual({ v: false, b: false, o: false });
  });

  it("Records lists the owner, locked for everyone but the owner; VIP and beta show as included with the role", async () => {
    await asUser(CO);
    let people = ((await one("select public.get_records() as r")).r as { people: Record<string, unknown>[] }).people;
    expect(people.find((p) => p["userId"] === OWNER)).toMatchObject({ role: "owner", canManage: false, locked: true, isVip: true, isBeta: true, perksByRole: true });
    expect(people.find((p) => p["userId"] === MEMBER)).toMatchObject({ canManage: true, locked: false, isVip: false, perksByRole: false });
    await asUser(OWNER);
    people = ((await one("select public.get_records() as r")).r as { people: Record<string, unknown>[] }).people;
    expect(people.find((p) => p["userId"] === OWNER)).toMatchObject({ canManage: true, locked: false });
    await asUser(MEMBER);
    await expectFail("select public.get_records()", [], /Only the owner or a co-owner/);
    await expectFail("select public.get_records_base()", [], /permission denied/);
  });

  it("nobody but the owner can change the owner's account, even through a direct write", async () => {
    await asUser(CO);
    await expectFail("select public.admin_strike($1, 1)", [OWNER], /Only the owner can change/);
    await expectFail("select public.admin_set_flags($1, false, false)", [OWNER], /Only the owner can change/);
    await expectFail("select public.admin_set_note($1, 'x')", [OWNER], /Only the owner can change/);
    await expectFail("select public.admin_rename($1, 'notowner', 'x')", [OWNER], /Only the owner can change/);
    await expectFail("select public.admin_give_item($1, 'banner.01')", [OWNER], /Only the owner can change/);
    await expectFail("select public.admin_take_item($1, 'banner.owner')", [OWNER], /Only the owner can change/);
    await expectFail("select public.admin_rollout_person('0.3.2', $1, true)", [OWNER], /Only the owner can change the owner's account/);
    // The table trigger catches writes that skip the function checks (simulated as a privileged write by a co-owner).
    await client.query("reset role");
    await expectFail("insert into app.account_status (user_id, strikes) values ($1, 5)", [OWNER], /Only the owner can change the owner's account/);
    await expectFail("insert into public.profiles (user_id, username) values ($1, 'hijack') on conflict (user_id) do update set username = 'hijack'", [OWNER], /Only the owner can change the owner's account/);
    await expectFail("insert into public.inventory (user_id, item_id, kind, source) values ($1, 'banner.01', 'banner', 'admin')", [OWNER], /Only the owner can change the owner's account/);
    // The owner can change their own account; server jobs (no signed-in person) aren't blocked.
    await asUser(OWNER);
    expect((await one("select public.admin_strike($1, 1) as n", [OWNER])).n).toBe(1);
    expect((await one("select public.set_my_username('jackson') as r")).r).toBeNull();
    await asService();
    await client.query("update app.account_status set strikes = 0 where user_id = $1", [OWNER]);
    // A co-owner can still change members.
    await asUser(CO);
    expect((await one("select public.admin_strike($1, 1) as n", [MEMBER])).n).toBe(1);
  });

  it("bulk give: many items to many people in one go, skipping the owner and admins, logged per person", async () => {
    await asUser(MEMBER);
    await expectFail("select public.admin_bulk_give($1, $2)", [[MEMBER], ["banner.01"]], /Only the owner or a co-owner/);
    await asUser(CO);
    await expectFail("select public.admin_bulk_give($1, $2)", [[], ["banner.01"]], /at least one person/);
    await expectFail("select public.admin_bulk_give($1, $2)", [[MEMBER], ["banner.nope"]], /no item called banner.nope/);
    await expectFail("select public.admin_bulk_give($1, $2)", [[MEMBER], ["theme.dark"]], /no item called/); // free themes aren't items
    await asService();
    await client.query("select app.grant_item($1, 'banner.02', 'admin', null)", [MEMBER2]);
    await asUser(CO);
    const r = (await one("select public.admin_bulk_give($1, $2) as r", [[MEMBER, MEMBER2, OWNER, CO2, CO], ["banner.01", "banner.02", "theme.galaxy"]])).r as {
      people: number; given: number; alreadyHad: number; skipped: { userId: string; reason: string }[] };
    expect(r).toMatchObject({ people: 2, given: 5, alreadyHad: 1 });
    expect(r.skipped.map((s) => [s.userId, s.reason]).sort()).toEqual([[OWNER, "owner"], [CO, "has_everything"], [CO2, "has_everything"]].sort());
    await asUser(MEMBER2);
    expect((await profile()).inventory.map((i) => i.itemId)).toEqual(expect.arrayContaining(["banner.01", "banner.02", "theme.galaxy"]));
    await asUser(OWNER);
    const log = (await one("select public.get_admin_log() as l")).l as { action: string; target: string | null; detail: Record<string, unknown> }[];
    const bulk = log.filter((l) => l.action === "inventory_add_bulk");
    expect(bulk.map((l) => [l.target, l.detail["count"]]).sort()).toEqual([["m1@test.invalid", 3], ["m2@test.invalid", 2]]);
    expect(log.find((l) => l.action === "bulk_give")!.detail).toMatchObject({ people: 2, given: 5, picked: 5, itemCount: 3, skipped: 3 });
    // The owner can include co-owners (who already have everything) and gets the same result shape.
    const again = (await one("select public.admin_bulk_give($1, $2) as r", [[MEMBER, CO], ["banner.03"]])).r as { people: number; skipped: { reason: string }[] };
    expect(again.people).toBe(1);
    expect(again.skipped.map((s) => s.reason)).toEqual(["has_everything"]);
  });
});
