/**
 * Admin records, strikes, VIP and beta (migration 000050). Same setup as db.integration.test.ts: runs only when
 * TEST_DATABASE_URL points at a disposable Postgres with all migrations applied. TEST DATA ONLY.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";

const url = process.env["TEST_DATABASE_URL"];
const OWNER = "00000000-0000-4000-8000-0000000000a1";
const CO = "00000000-0000-4000-8000-0000000000a2";
const MEMBER = "00000000-0000-4000-8000-0000000000a3";
const OTHER = "00000000-0000-4000-8000-0000000000a4";
const PENDING = "00000000-0000-4000-8000-0000000000a5";

describe.skipIf(!url)("admin records (integration, TEST DATA)", () => {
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

  beforeEach(async () => {
    await client.query("begin");
    // The first auth user becomes the owner.
    await client.query("insert into auth.users (id, email) values ($1, 'owner@test.invalid')", [OWNER]);
    await client.query("insert into auth.users (id, email) values ($1, 'co@test.invalid'), ($2, 'member@test.invalid'), ($3, 'other@test.invalid'), ($4, 'pending@test.invalid')", [CO, MEMBER, OTHER, PENDING]);
    await asService();
    await client.query("select public.svc_set_viewer($1, 'Co', 'co_owner')", [CO]);
    await client.query("select public.svc_set_viewer($1, 'Mem')", [MEMBER]);
    await client.query("select public.svc_add_access_request($1, 'pending@test.invalid', 'Pat', null)", [PENDING]);
  });
  afterEach(async () => client.query("rollback"));

  it("only the owner and co-owners can open Records; it lists everyone with their status", async () => {
    await asUser(MEMBER);
    await expectFail("select public.get_records()", [], /Only the owner or a co-owner/);
    await expectFail("select public.get_admin_log()", [], /Only the owner or a co-owner/);
    await expectFail("select * from public.admin_log", [], /permission denied/);
    await asUser(CO);
    const rec = (await one("select public.get_records() as r")).r as { people: Record<string, unknown>[]; removed: unknown[] };
    expect(rec.people.map((p) => [p["email"], p["role"], p["canManage"]])).toEqual([
      ["owner@test.invalid", "owner", false],
      ["co@test.invalid", "co_owner", false],
      ["member@test.invalid", "member", true],
      ["pending@test.invalid", "pending", true],
    ]);
    expect(rec.people.every((p) => !("password" in p) && !("encrypted_password" in p))).toBe(true);
  });

  it("co-owners strike and flag members only; the owner can act on co-owners", async () => {
    await asUser(CO);
    expect((await one("select public.admin_strike($1, 1, 'spam in Discord') as n", [MEMBER])).n).toBe(1);
    expect((await one("select public.admin_strike($1, 2) as n", [MEMBER])).n).toBe(3);
    expect((await one("select public.admin_strike($1, -5) as n", [MEMBER])).n).toBe(0);
    await expectFail("select public.admin_strike($1, 1)", [OWNER], /Only the owner can change/);
    await expectFail("select public.admin_strike($1, 1)", [CO], /Only the owner can change/);
    await expectFail("select public.admin_set_flags($1, true)", [CO], /Only the owner can change/);
    await expectFail("select public.admin_strike($1, 1)", [OTHER], /Only the owner can change/); // not one of the app's people
    await asUser(OWNER);
    expect((await one("select public.admin_strike($1, 1) as n", [CO])).n).toBe(1);
    await asUser(MEMBER);
    await expectFail("select public.admin_strike($1, 1)", [MEMBER], /Only the owner or a co-owner/);
    await expectFail("select public.admin_set_flags($1, true)", [MEMBER], /Only the owner or a co-owner/);
    await asUser(CO);
    const log = (await one("select public.get_admin_log($1) as l", [MEMBER])).l as { action: string; actor: string; detail: Record<string, unknown> }[];
    expect(log.map((l) => l.action)).toEqual(["strike_remove", "strike_add", "strike_add"]);
    expect(log[2]!.detail).toEqual({ change: 1, total: 1, reason: "spam in Discord" });
    expect(log[2]!.actor).toBe("co@test.invalid");
  });

  it("paid VIP shows as waiting (+) until Grant VIP; the grant is logged; is_vip / is_beta follow", async () => {
    await asService();
    await client.query("insert into app.account_status (user_id, vip_pending, vip_paid_at) values ($1, true, now())", [MEMBER]);
    expect((await one("select app.is_vip($1) as v", [MEMBER])).v).toBe(false);
    await asUser(MEMBER);
    expect((await one("select public.my_status() as s")).s).toMatchObject({ isVip: false, vipPending: true, isBeta: false });
    await asUser(CO);
    await client.query("select public.admin_set_flags($1, true, true)", [MEMBER]);
    expect((await one("select app.is_vip($1) as v, app.is_beta($1) as b", [MEMBER]))).toEqual({ v: true, b: true });
    const rec = (await one("select public.get_records() as r")).r as { people: Record<string, unknown>[] };
    const m = rec.people.find((p) => p["userId"] === MEMBER)!;
    expect(m).toMatchObject({ isVip: true, vipPending: false, isBeta: true, vipGrantedBy: "co@test.invalid" });
    const log = (await one("select public.get_admin_log($1) as l", [MEMBER])).l as { action: string }[];
    expect(log.map((l) => l.action).sort()).toEqual(["grant_vip", "set_beta"]);
    await client.query("select public.admin_set_flags($1, false)", [MEMBER]);
    expect((await one("select app.is_vip($1) as v", [MEMBER])).v).toBe(false);
  });

  it("notes are private to admins; removed people stay in Records through the log", async () => {
    await asUser(OWNER);
    await client.query("select public.admin_set_note($1, 'Met at the meetup')", [MEMBER]);
    await asService();
    await client.query("select public.svc_admin_log($1, $2, 'remove')", [OWNER, MEMBER]);
    await client.query("delete from auth.users where id = $1", [MEMBER]);
    await asUser(OWNER);
    const rec = (await one("select public.get_records() as r")).r as { people: Record<string, unknown>[]; removed: Record<string, unknown>[] };
    expect(rec.people.some((p) => p["userId"] === MEMBER)).toBe(false);
    expect(rec.removed).toMatchObject([{ email: "member@test.invalid", removedBy: "owner@test.invalid", action: "remove" }]);
    const log = (await one("select public.get_admin_log() as l")).l as { action: string; target: string }[];
    expect(log.filter((l) => l.target === "member@test.invalid").map((l) => l.action)).toEqual(["remove", "note"]);
  });

  it("messages to everyone show on every Overview until ended; direct messages until dismissed", async () => {
    await asUser(MEMBER);
    await expectFail("select public.admin_send_message(null, 'Hi', 'Spam')", [], /Only the owner or a co-owner/);
    await asUser(CO);
    const b = (await one("select public.admin_send_message(null, 'Maintenance', 'Back at 5 PM') as id")).id;
    await client.query("select public.admin_send_message($1, 'Hello', 'Welcome aboard')", [MEMBER]);
    await expectFail("select public.admin_send_message($1, 'x', 'y')", [OTHER], /that login/);
    await asUser(MEMBER);
    let mine = (await one("select public.my_messages() as m")).m as { id: number; kind: string; title: string; seenBefore: boolean }[];
    expect(mine.map((m) => [m.kind, m.title, m.seenBefore])).toEqual([["broadcast", "Maintenance", false], ["direct", "Hello", false]]);
    await expectFail("select public.dismiss_message($1)", [b], /stay until/);
    await client.query("select public.dismiss_message($1)", [mine[1]!.id]);
    mine = (await one("select public.my_messages() as m")).m as typeof mine;
    expect(mine.map((m) => [m.title, m.seenBefore])).toEqual([["Maintenance", true]]);
    await asUser(OWNER);
    const sent = (await one("select public.admin_list_messages() as l")).l as { title: string; seen: number }[];
    expect(sent.find((m) => m.title === "Maintenance")!.seen).toBe(1);
    await client.query("select public.admin_end_message($1)", [b]);
    await asUser(MEMBER);
    expect((await one("select public.my_messages() as m")).m).toEqual([]);
    await asUser(PENDING);
    expect((await one("select public.my_messages() as m")).m).toEqual([]);
    await asUser(OWNER);
    const log = (await one("select public.get_admin_log() as l")).l as { action: string }[];
    expect(log.map((l) => l.action).filter((a) => a.startsWith("broadcast") || a === "message")).toEqual(["broadcast_end", "message", "broadcast"]);
  });

  it("admins change usernames with a message, and give or take away items; VIP and beta move the special banners", async () => {
    await asUser(CO);
    await expectFail("select public.admin_rename($1, 'newname', '')", [MEMBER], /short message/);
    await expectFail("select public.admin_rename($1, 'bad name!', 'Rules')", [MEMBER], /./);
    expect((await one("select public.admin_rename($1, 'fresh.name', 'Your old name broke rule 2.') as n", [MEMBER])).n).toBe("fresh.name");
    expect((await one("select public.admin_rename($1, 'second', 'Asked in Discord') as n", [MEMBER])).n).toBe("second");
    await expectFail("select public.admin_rename($1, 'x_owner', 'no')", [OWNER], /Only the owner can change/);
    await asUser(MEMBER);
    await expectFail("select public.admin_rename($1, 'selfie', 'me')", [MEMBER], /Only the owner or a co-owner/);
    const inbox = (await one("select public.my_messages() as m")).m as { kind: string; body: string }[];
    expect(inbox.map((m) => m.kind)).toEqual(["rename", "rename"]);
    expect(inbox[0]!.body).toBe("Your username is now second (it was fresh.name). Asked in Discord");
    await asUser(OWNER);
    // Another person can't take that name.
    await expectFail("select public.admin_rename($1, 'SECOND', 'x')", [CO], /taken/);
    const rec = (await one("select public.get_records() as r")).r as { people: { userId: string; username: string | null; usernames: string[] }[] };
    expect(rec.people.find((p) => p.userId === MEMBER)).toMatchObject({ username: "second", usernames: ["fresh.name", "second"] });

    await asUser(CO);
    expect((await one("select public.admin_give_item($1, 'banner.01') as ok", [MEMBER])).ok).toBe(true);
    await expectFail("select public.admin_give_item($1, 'banner.nope')", [MEMBER], /no item/);
    expect((await one("select public.admin_take_item($1, 'banner.01') as ok", [MEMBER])).ok).toBe(true);
    expect((await one("select public.admin_take_item($1, 'banner.01') as ok", [MEMBER])).ok).toBe(false);
    await client.query("select public.admin_set_flags($1, true, true)", [MEMBER]);
    let inv = (await one("select public.admin_inventory($1) as i", [MEMBER])).i as { items: { itemId: string; revokedAt: string | null }[] };
    expect(inv.items.filter((x) => !x.revokedAt).map((x) => x.itemId).sort()).toEqual(["banner.beta", "banner.vip"]);
    expect(inv.items.find((x) => x.itemId === "banner.01")!.revokedAt).not.toBeNull();
    await client.query("select public.admin_set_flags($1, false)", [MEMBER]);
    inv = (await one("select public.admin_inventory($1) as i", [MEMBER])).i as typeof inv;
    expect(inv.items.filter((x) => !x.revokedAt).map((x) => x.itemId)).toEqual(["banner.beta"]);
    await client.query("select public.admin_set_flags($1, true)", [MEMBER]); // VIP again brings the banner back
    inv = (await one("select public.admin_inventory($1) as i", [MEMBER])).i as typeof inv;
    expect(inv.items.filter((x) => !x.revokedAt).map((x) => x.itemId).sort()).toEqual(["banner.beta", "banner.vip"]);
    await asUser(MEMBER);
    await expectFail("select public.admin_inventory($1)", [MEMBER], /Only the owner or a co-owner/);
    await expectFail("select public.admin_give_item($1, 'banner.02')", [MEMBER], /Only the owner or a co-owner/);
    await asUser(OWNER);
    const log = (await one("select public.get_admin_log($1) as l", [MEMBER])).l as { action: string }[];
    expect(log.map((l) => l.action).filter((a) => ["rename", "inventory_add", "inventory_remove"].includes(a))).toEqual(["inventory_remove", "inventory_add", "rename", "rename"]);
  });
});
