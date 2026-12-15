import { downtimePause, env, json, logger, pausedMessage, serve, serviceClient } from "./runtime";

/**
 * "Request access" on the sign-in screen (no account needed). Creates a login with the password the person chose,
 * but with no role: it can sign in and sees only "Waiting for approval" until the owner or a co-owner approves it
 * in Settings > People (manage-viewer "approve"). Nothing else is readable by a waiting login (RLS).
 *
 * POST { email, password, name, note? } with the app's publishable key.
 * Abuse limits: at most 200 waiting requests in total (svc_add_access_request), 5 tries per IP per hour (in memory,
 * best effort), and the same sizes as everywhere else. Emails the owner a heads-up when Resend is set up.
 */
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const tries = new Map<string, number[]>();

function tooMany(ip: string): boolean {
  const now = Date.now();
  const list = (tries.get(ip) ?? []).filter((t) => now - t < 3600_000);
  list.push(now);
  tries.set(ip, list);
  return list.length > 5;
}

serve(async (req) => {
  const log = logger("edge:request-access");
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (tooMany(ip)) return json(429, { error: "Too many tries. Wait an hour and try again." });

  let body: { email?: unknown; password?: unknown; name?: unknown; note?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json(400, { error: "Bad request" });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 40) : "";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "";
  if (!EMAIL.test(email)) return json(400, { error: "That email address doesn't look right." });
  if (password.length < 10 || password.length > 72) return json(400, { error: "Choose a password of 10 to 72 characters." });
  if (!name) return json(400, { error: "Type your name so the owner knows who you are." });

  const db = serviceClient();
  const paused = await downtimePause(db, ["link.request-access"]);
  if (paused) return json(503, { error: pausedMessage("Requesting access", paused.note) });
  const { data: waiting, error: we } = await db.rpc("svc_waiting_requests");
  if (we) return json(404, { error: "Requests aren't open yet." });
  if (Number(waiting) >= 200) return json(429, { error: "Too many people are waiting right now. Try again in a day or two." });

  const { data: created, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !created.user) {
    const taken = /already|registered|exists/i.test(error?.message ?? "");
    if (!taken) log.warn("request: create login failed", { reason: error?.message ?? "no user" });
    // Same answer whether or not the address exists, so this can't be used to find out who has a login.
    return taken ? json(200, { requested: true }) : json(500, { error: "Couldn't send the request. Try again." });
  }
  const { error: e2 } = await db.rpc("svc_add_access_request", { p_user_id: created.user.id, p_email: email, p_name: name, p_note: note || null });
  if (e2) {
    await db.auth.admin.deleteUser(created.user.id);
    log.warn("request: save failed", { reason: e2.message });
    return json(500, { error: "Couldn't send the request. Try again." });
  }

  // Heads-up email to the owner (optional; same Resend setup as feedback). Never includes the password.
  const key = env("RESEND_API_KEY");
  const to = env("FEEDBACK_TO");
  if (key && to) {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: env("FEEDBACK_FROM") ?? "Trendscope <onboarding@resend.dev>", to: [to],
        subject: `[SocialIntel Access] ${name} asked for access`,
        text: `${name} (${email}) asked to use Trendscope.${note ? `\n\nTheir note: ${note}` : ""}\n\nOpen the app > Settings > People to approve or deny.`,
      }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => undefined);
  }
  return json(200, { requested: true });
});
