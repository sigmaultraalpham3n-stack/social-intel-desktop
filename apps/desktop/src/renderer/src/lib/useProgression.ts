import { useEffect, useMemo, useState } from "react";
import type { CloudLifetime, UsageInfo } from "@sid/validation";
import { dayFacts, mergeDays, mergePages, progression, streaks, ymd, type Achievement, type LevelInfo } from "./lifetime";
import { tabSeconds } from "./tabtime";

/**
 * Everything counted for the signed-in login: this PC's usage (re-read every few seconds so the level moves live)
 * merged with the cloud totals, plus the level and achievements worked out from them.
 * Used by the Lifetime page, the Settings teaser and the level chip in the header.
 */
export interface Progression {
  local: UsageInfo | null;
  /** undefined while loading, null when the cloud numbers aren't available. */
  cloud: CloudLifetime | null | undefined;
  days: ReturnType<typeof mergeDays>;
  pages: Record<string, number>;
  activeMinutes: number;
  openMinutes: number;
  launches: number;
  daysUsed: number;
  streak: { longest: number; current: number };
  since: string | null;
  level: LevelInfo;
  achievements: Achievement[];
}

let cloudCache: CloudLifetime | null | undefined;

/** Your own linked channels' follower counts, for the follower achievements. Read once, late, so start-up stays fast. */
interface Followers { yt: number | null; tt: number | null }
let followersCache: Followers | null = null;
let followersLoad: Promise<Followers> | null = null;
function loadFollowers(): Promise<Followers> {
  followersLoad ??= window.desktop.query({ view: "own" }).then((r) => {
    const rows = r.view === "own" ? r.accounts : [];
    const pick = (p: string) => {
      const v = rows.filter((a) => a["platform_id"] === p).map((a) => Number(a["followers"])).filter((x) => Number.isFinite(x));
      return v.length ? Math.max(...v) : null;
    };
    followersCache = { yt: pick("youtube"), tt: pick("tiktok") };
    return followersCache;
  }).catch(() => ({ yt: null, tt: null }));
  return followersLoad;
}

export function useProgression({ pollMs = 5000, syncFirst = false }: { pollMs?: number; syncFirst?: boolean } = {}): Progression {
  const [local, setLocal] = useState<UsageInfo | null>(null);
  const [cloud, setCloud] = useState<CloudLifetime | null | undefined>(cloudCache);
  const [pagesLocal, setPagesLocal] = useState(tabSeconds);
  const [followers, setFollowers] = useState<Followers | null>(followersCache);

  useEffect(() => {
    if (followersCache) return;
    let alive = true;
    // On Lifetime straight away; elsewhere (the header's level chip) after the first screen has settled.
    const t = setTimeout(() => void loadFollowers().then((f) => { if (alive) setFollowers(f); }), syncFirst ? 0 : 15_000);
    return () => { alive = false; clearTimeout(t); };
  }, [syncFirst]);

  useEffect(() => {
    let alive = true;
    const load = () => void window.desktop.usage().then((u) => { if (alive) { setLocal(u); setPagesLocal(tabSeconds()); } }).catch(() => undefined);
    load();
    const t = setInterval(load, pollMs);
    return () => { alive = false; clearInterval(t); };
  }, [pollMs]);

  useEffect(() => {
    let alive = true;
    const fetchCloud = () => window.desktop.lifetime().then((c) => { cloudCache = c; if (alive) setCloud(c); }).catch(() => { if (alive) setCloud(null); });
    // Push the latest local counters first so the cloud numbers include this session.
    if (syncFirst) void window.desktop.usageSync(tabSeconds()).catch(() => undefined).finally(() => void fetchCloud());
    else void fetchCloud();
    return () => { alive = false; };
  }, [syncFirst]);

  return useMemo(() => {
    const days = mergeDays(cloud?.days ?? [], local?.days ?? []);
    const pages = mergePages(cloud?.pages ?? {}, pagesLocal);
    const sum = (k: "activeMinutes" | "openMinutes" | "launches") => days.reduce((a, d) => a + d[k], 0);
    // Local lifetime totals outlive the 60 days kept on this PC; the cloud keeps every day. Take whichever saw more.
    // Focused seconds that haven't made a whole minute yet count too, so level 2 really comes after 90 seconds.
    const activeMinutes = Math.max(sum("activeMinutes"), local?.lifetime.activeMinutes ?? 0) + (local?.pendingActiveSeconds ?? 0) / 60;
    const openMinutes = Math.max(sum("openMinutes"), local?.lifetime.openMinutes ?? 0);
    const launches = Math.max(sum("launches"), local?.lifetime.launches ?? 0);
    const daysUsed = days.filter((d) => d.activeMinutes > 0).length;
    const today = ymd(new Date());
    const streak = streaks(days, today);
    const since = [local?.lifetime.since, days[0]?.date].filter((x): x is string => Boolean(x)).sort()[0] ?? null;
    const p = progression({
      activeMinutes, daysUsed, longestStreak: streak.longest, launches,
      saved: cloud?.saved ?? null, pagesVisited: Object.values(pages).filter((x) => x >= 10).length, feedback: cloud?.feedback ?? null,
      alerts: cloud?.alerts ?? null, tracked: cloud?.trackedAccounts ?? null, linked: cloud?.linkedAccounts ?? null, watchlist: cloud?.watchlist ?? null,
      ytFollowers: followers?.yt ?? null, ttFollowers: followers?.tt ?? null,
      pages, ...dayFacts(days, today),
    });
    return { local, cloud, days, pages, activeMinutes, openMinutes, launches, daysUsed, streak, since, level: p.level, achievements: p.achievements };
  }, [cloud, local, pagesLocal, followers]);
}
