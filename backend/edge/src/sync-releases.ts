import { planSync, type GhRelease, type RolloutWant } from "./release-sync";
import { caller, env, json, logger, serve, serviceClient } from "./runtime";

/**
 * Keeps the download page in step with the update rollout (migration 000060): a version out for everyone becomes the
 * latest normal release (so copies before rollout controls and the website's download link get it); held, beta-only
 * and paused versions stay pre-releases.
 * Callers: the scheduler every 10 minutes (x-cron-secret) or the owner / a co-owner ("Sync now" in the app).
 * Needs the Edge Function secret GITHUB_RELEASES_TOKEN: a fine-grained GitHub token with "Contents: Read and write" on
 * sigmaultraalpham3n-stack/trendscope only. Without it nothing on GitHub changes, and the app says so.
 */
const REPO = "sigmaultraalpham3n-stack/trendscope";
const NO_TOKEN = "Download page not connected yet (add the GITHUB_RELEASES_TOKEN secret)";

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

serve(async (req) => {
  const log = logger("edge:sync-releases");
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const db = serviceClient();

  const cronSecret = env("CRON_SECRET");
  const given = req.headers.get("x-cron-secret");
  if (!(cronSecret && given && safeEqual(given, cronSecret))) {
    const me = await caller(req, db);
    if (!me || (me.role !== "owner" && me.role !== "co_owner")) return json(403, { error: "Only the owner or a co-owner can do that." });
  }

  const { data, error } = await db.rpc("svc_rollouts");
  if (error) return json(500, { error: "Couldn't read the rollout settings." });
  const rollouts = (Array.isArray(data) ? data : []) as RolloutWant[];
  if (rollouts.length === 0) return json(200, { configured: true, changed: 0 });

  const token = env("GITHUB_RELEASES_TOKEN");
  if (!token) {
    for (const r of rollouts) await db.rpc("svc_rollout_synced", { p_version: r.version, p_public: null, p_error: NO_TOKEN });
    return json(200, { configured: false, changed: 0 });
  }

  const gh = (path: string, init?: RequestInit) => fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    headers: {
      accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "user-agent": "Trendscope-Sync",
      "x-github-api-version": "2022-11-28", ...(init?.body ? { "content-type": "application/json" } : {}),
    },
    signal: AbortSignal.timeout(20_000),
  });

  try {
    const res = await gh("/releases?per_page=100");
    if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "GitHub refused the token (expired, or no access to the trendscope repo)" : `GitHub answered ${res.status}`);
    const releases = (await res.json()) as GhRelease[];
    const plan = planSync(releases, rollouts);

    for (const c of plan.changes) {
      const r = await gh(`/releases/${c.id}`, { method: "PATCH", body: JSON.stringify({ prerelease: c.prerelease, make_latest: "false" }) });
      if (!r.ok) throw new Error(`Couldn't change ${c.version} on the download page (GitHub ${r.status})`);
    }
    if (plan.latest) {
      const cur = await gh("/releases/latest");
      const curId = cur.ok ? Number(((await cur.json()) as { id?: unknown }).id) : null;
      if (curId !== plan.latest.id || plan.changes.length > 0) {
        const r = await gh(`/releases/${plan.latest.id}`, { method: "PATCH", body: JSON.stringify({ make_latest: "true" }) });
        if (!r.ok) throw new Error(`Couldn't make ${plan.latest.version} the latest download (GitHub ${r.status})`);
      }
    }
    for (const r of rollouts) {
      const isPublic = plan.state[r.version] ?? null;
      await db.rpc("svc_rollout_synced", { p_version: r.version, p_public: isPublic, p_error: isPublic === null ? "Not on the download page yet" : null });
    }
    if (plan.changes.length) log.info("download page updated", { changes: plan.changes.map((c) => `${c.version}:${c.prerelease ? "held" : "public"}`).join(","), latest: plan.latest?.version ?? "" });
    return json(200, { configured: true, changed: plan.changes.length, latest: plan.latest?.version ?? null });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Sync failed";
    log.warn("sync failed", { reason: message });
    for (const r of rollouts) await db.rpc("svc_rollout_synced", { p_version: r.version, p_public: null, p_error: message });
    return json(502, { error: message });
  }
});
