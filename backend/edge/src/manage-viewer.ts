import { authorize, json, logger, serve, serviceClient } from "./runtime";

/**
 * Owner-only management of the single read-only viewer login (public sign-ups stay disabled).
 * POST { action: "create", email, password } -> creates a confirmed login and marks it as the viewer.
 * POST { action: "remove" }                  -> deletes the viewer's login (their saved items and alerts go with it).
 * The password is never logged or stored by this function; Supabase Auth hashes it.
 */
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

serve(async (req) => {
  const log = logger("edge:manage-viewer");
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const db = serviceClient();
  // Only a signed-in owner token is accepted (the scheduler secret is not a person).
  if ((await authorize(req, db)) !== "manual") return json(401, { error: "Only the owner can manage the viewer." });

  let body: { action?: unknown; email?: unknown; password?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json(400, { error: "Bad request" });
  }

  const { data: existing, error: e0 } = await db.rpc("svc_viewer_id");
  if (e0) return json(500, { error: "Backend not updated yet (run the deploy step)." });

  if (body.action === "remove") {
    if (!existing) return json(200, { removed: false });
    const { error } = await db.auth.admin.deleteUser(String(existing));
    if (error) {
      log.warn("remove viewer failed", { reason: error.message });
      return json(500, { error: "Could not remove the viewer. Try again." });
    }
    return json(200, { removed: true });
  }

  if (body.action !== "create") return json(400, { error: "Unknown action" });
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!EMAIL.test(email)) return json(400, { error: "That email address doesn't look right." });
  if (password.length < 10 || password.length > 72) return json(400, { error: "Use a password of 10 to 72 characters." });
  if (existing) return json(409, { error: "There is already a viewer. Remove them first." });

  const { data: created, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !created.user) {
    const taken = /already|registered|exists/i.test(error?.message ?? "");
    log.warn("create viewer failed", { reason: error?.message ?? "no user" });
    return json(taken ? 409 : 500, { error: taken ? "That email already has a login." : "Could not create the login. Try again." });
  }
  const { error: e2 } = await db.rpc("svc_set_viewer", { p_user_id: created.user.id });
  if (e2) {
    await db.auth.admin.deleteUser(created.user.id); // don't leave a login that has no role
    log.warn("set viewer failed", { reason: e2.message });
    return json(500, { error: "Could not set up the viewer. Try again." });
  }
  return json(200, { email });
});
