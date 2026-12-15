import { useState } from "react";
import type { RetentionPoint, Row } from "@sid/validation";
import { LineChart } from "../components/charts/LineChart";
import { useSvgId, useWidth } from "../components/charts/base";
import { useData } from "../lib/useData";
import { platformColor } from "../lib/colors";
import { NA, fmtNum, num } from "../lib/format";
import { biggestDrop, engagementRate, fmtDuration, fmtWatch, interactions } from "../lib/videoStats";
import { open } from "./common";

type VideoData = { view: "own_video"; history: Row[]; retention: RetentionPoint[] | null; retentionAt: string | null };

/** Why a number is missing, in plain words, so "Not available" never looks like a bug. */
const WHY = {
  tiktok: "TikTok's official API doesn't share this.",
  ytSignIn: "Connect YouTube Analytics (above) to see this.",
  ytLag: "YouTube publishes this about 2 days after posting.",
};

function Stat({ label, value, why, accent }: { label: string; value: string | null; why?: string; accent?: string }) {
  return (
    <div className="viewer-stat" title={value === null ? why : undefined}>
      <div className="faint small">{label}</div>
      <div className="viewer-stat-value" style={accent && value !== null ? { color: accent } : undefined}>{value ?? NA}</div>
      {value === null && why && <div className="faint" style={{ fontSize: 10.5, lineHeight: 1.3 }}>{why}</div>}
    </div>
  );
}

/**
 * The expanded row of a video in the Performance tab: every number the platform gives for that one video, the
 * audience-retention curve (YouTube with Analytics sign-in) and how views grew since the app started checking.
 */
export function VideoDetail({ video, analyticsLinked }: { video: Row; analyticsLinked: boolean }) {
  const itemId = String(video["item_id"]);
  const q = useData<VideoData>({ view: "own_video", itemId });
  const p = String(video["platform_id"]);
  const yt = p === "youtube";
  const color = platformColor(p);
  // YouTube analytics numbers: missing because of no sign-in, or because YouTube hasn't processed them yet.
  const ytWhy = !yt ? WHY.tiktok : !analyticsLinked ? WHY.ytSignIn : WHY.ytLag;
  const inter = interactions(video);
  const eng = engagementRate(video);
  const pct = num(video["avg_view_pct"]);
  const subsG = num(video["subscribers_gained"]);
  const subsL = num(video["subscribers_lost"]);
  const history = q.data?.history ?? [];
  const pts = (k: string) => history.flatMap((h) => {
    const v = num(h[k]);
    const t = Date.parse(String(h["observed_at"]));
    return v === null || Number.isNaN(t) ? [] : [[t, v] as [number, number]];
  });
  const curve = q.data?.retention ?? null;

  return (
    <div className="viewer-panel">
      <div className="viewer-stats">
        <Stat label="Views" value={num(video["views"]) === null ? null : fmtNum(video["views"])} accent={color} />
        <Stat label="Interactions" value={inter === null ? null : fmtNum(inter)} why="Not reported for this video." />
        <Stat label="Engagement rate" value={eng === null ? null : `${(eng * 100).toFixed(1)}%`} why="Needs views and interactions." />
        <Stat label="Avg % viewed (retention)" value={pct === null ? null : `${pct.toFixed(1)}%`} why={ytWhy} />
        <Stat label="Avg view duration" value={fmtDuration(video["avg_view_duration_s"])} why={ytWhy} />
        <Stat label="Likes" value={num(video["likes"]) === null ? null : fmtNum(video["likes"])} why="Hidden or not reported." />
        <Stat label="Comments" value={num(video["comments"]) === null ? null : fmtNum(video["comments"])} why="Comments off or not reported." />
        <Stat label="Shares" value={num(video["shares"]) === null ? null : fmtNum(video["shares"])} why={ytWhy} />
        <Stat label="Watch time" value={fmtWatch(video["watch_minutes"])} why={ytWhy} />
        <Stat label="Subscribers from this video" value={subsG === null ? null : `+${fmtNum(subsG)}${subsL ? ` / −${fmtNum(subsL)}` : ""}`} why={yt ? ytWhy : WHY.tiktok} />
      </div>
      <div className="viewer-grid">
        <div>
          <div className="faint small viewer-label">Audience retention</div>
          {curve ? <RetentionChart curve={curve} color={color} duration={num(video["duration_s"])} />
            : <div className="empty" style={{ minHeight: 170 }}>{q.loading ? "Loading…" : yt ? (analyticsLinked ? "YouTube hasn't published a retention curve for this video yet (it needs some views and about 2 days)." : WHY.ytSignIn) : "TikTok's official API doesn't share retention or watch time."}</div>}
        </div>
        <div>
          <div className="faint small viewer-label">Views since the app started checking</div>
          <LineChart series={[{ label: "Views", color, points: pts("views") }]} height={170} format={(v) => fmtNum(v)}
            empty={q.loading ? "Loading…" : "Growth shows after a few checks (every 6 hours)."} />
        </div>
      </div>
      <p className="faint small" style={{ margin: "10px 0 0" }}>
        Returning viewers: {NA}. {yt ? "YouTube shows new vs. returning viewers only inside YouTube Studio; its official API doesn't share it." : WHY.tiktok}
        {" "}<button className="link" onClick={() => open(video["url"])}>Open video</button>
      </p>
    </div>
  );
}

/** Share of viewers still watching across the video (100% = everyone who started). */
function RetentionChart({ curve, color, duration }: { curve: RetentionPoint[]; color: string; duration: number | null }) {
  const [ref, w] = useWidth<HTMLDivElement>(480);
  const gid = useSvgId("ret");
  const [hover, setHover] = useState<RetentionPoint | null>(null);
  const height = 170;
  const pad = { l: 40, r: 10, t: 10, b: 22 };
  const iw = Math.max(10, w - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const top = Math.max(1, ...curve.map((c) => c.ratio));
  const x = (a: number) => pad.l + a * iw;
  const y = (r: number) => pad.t + ih - (r / top) * ih;
  const line = curve.map((c, k) => `${k ? "L" : "M"}${x(c.at).toFixed(1)},${y(c.ratio).toFixed(1)}`).join(" ");
  const area = `${line} L${x(curve[curve.length - 1]!.at).toFixed(1)},${y(0)} L${x(curve[0]!.at).toFixed(1)},${y(0)} Z`;
  const drop = biggestDrop(curve);
  const atLabel = (a: number) => (duration ? fmtDuration(a * duration) ?? `${Math.round(a * 100)}%` : `${Math.round(a * 100)}%`);
  const end = curve[curve.length - 1]!;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg className="chart" width={w} height={height} role="img" aria-label="Audience retention"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const a = (e.clientX - r.left - pad.l) / iw;
          setHover(a < 0 || a > 1 ? null : curve.reduce((b, c) => (Math.abs(c.at - a) < Math.abs(b.at - a) ? c : b), curve[0]!));
        }}
        onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.3} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={pad.l + iw} y1={y(f * top)} y2={y(f * top)} stroke="var(--border)" />
            <text x={pad.l - 6} y={y(f * top) + 4} textAnchor="end" fontSize="10" fill="var(--text-3)">{Math.round(f * top * 100)}%</text>
          </g>
        ))}
        {[0, 0.5, 1].map((f) => <text key={f} x={x(f)} y={height - 6} textAnchor={f === 0 ? "start" : f === 1 ? "end" : "middle"} fontSize="10" fill="var(--text-3)">{atLabel(f)}</text>)}
        <path d={area} fill={`url(#${gid})`} />
        <path d={line} fill="none" stroke={color} strokeWidth={2} />
        {drop && <circle cx={x(drop.at)} cy={y(curve.find((c) => c.at === drop.at)!.ratio)} r={4} fill="var(--bad, #ef4444)"><title>Biggest drop-off</title></circle>}
        {hover && <line x1={x(hover.at)} x2={x(hover.at)} y1={pad.t} y2={pad.t + ih} stroke="var(--border-strong)" />}
      </svg>
      <div className="faint small" style={{ marginTop: 4 }}>
        {hover
          ? `At ${atLabel(hover.at)}: ${Math.round(hover.ratio * 100)}% still watching${hover.relative !== null ? ` · ${hover.relative >= 0.5 ? "above" : "below"} similar videos` : ""}`
          : `${Math.round(end.ratio * 100)}% watch to the end${drop ? ` · biggest drop-off around ${atLabel(drop.at)}` : ""}`}
      </div>
    </div>
  );
}
