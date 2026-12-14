import { useState } from "react";
import type { Row } from "@sid/validation";
import { Card, Empty, PlatformTag } from "../components/ui";
import { BarList, Sparkline } from "../components/charts/Charts";
import { CountUp } from "../components/charts/base";
import { useData } from "../lib/useData";
import { platformColor } from "../lib/colors";
import { NA, fmtNum, num, timeAgo, TYPE_LABEL } from "../lib/format";
import { Status, open } from "./common";
import { useIsOwner } from "../lib/role";

type OwnData = { view: "own"; accounts: Row[]; history: Row[]; content: Row[] };

/** Your own channels: public YouTube stats by handle and TikTok via read-only sign-in. */
export function PerformanceView() {
  const q = useData<OwnData>({ view: "own" });
  const [connecting, setConnecting] = useState<string | null>(null);
  const owner = useIsOwner();
  if (!q.data) return <Status loading={q.loading} error={q.error} empty={false} onRetry={q.reload} />;
  const { accounts, history, content } = q.data;
  const tiktok = accounts.find((a) => a["platform_id"] === "tiktok");

  const connect = () => {
    setConnecting("Opening TikTok in your browser… approve access there, then come back and press Refresh.");
    window.desktop.connectTikTok().catch(() => setConnecting("Couldn't start the TikTok sign-in. Check your internet connection and try again."));
  };

  return (
    <div className="bento">
      {accounts.map((a, i) => {
        const id = String(a["account_id"]);
        const p = String(a["platform_id"]);
        const series = history.filter((h) => h["account_id"] === id);
        const followers = series.map((h) => num(h["followers"])).filter((v): v is number => v !== null);
        const first = followers[0];
        const last = followers[followers.length - 1];
        const extra = (a["extra"] ?? {}) as Record<string, unknown>;
        return (
          <Card key={id} span={6} i={i} title={<>{p === "youtube" ? "YouTube channel" : "TikTok account"} <PlatformTag id={p} /></>}
            sub={`${String(a["handle"] ?? NA)} · synced ${timeAgo(a["last_sync_at"])}${a["status"] !== "active" ? " · needs reconnecting" : ""}`}>
            <div className="kpi">
              <div className="kpi-value">{num(a["followers"]) === null ? NA : <CountUp value={num(a["followers"])!} format={(n) => Math.round(n).toLocaleString()} />}<span className="unit">{p === "youtube" ? "subscribers" : "followers"}</span></div>
              <div className="kpi-foot">
                <span className="faint small">{p === "youtube" ? `${fmtNum(a["views"])} total views` : `${fmtNum(a["likes"])} total likes`} · {fmtNum(extra["video_count"])} videos</span>
                <span className="faint small">{first !== undefined && last !== undefined && followers.length > 1 ? `${last - first >= 0 ? "+" : ""}${(last - first).toLocaleString()} in 30 days` : "growth shows after a few syncs"}</span>
              </div>
              <Sparkline values={followers} color={platformColor(p)} height={60} />
            </div>
          </Card>
        );
      })}

      {!tiktok && owner && (
        <Card span={6} i={accounts.length} title={<>Connect TikTok <PlatformTag id="tiktok" /></>} sub="Read-only: your profile stats and video views, likes, comments and shares.">
          <p className="muted small">You'll sign in on TikTok's own page in your browser. The app never sees your TikTok password and can't post or change anything.</p>
          <button className="btn primary" onClick={connect}>Connect TikTok</button>
          {connecting && <p className="faint small">{connecting}</p>}
        </Card>
      )}

      <Card span={5} i={accounts.length + 1} title="Most viewed" sub="Your videos, latest counts">
        {content.length ? (
          <BarList rows={content.slice(0, 10).map((c) => ({
            key: String(c["item_id"]), label: String(c["title"] ?? "(untitled)"), value: num(c["views"]) ?? 0,
            color: platformColor(c["platform_id"]), onClick: () => open(c["url"]),
          }))} format={(v) => fmtNum(v)} />
        ) : <Empty height={160}>Your videos appear after the first sync (every 6 hours).</Empty>}
      </Card>

      <Card span={7} i={accounts.length + 2} title="All your videos" sub={`${content.length} tracked`} right={<button className="btn" onClick={q.reload}>Refresh</button>}>
        {content.length ? (
          <table className="table">
            <thead><tr><th>Video</th><th>Type</th><th className="num">Views</th><th className="num">Likes</th><th className="num">Comments</th><th className="num">Shares</th><th>Posted</th></tr></thead>
            <tbody>
              {content.map((c) => (
                <tr key={String(c["item_id"])}>
                  <td><button className="link" onClick={() => open(c["url"])}>{String(c["title"] ?? "(untitled)").slice(0, 60)}</button></td>
                  <td><PlatformTag id={c["platform_id"]} /> <span className="faint small">{TYPE_LABEL[String(c["content_type"])] ?? ""}</span></td>
                  <td className="num">{fmtNum(c["views"])}</td>
                  <td className="num">{fmtNum(c["likes"])}</td>
                  <td className="num">{fmtNum(c["comments"])}</td>
                  <td className="num">{fmtNum(c["shares"])}</td>
                  <td className="faint small">{timeAgo(c["published_at"])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty height={160}>No videos yet.</Empty>}
      </Card>
    </div>
  );
}
