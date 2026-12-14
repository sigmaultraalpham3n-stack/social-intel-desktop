import { useState } from "react";
import type { Row } from "@sid/validation";
import { Icon } from "./Icons";
import { PlatformTag } from "./ui";
import { isRising } from "../lib/derive";
import { num, timeAgo } from "../lib/format";
import { previousVisit } from "../lib/visit";
import { open } from "../views/common";

/** What changed since the last time the window was put away, from the trend rows already on Overview. */
export function sinceSummary(rows: Row[], since: number) {
  const fresh = rows.filter((r) => {
    const t = typeof r["first_seen_at"] === "string" ? Date.parse(r["first_seen_at"]) : NaN;
    return Number.isFinite(t) && t > since;
  });
  const rising = fresh.filter(isRising);
  const top = [...fresh].sort((a, b) => (num(b["score"]) ?? 0) - (num(a["score"]) ?? 0))[0] ?? null;
  return { fresh: fresh.length, rising: rising.length, top };
}

export function SinceLastVisit({ rows, unread, go }: { rows: Row[]; unread: number; go(section: string): void }) {
  // Read once when Overview opens. Hidden on the first run and when the app was put away under 10 minutes ago.
  const [since] = useState(() => { const p = previousVisit(); return p !== null && Date.now() - p >= 10 * 60_000 ? p : null; });
  const [hidden, setHidden] = useState(false);
  if (since === null || hidden) return null;
  const s = sinceSummary(rows, since);
  return (
    <div className="since" role="status">
      <span className="card-title" style={{ margin: 0 }}><span className="ico"><Icon name="clock" size={15} /></span>Since you were last here</span>
      <span className="faint small">{timeAgo(new Date(since).toISOString())}</span>
      {s.fresh === 0 && unread === 0 ? <span className="muted small">Nothing new in the top trends yet.</span> : <>
        <span className="since-stat"><b>{s.fresh.toLocaleString()}</b><span className="muted small">new in the top trends</span></span>
        <button className="link since-stat" onClick={() => go("emerging")}><b>{s.rising.toLocaleString()}</b><span className="muted small">of them rising</span></button>
        {unread > 0 && <button className="link since-stat" onClick={() => go("notifications")}><b>{unread}</b><span className="muted small">unread alert{unread === 1 ? "" : "s"}</span></button>}
        {s.top && <button className="link since-top small" title={String(s.top["title"] ?? "")} onClick={() => open(s.top!["url"])}>Top new: <PlatformTag id={s.top["platform_id"]} /> {String(s.top["title"] ?? "")}</button>}
      </>}
      <button className="icon-btn" onClick={() => setHidden(true)} aria-label="Hide" title="Hide until next time"><Icon name="close" size={13} /></button>
    </div>
  );
}
