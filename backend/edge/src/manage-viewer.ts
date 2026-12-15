import { caller, json, logger, serve, serviceClient, type PersonRole } from "./runtime";
import { mayManage, type Role } from "./people";

/**
 * Managing who can use the app (up to 100 people besides the owner; public sign-ups stay disabled).
 *
 * Who may do what (Jackson, 2026-12-14):
 *   owner     everything below, including making and un-making co-owners.
 *   co_owner  add, approve, deny and remove MEMBERS, and give members a new password. Never touches the owner or
 *             another co-owner, and can't make anyone a co-owner.
 *   others    nothing.
 * Nobody can remove the owner (the owner isn't in the people list at all).
 *
 * POST { action: "create", email, password, name?, role?, beta?, vip? } -> creates a confirmed login with that role
 *                                                         (default member), optionally marked beta tester and/or VIP.
 * POST { action: "remove", userId }                       -> deletes that login (their saves, alerts and usage go with it).
 * POST { action: "set-password", userId, password }        -> gives that login a new password.
 * POST { action: "set-role", userId, role }                -> owner only: member <-> co_owner.
 * POST { action: "approve", userId, role? }                -> turns a waiting access request into a member (or co-owner: owner only).
 * POST { action: "deny", userId }                          -> deletes a waiting request and its login.
 * Passwords are never logged or stored by this function; Supabase Auth hashes them.
 * Every action is written to the admin log (Records tab, migration 000050) without the password.
 */
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const badPassword = (p: string) => p.length < 10 || p.length > 72;

serve(async (req) => {
  const log = logger("edge:manage-viewer");
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const db = serviceClient();
  const me = await caller(req, db);
  if (!me || !mayManage(me.role, null)) return json(401, { error: "Only the owner or a co-owner can manage people." });

  let body: { action?: unknown; email?: unknown; password?: unknown; name?: unknown; userId?: unknown; role?: unknown; beta?: unknown; vip?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json(400, { error: "Bad request" });
  }
  const role: Role | undefined = body.role === "co_owner" ? "co_owner" : body.role === "member" ? "member" : undefined;
  const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 40) : null;

  /** The person an action is about, with their current role, after the permission check. */
  const target = async (): Promise<{ id: string; role: PersonRole } | Response> => {
    const id = typeof body.userId === "string" && UUID.test(body.userId) ? body.userId : null;
    if (!id) return json(400, { error: "Which login? (missing id)" });
    const { data, error } = await db.rpc("svc_user_role", { p_user_id: id });
    if (error) return json(500, { error: "Backend not updated yet (run the deploy step)." });
    const r = data as PersonRole | null;
    if (!r) return json(404, { error: "That login isn't in your people list." });
    if (!mayManage(me.role, r, role)) return json(403, { error: r === "owner" ? "Nobody can change the owner." : "Only the owner can change co-owners." });
    return { id, role: r };
  };

  /** Admin log (best effort: before migration 000050 is deployed the call fails and nothing is logged). */
  const audit = async (targetId: string, action: string, detail: Record<string, unknown> = {}) => {
    const { error } = await db.rpc("svc_admin_log", { p_actor: me.userId, p_target: targetId, p_action: action, p_detail: detail });
    if (error) log.warn("admin log failed", { action, reason: error.message });
  };

  const setRole = async (id: string, r: Role | undefined) => {
    const { error } = await db.rpc("svc_set_viewer", { p_user_id: id, p_name: name, p_role: r ?? null });
    if (!error) return null;
    log.warn("set role failed", { reason: error.message });
    const full = /up to 100/i.test(error.message);
    return json(full ? 409 : 500, { error: full ? "You can have up to 100 people. Remove someone first." : "Could not save that. Try again." });
  };

  switch (body.action) {
    case "remove":
    case "deny": {
      const t = await target();
      if (t instanceof Response) return t;
      if (body.action === "deny" && t.role !== "pending") return json(400, { error: "That request was already handled." });
      // Logged first, while the login (and so its email) still exists; a failed delete is logged too.
      await audit(t.id, body.action, { role: t.role });
      const { error } = await db.auth.admin.deleteUser(t.id);
      if (error) {
        log.warn("remove login failed", { reason: error.message });
        await audit(t.id, "remove_failed");
        return json(500, { error: "Could not remove the login. Try again." });
      }
      return json(200, { removed: true });
    }
    case "set-password": {
      const password = typeof body.password === "string" ? body.password : "";
      if (badPassword(password)) return json(400, { error: "Use a password of 10 to 72 characters." });
      const t = await target();
      if (t instanceof Response) return t;
      const { error } = await db.auth.admin.updateUserById(t.id, { password });
      if (error) {
        log.warn("set password failed", { reason: error.message });
        return json(500, { error: "Could not change the password. Try again." });
      }
      await audit(t.id, "reset_password");
      return json(200, { changed: true });
    }
    case "set-role": {
      if (!role) return json(400, { error: "Pick member or co-owner." });
      if (me.role !== "owner") return json(403, { error: "Only the owner can make or remove co-owners." });
      const t = await target();
      if (t instanceof Response) return t;
      if (t.role === "pending") return json(400, { error: "Approve the request first." });
      const failed = await setRole(t.id, role);
      if (failed) return failed;
      await audit(t.id, "set_role", { from: t.role, to: role });
      return json(200, { role });
    }
    case "approve": {
      const t = await target();
      if (t instanceof Response) return t;
      if (t.role !== "pending") return json(400, { error: "That request was already handled." });
      const failed = await setRole(t.id, role ?? "member");
      if (failed) return failed;
      await audit(t.id, "approve", { role: role ?? "member" });
      return json(200, { approved: true });
    }
    case "create":
      break;
    default:
      return json(400, { error: "Unknown action" });
  }

  if (!mayManage(me.role, null, role)) return json(403, { error: "Only the owner can make co-owners." });
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!EMAIL.test(email)) return json(400, { error: "That email address doesn't look right." });
  if (badPassword(password)) return json(400, { error: "Use a password of 10 to 72 characters." });

  const { data: created, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !created.user) {
    const taken = /already|registered|exists/i.test(error?.message ?? "");
    log.warn("create login failed", { reason: error?.message ?? "no user" });
    return json(taken ? 409 : 500, { error: taken ? "That email already has a login. If they asked for access, approve the request instead." : "Could not create the login. Try again." });
  }
  const failed = await setRole(created.user.id, role ?? "member");
  if (failed) {
    await db.auth.admin.deleteUser(created.user.id); // don't leave a login that has no role
    return failed;
  }
  const beta = body.beta === true;
  const vip = body.vip === true;
  await audit(created.user.id, "create", { role: role ?? "member", ...(beta ? { beta } : {}), ...(vip ? { vip } : {}) });
  if (beta || vip) {
    const { error: e2 } = await db.rpc("svc_set_flags", { p_actor: me.userId, p_user: created.user.id, p_vip: vip || null, p_beta: beta || null });
    if (e2) {
      log.warn("set flags failed", { reason: e2.message });
      return json(200, { email, warning: "The login was made, but Beta / VIP couldn't be saved. Set them in Records." });
    }
  }
  return json(200, { email });
});
