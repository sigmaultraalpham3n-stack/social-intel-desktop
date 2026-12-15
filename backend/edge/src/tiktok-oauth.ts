import { exchangeTikTokCode, fetchTikTokProfile, tiktokAuthorizeUrl, type AdapterContext } from "@sid/integrations";
import { caller, downtimePause, env, json, logger, pausedMessage, serve, serviceClient } from "./runtime";
import { check, upsertAccount } from "./own-store";

/**
 * POST (any approved person) -> { url } to open in the browser; creates a one-time state tied to that person.
 * GET ?code&state            -> TikTok redirects here after they approve; stores tokens in Vault and links the
 *                               TikTok account to the person who started it (their Performance tab only).
 */
const page = (title: string, body: string, status = 200) =>
  new Response(`<!doctype html><meta name="viewport" content="width=device-width"><title>${title}</title>
<body style="font-family:system-ui;background:#0a0a0b;color:#e6e6e8;padding:40px;max-width:520px;margin:auto">
<h2>${title}</h2><p>${body}</p></body>`, { status, headers: { "content-type": "text/html; charset=utf-8" } });

serve(async (req) => {
  const log = logger("edge:tiktok-oauth");
  const db = serviceClient();
  const clientKey = env("TIKTOK_CLIENT_KEY");
  const clientSecret = env("TIKTOK_CLIENT_SECRET");
  const redirectUri = `${env("SUPABASE_URL")}/functions/v1/tiktok-oauth`;
  if (!clientKey || !clientSecret) return json(500, { error: "TikTok client key/secret are not set" });

  if (req.method === "POST") {
    const me = await caller(req, db);
    if (!me || me.role === "pending") return json(401, { error: "unauthorized" });
    const paused = await downtimePause(db, ["link.tiktok"], me.role === "owner" || me.role === "co_owner");
    if (paused) return json(503, { error: pausedMessage("Linking TikTok", paused.note) });
    const state = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    check(await db.from("oauth_states").insert({ state, platform_id: "tiktok", owner_id: me.userId }), "save state");
    return json(200, { url: tiktokAuthorizeUrl(clientKey, redirectUri, state) });
  }

  const u = new URL(req.url);
  const state = u.searchParams.get("state") ?? "";
  const code = u.searchParams.get("code");
  if (u.searchParams.get("error")) return page("TikTok not connected", "You cancelled or TikTok refused the request. You can close this page and try again from the app.", 400);
  const { data: st } = await db.from("oauth_states").select("state, created_at, owner_id").eq("state", state).eq("platform_id", "tiktok").maybeSingle();
  if (!code || !st || Date.now() - Date.parse(st.created_at as string) > 15 * 60_000) {
    return page("Link expired", "This sign-in link is invalid or older than 15 minutes. Start again from the app.", 400);
  }
  await db.from("oauth_states").delete().eq("state", state);
  try {
    const ctx: AdapterContext = { log, fetch, now: () => new Date(), secret: async () => null };
    const tokens = await exchangeTikTokCode(clientKey, clientSecret, code, redirectUri, ctx);
    // One Vault secret per person and TikTok account, so two people linking the same account never share tokens.
    const secretName = `tiktok_tokens_${String(st.owner_id).replace(/-/g, "")}_${tokens.openId.replace(/[^A-Za-z0-9_-]/g, "")}`;
    check(await db.rpc("svc_vault_put", { p_name: secretName, p_value: JSON.stringify(tokens) }), "save tokens");
    const profile = await fetchTikTokProfile(tokens.accessToken, ctx);
    await upsertAccount(db, {
      owner_id: String(st.owner_id), platform_id: "tiktok", external_id: tokens.openId, handle: profile.username, scopes: tokens.scope.split(",").filter(Boolean), vault_secret_name: secretName,
    });
    return page("TikTok connected", `Connected${profile.username ? ` as @${profile.username}` : ""}. Your stats will appear in the Performance tab after the next sync. You can close this page.`);
  } catch (err) {
    log.warn("tiktok connect failed", { error: err instanceof Error ? err.message : String(err) });
    return page("TikTok not connected", "Something went wrong while connecting. Please try again from the app.", 500);
  }
});
