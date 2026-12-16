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
    expect(inbox[0]!.body).toBe("Your display name is now second (it was fresh.name). Asked in Discord");
    await asUser(OWNER);
    // Display names aren't unique (migration 000150): another person can have the same one.
    await one("select public.admin_rename($1, 'SECOND', 'x')", [CO]);
    const rec = (await one("select public.get_records() as r")).r as { people: { userId: string; username: string | null; usernames: string[] }[] };
    expect(rec.people.find((p) => p.userId === MEMBER)).toMatchObject({ username: "second", usernames: ["fresh.name", "second"] });

    // @ handles: admins change them with a message (no 30-day wait), they stay unique, the owner's stays locked.
    await asUser(CO);
    await expectFail("select public.admin_set_handle($1, 'new.at', '')", [MEMBER], /short message/);
    await expectFail("select public.admin_set_handle($1, 'bad at!', 'x')", [MEMBER], /./);
    expect((await one("select public.admin_set_handle($1, '@Member.One', 'Clearer') as h", [MEMBER])).h).toBe("Member.One");
    expect((await one("select public.admin_set_handle($1, 'member.two', 'Again') as h", [MEMBER])).h).toBe("member.two");
    const coHandle = (await one("select handle from public.profiles where user_id = $1", [CO])).handle as string;
    await expectFail("select public.admin_set_handle($1, $2, 'taken')", [MEMBER, coHandle.toUpperCase()], /taken/);
    await expectFail("select public.admin_set_handle($1, 'boss', 'no')", [OWNER], /Only the owner can change/);
    await asUser(MEMBER);
    await expectFail("select public.admin_set_handle($1, 'selfie', 'me')", [MEMBER], /Only the owner or a co-owner/);
    expect(((await one("select public.my_messages() as m")).m as { title: string }[])[0]!.title).toBe("Your @ was changed");
    await asUser(OWNER);
    const rec2 = (await one("select public.get_records() as r")).r as { people: { userId: string; handle: string | null }[] };
    expect(rec2.people.find((p) => p.userId === MEMBER)!.handle).toBe("member.two");
    expect(((await one("select public.get_admin_log() as l")).l as { action: string }[]).filter((l) => l.action === "set_handle")).toHaveLength(2);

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

  it("a VIP payment gives the person a + and alerts every admin; renewals, cancellations and repeats are handled", async () => {
    await asService();
    expect((await one("select public.svc_record_vip_event('evt_1', 'paid', $1, 'MEMBER@test.invalid', 299, 'usd', 'cus_1', 'sub_1') as r", [MEMBER])).r).toBe("recorded");
    expect((await one("select public.svc_record_vip_event('evt_1', 'paid', $1, null, 299, 'usd') as r", [MEMBER])).r).toBe("duplicate");
    expect((await one("select vip_pending, is_vip, vip_customer_id from app.account_status where user_id = $1", [MEMBER]))).toEqual({ vip_pending: true, is_vip: false, vip_customer_id: "cus_1" });
    const alerts = (await client.query("select owner_id, rule_kind, title, body from public.alerts where rule_kind = 'vip_payment' order by owner_id")).rows;
    expect(alerts.map((a) => a.owner_id).sort()).toEqual([OWNER, CO].sort());
    expect(alerts[0].body).toContain("member@test.invalid");
    // Members can't see payments or alerts of others; admins can see payment records.
    await asUser(MEMBER);
    await expectFail("select public.admin_vip_payments()", [], /Only the owner or a co-owner/);
    expect((await one("select count(*)::int as n from public.alerts where rule_kind = 'vip_payment'")).n).toBe(0);
    expect((await one("select public.my_status() as s")).s).toMatchObject({ vipPending: true, isVip: false });
    await asUser(CO);
    expect(((await one("select public.admin_vip_payments() as p")).p as unknown[]).length).toBe(1);
    await client.query("select public.admin_set_flags($1, true)", [MEMBER]);
    await asService();
    // A renewal found by customer id: no new "+" because they're already VIP.
    expect((await one("select public.svc_record_vip_event('evt_2', 'renewed', null, null, 299, 'usd', 'cus_1') as r")).r).toBe("recorded");
    expect((await one("select vip_pending from app.account_status where user_id = $1", [MEMBER])).vip_pending).toBe(false);
    expect((await one("select public.svc_record_vip_event('evt_3', 'cancelled', null, null, null, null, 'cus_1') as r")).r).toBe("recorded");
    expect((await one("select vip_cancelled_at is not null as c, is_vip from app.account_status where user_id = $1", [MEMBER]))).toEqual({ c: true, is_vip: true });
    // Someone who isn't in the app: recorded as unmatched and alerted.
    expect((await one("select public.svc_record_vip_event('evt_4', 'paid', $1, 'stranger@test.invalid', 299, 'usd') as r", [OTHER])).r).toBe("unmatched");
    await asUser(OWNER);
    const log = (await one("select public.get_admin_log($1) as l", [MEMBER])).l as { action: string }[];
    expect(log.map((l) => l.action).filter((a) => a.startsWith("vip") || a.endsWith("vip"))).toEqual(["vip_cancelled", "vip_paid", "grant_vip", "vip_paid"]);
  });

  it("only the owner sets the payment link; everyone with access sees it", async () => {
    await asUser(MEMBER);
    expect((await one("select public.vip_offer() as o")).o).toEqual({ paymentLink: null, manageLink: null, priceCents: 299 });
    await expectFail("select public.admin_set_vip_links('https://buy.stripe.com/test_x', null)", [], /Only the owner/);
    await asUser(CO);
    await expectFail("select public.admin_set_vip_links('https://buy.stripe.com/test_x', null)", [], /Only the owner/);
    await asUser(OWNER);
    await expectFail("select public.admin_set_vip_links('javascript:alert(1)', null)", [], /full https/);
    await client.query("select public.admin_set_vip_links('https://buy.stripe.com/test_abc123', 'https://billing.stripe.com/p/login/test_1')");
    await asUser(MEMBER);
    expect((await one("select public.vip_offer() as o")).o).toMatchObject({ paymentLink: "https://buy.stripe.com/test_abc123" });
    await asUser(PENDING);
    expect((await one("select public.vip_offer() as o")).o).toBeNull();
  });

  it("only the owner sets the Discord invite; everyone with access sees it", async () => {
    await asUser(MEMBER);
    expect((await one("select public.community_links() as o")).o).toEqual({ discordInvite: null, tiktok: null, youtube: null, instagram: null });
    await expectFail("select public.admin_set_discord_invite('https://discord.gg/AbC123')", [], /Only the owner/);
    await asUser(CO);
    await expectFail("select public.admin_set_discord_invite('https://discord.gg/AbC123')", [], /Only the owner/);
    await asUser(OWNER);
    await expectFail("select public.admin_set_discord_invite('https://evil.test/AbC123')", [], /Discord invite/);
    expect((await one("select public.admin_set_discord_invite(' https://discord.gg/AbC123 ') as o")).o).toMatchObject({ discordInvite: "https://discord.gg/AbC123" });
    await asUser(MEMBER);
    expect((await one("select public.community_links() as o")).o).toMatchObject({ discordInvite: "https://discord.gg/AbC123" });
    await asUser(PENDING);
    expect((await one("select public.community_links() as o")).o).toBeNull();
    await asUser(OWNER);
    expect((await one("select public.admin_set_discord_invite('') as o")).o).toMatchObject({ discordInvite: null });
  });

  it("picture frames: earned ones are claimed, VIP / Beta ones follow the status", async () => {
    await asUser(MEMBER);
    expect((await one("select public.equip_frame('frame.ember') as e")).e).toBe("You don't own that frame.");
    await client.query("select public.claim_rewards(array['frame.ember', 'frame.vip-crown'])");
    expect((await one("select public.equip_frame('frame.ember') as e")).e).toBeNull();
    expect((await one("select public.my_profile() as p")).p).toMatchObject({ frameId: "frame.ember" });
    expect((await one("select public.equip_frame('frame.vip-crown') as e")).e).toBe("You don't own that frame."); // not claimable
    await asUser(OWNER);
    await client.query("select public.admin_set_flags($1, true, true)", [MEMBER]);
    await asUser(MEMBER);
    expect((await one("select public.equip_frame('frame.vip-crown') as e")).e).toBeNull();
    expect((await one("select public.equip_frame('frame.beta-circuit') as e")).e).toBeNull();
    await asUser(OWNER);
    await client.query("select public.admin_set_flags($1, false, false)", [MEMBER]);
    await asUser(MEMBER);
    const p = (await one("select public.my_profile() as p")).p as { frameId: string | null; inventory: { itemId: string }[] };
    expect(p.frameId).toBeNull();
    expect(p.inventory.map((i) => i.itemId).filter((i) => i.startsWith("frame."))).toEqual(["frame.ember"]);
    await client.query("select public.equip_frame(null)");
  });

  it("the owner sets TikTok, YouTube and Instagram links; anyone (even signed out) can read them", async () => {
    await asUser(CO);
    await expectFail("select public.admin_set_social_link('tiktok', 'https://www.tiktok.com/@trendscope')", [], /Only the owner/);
    await asUser(OWNER);
    await expectFail("select public.admin_set_social_link('tiktok', 'https://evil.test/@x')", [], /full link/);
    await expectFail("select public.admin_set_social_link('myspace', 'https://myspace.com/x')", [], /Pick Discord/);
    await client.query("select public.admin_set_social_link('tiktok', 'https://www.tiktok.com/@trendscope')");
    await client.query("select public.admin_set_social_link('youtube', 'https://www.youtube.com/@trendscope')");
    expect((await one("select public.admin_set_social_link('discord', 'https://discord.gg/AbC123') as o")).o).toMatchObject({ discordInvite: "https://discord.gg/AbC123" });
    await client.query("set local role anon");
    await client.query("select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true)");
    expect((await one("select public.public_links() as o")).o).toEqual({
      discordInvite: "https://discord.gg/AbC123", tiktok: "https://www.tiktok.com/@trendscope", youtube: "https://www.youtube.com/@trendscope", instagram: null });
    await expectFail("select public.admin_set_social_link('tiktok', '')", [], /permission denied|Only the owner/);
    await asUser(OWNER);
    expect((await one("select public.admin_set_social_link('tiktok', '') as o")).o).toMatchObject({ tiktok: null });
    await client.query("select public.admin_set_social_link('youtube', ''), public.admin_set_social_link('discord', '')");
  });
});
