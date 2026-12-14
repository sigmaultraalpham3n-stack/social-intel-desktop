import { FEEDBACK_SUBJECT_TAG, feedbackKindLabel, feedbackSubject } from "@sid/shared";
import { env, json, logger, serve, serviceClient } from "./runtime";

/**
 * Feedback tab -> database + email to the owner.
 * POST { kind: "idea" | "bug" | "other", message, name?, appVersion? } with the signed-in user's token.
 * Allowed: the owner or the shared viewer. At most 20 submissions per person per day.
 * Email: Resend's free plan (3,000 a month, no card). Needs Edge Function secrets RESEND_API_KEY and FEEDBACK_TO.
 * Without them, feedback is still saved and the app says so.
 *
 * Subject format (fixed so it can be found by search): "[SocialIntel Feedback] #<id> <Idea|Bug|Other>: <first 60 chars>"
 */
const DAILY_LIMIT = 20;

serve(async (req) => {
  const log = logger("edge:send-feedback");
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const db = serviceClient();

  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return json(401, { error: "Sign in again to send feedback." });
  const { data: u, error: ue } = await db.auth.getUser(auth.slice(7));
  if (ue || !u.user) return json(401, { error: "Sign in again to send feedback." });
  const { data: isOwner } = await db.rpc("svc_is_owner", { p_user_id: u.user.id });
  const { data: viewerId } = await db.rpc("svc_viewer_id");
  const role = isOwner === true ? "owner" : viewerId && String(viewerId) === u.user.id ? "viewer" : null;
  if (!role) return json(403, { error: "This login can't send feedback." });

  let body: { kind?: unknown; message?: unknown; name?: unknown; appVersion?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json(400, { error: "Bad request" });
  }
  const kind = body.kind === "idea" || body.kind === "bug" ? body.kind : "other";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : null;
  const appVersion = typeof body.appVersion === "string" ? body.appVersion.slice(0, 40) : null;
  if (message.length < 5 || message.length > 4000) return json(400, { error: "Write between 5 and 4,000 characters." });

  const since = new Date(Date.now() - 86400_000).toISOString();
  const { count } = await db.from("feedback").select("id", { count: "exact", head: true }).eq("user_id", u.user.id).gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) return json(429, { error: "That's 20 messages today. Try again tomorrow." });

  const { data: row, error: ie } = await db.from("feedback")
    .insert({ user_id: u.user.id, user_email: u.user.email ?? null, role, kind, message, name, app_version: appVersion })
    .select("id").single();
  if (ie || !row) {
    log.warn("feedback insert failed", { reason: ie?.message ?? "no row" });
    return json(/does not exist/i.test(ie?.message ?? "") ? 404 : 500, { error: "Couldn't save your feedback. Try again." });
  }
  const id = Number((row as { id: number }).id);
  const subject = feedbackSubject(id, kind, message);

  const key = env("RESEND_API_KEY");
  const to = env("FEEDBACK_TO");
  if (!key || !to) return json(200, { id, status: "saved", subject });

  const text = [
    `Feedback #${id} from the Social Intel desktop app`,
    "",
    `Type: ${feedbackKindLabel(kind)}`,
    `From: ${name ?? "(no name given)"} (${role} login${u.user.email ? `, ${u.user.email}` : ""})`,
    `App version: ${appVersion ?? "unknown"}`,
    `Sent: ${new Date().toISOString()}`,
    "",
    "Message:",
    message,
    "",
    `-- Sent automatically. Subject tag ${FEEDBACK_SUBJECT_TAG} marks app feedback.`,
  ].join("\n");
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env("FEEDBACK_FROM") ?? "Social Intel <onboarding@resend.dev>", to: [to], subject, text }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Resend HTTP ${res.status}`);
    await db.from("feedback").update({ emailed_at: new Date().toISOString() }).eq("id", id);
    return json(200, { id, status: "emailed", subject });
  } catch (err) {
    const reason = String(err).slice(0, 200);
    log.warn("feedback email failed", { reason });
    await db.from("feedback").update({ email_error: reason }).eq("id", id);
    return json(200, { id, status: "saved", subject });
  }
});
