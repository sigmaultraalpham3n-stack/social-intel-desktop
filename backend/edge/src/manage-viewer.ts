import { authorize, json, logger, serve, serviceClient } from "./runtime";

/**
 * Owner-only management of the view-only logins (up to 10; public sign-ups stay disabled).
 * POST { action: "create", email, password, name? } -> creates a confirmed login and marks it as a viewer.
 * POST { action: "remove", userId }                 -> deletes that viewer's login (their saved items, alerts and usage go with it).
 * POST { action: "set-password", userId, password } -> gives that viewer a new password.
 * Older app versions send { action: "remove" } without a userId: that removes the only viewer, if there is exactly one.
 * Passwords are never logged or stored by this function; Supabase Auth hashes them.
 */
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const badPassword = (p: string) => p.length < 10 || p.length > 72;

serve(async (req) => {
  const log = logger("edge:manage-viewer");
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const db = serviceClient();
  // Only a signed-in owner token is accepted (the scheduler secret is not a person).
  if ((await authorize(req, db)) !== "manual") return json(401, { error: "Only the owner can manage viewers." });

  let body: { action?: unknown; email?: unknown; password?: unknown; name?: unknown; userId?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json(400, { error: "Bad request" });
  }

  /** The target viewer for remove / set-password, checked to really be a viewer (never the owner or a stranger). */
  const target = async (): Promise<string | Response> => {
    let id = typeof body.userId === "string" && UUID.test(body.userId) ? body.userId : null;
    if (!id && body.action === "remove" && body.userId === undefined) {
      const { data, error } = await db.rpc("svc_viewer_id"); // legacy single-viewer call
      if (error) return json(500, { error: "Backend not updated yet (run the deploy step)." });
      id = data ? String(data) : null;
      if (!id) return json(200, { removed: false });
    }
    if (!id) return json(400, { error: "Which login? (missing id)" });
    const { data: isViewer, error } = await db.rpc("svc_is_viewer", { p_user_id: id });
    if (error) return json(500, { error: "Backend not updated yet (run the deploy step)." });
    if (!isViewer) return json(404, { error: "That login isn't one of your viewers." });
    return id;
  };

  if (body.action === "remove") {
    const id = await target();
    if (typeof id !== "string") return id;
    const { error } = await db.auth.admin.deleteUser(id);
    if (error) {
      log.warn("remove viewer failed", { reason: error.message });
      return json(500, { error: "Could not remove the login. Try again." });
    }
    return json(200, { removed: true });
  }

  if (body.action === "set-password") {
    const password = typeof body.password === "string" ? body.password : "";
    if (badPassword(password)) return json(400, { error: "Use a password of 10 to 72 characters." });
    const id = await target();
    if (typeof id !== "string") return id;
    const { error } = await db.auth.admin.updateUserById(id, { password });
    if (error) {
      log.warn("set viewer password failed", { reason: error.message });
      return json(500, { error: "Could not change the password. Try again." });
    }
    return json(200, { changed: true });
  }

  if (body.action !== "create") return json(400, { error: "Unknown action" });
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 40) : null;
  if (!EMAIL.test(email)) return json(400, { error: "That email address doesn't look right." });
  if (badPassword(password)) return json(400, { error: "Use a password of 10 to 72 characters." });

  const { data: created, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !created.user) {
    const taken = /already|registered|exists/i.test(error?.message ?? "");
    log.warn("create viewer failed", { reason: error?.message ?? "no user" });
    return json(taken ? 409 : 500, { error: taken ? "That email already has a login." : "Could not create the login. Try again." });
  }
  const { error: e2 } = await db.rpc("svc_set_viewer", { p_user_id: created.user.id, p_name: name });
  if (e2) {
    await db.auth.admin.deleteUser(created.user.id); // don't leave a login that has no role
    log.warn("set viewer failed", { reason: e2.message });
    const full = /up to 10/i.test(e2.message);
    return json(full ? 409 : 500, { error: full ? "You can have up to 10 viewer logins. Remove one first." : "Could not set up the viewer. Try again." });
  }
  return json(200, { email });
});
