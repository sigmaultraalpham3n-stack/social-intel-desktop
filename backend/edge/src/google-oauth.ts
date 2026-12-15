import { exchangeGoogleCode, fetchMyChannel, googleAuthorizeUrl, type AdapterContext } from "@sid/integrations";
import { caller, downtimePause, env, json, logger, pausedMessage, serve, serviceClient } from "./runtime";
import { check, upsertAccount } from "./own-store";

/**
 * YouTube Analytics sign-in (Google, read-only) for the Performance tab.
 * POST (any approved person) -> { url } to open in the browser; creates a one-time state tied to that person.
 * GET ?code&state            -> Google redirects here after they approve; stores tokens in Vault and links the
 *                               channel to the person who started it (their Performance tab only).
 */
const page = (title: string, body: string, status = 200) =>
  new Response(`<!doctype html><meta name="viewport" content="width=device-width"><title>${title}</title>
<body style="font-family:system-ui;background:#0a0a0b;color:#e6e6e8;padding:40px;max-width:520px;margin:auto">
<h2>${title}</h2><p>${body}</p></body>`, { status, headers: { "content-type": "text/html; charset=utf-8" } });

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

serve(async (req) => {
  const log = logger("edge:google-oauth");
  const db = serviceClient();
  const clientId = env("GOOGLE_CLIENT_ID");
  const clientSecret = env("GOOGLE_CLIENT_SECRET");
  const redirectUri = `${env("SUPABASE_URL")}/functions/v1/google-oauth`;
  if (!clientId || !clientSecret) return json(503, { error: "YouTube Analytics sign-in isn't switched on yet (Google client id/secret not set)." });

  if (req.method === "POST") {
    const me = await caller(req, db);
    if (!me || me.role === "pending") return json(401, { error: "unauthorized" });
    const paused = await downtimePause(db, ["performance", "link.youtube-analytics"], me.role === "owner" || me.role === "co_owner");
    if (paused) return json(503, { error: pausedMessage("Connecting YouTube Analytics", paused.note) });
    const state = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    check(await db.from("oauth_states").insert({ state, platform_id: "youtube", owner_id: me.userId }), "save state");
    return json(200, { url: googleAuthorizeUrl(clientId, redirectUri, state) });
  }

  const u = new URL(req.url);
  const state = u.searchParams.get("state") ?? "";
  const code = u.searchParams.get("code");
  if (u.searchParams.get("error")) return page("YouTube not connected", "You cancelled or Google refused the request. You can close this page and try again from the app.", 400);
  const { data: st } = await db.from("oauth_states").select("state, created_at, owner_id").eq("state", state).eq("platform_id", "youtube").maybeSingle();
  if (!code || !st || Date.now() - Date.parse(st.created_at as string) > 15 * 60_000) {
    return page("Link expired", "This sign-in link is invalid or older than 15 minutes. Start again from the app.", 400);
  }
  await db.from("oauth_states").delete().eq("state", state);
  const owner = String(st.owner_id);
  const { data: ownerRole } = await db.rpc("svc_user_role", { p_user_id: owner });
  const paused = await downtimePause(db, ["performance", "link.youtube-analytics"], ownerRole === "owner" || ownerRole === "co_owner");
  if (paused) return page("Paused for fixes", esc(pausedMessage("Connecting YouTube Analytics", paused.note)), 503);
  try {
    const ctx: AdapterContext = { log, fetch, now: () => new Date(), secret: async () => null };
    const tokens = await exchangeGoogleCode(clientId, clientSecret, code, redirectUri, ctx);
    if (!/yt-analytics\.readonly/.test(tokens.scope)) {
      return page("YouTube not connected", "The analytics permission wasn't ticked on Google's page. Start again from the app and leave every box ticked.", 400);
    }
    const ch = await fetchMyChannel(tokens.accessToken, ctx);
    // One Vault secret per person and channel, so two people linking the same channel never share tokens.
    const secretName = `google_tokens_${owner.replace(/-/g, "")}_${ch.channelId.replace(/[^A-Za-z0-9_-]/g, "")}`;
    check(await db.rpc("svc_vault_put", { p_name: secretName, p_value: JSON.stringify(tokens) }), "save tokens");
    // A different channel linked before is replaced (its numbers go with it), like changing the handle in the app.
    await db.from("connected_accounts").delete().eq("owner_id", owner).eq("platform_id", "youtube").neq("external_id", ch.channelId);
    await upsertAccount(db, {
      owner_id: owner, platform_id: "youtube", external_id: ch.channelId, handle: ch.handle,
      scopes: ["youtube.readonly", "yt-analytics.readonly"], vault_secret_name: secretName,
    });
    check(await db.from("performance_links").upsert({ owner_id: owner, youtube_handle: ch.channelId, updated_at: new Date().toISOString(), youtube_error: null }, { onConflict: "owner_id" }), "save link");
    return page("YouTube connected", `Connected${ch.title ? ` to ${esc(ch.title)}` : ""}. Go back to the app and press "Check now" to load your video analytics. You can close this page.`);
  } catch (err) {
    log.warn("google connect failed", { error: err instanceof Error ? err.message : String(err) });
    const noChannel = err instanceof Error && /no YouTube channel/.test(err.message);
    return page("YouTube not connected", noChannel ? "That Google account doesn't have a YouTube channel. Sign in with the account that owns your channel." : "Something went wrong while connecting. Please try again from the app.", noChannel ? 400 : 500);
  }
});
