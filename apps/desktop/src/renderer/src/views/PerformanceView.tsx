import { Fragment, useState } from "react";
import type { Row } from "@sid/validation";
import { Card, Empty, PlatformTag } from "../components/ui";
import { BarList, Sparkline } from "../components/charts/Charts";
import { CountUp } from "../components/charts/base";
import { useData } from "../lib/useData";
import { platformColor } from "../lib/colors";
import { NA, fmtNum, num, timeAgo, TYPE_LABEL } from "../lib/format";
import { Status, open } from "./common";
import { VideoDetail } from "./VideoDetail";
import { Paused } from "../lib/downtime";
import { engagementRate, fmtWatch, interactions, totals } from "../lib/videoStats";

type OwnData = { view: "own"; accounts: Row[]; history: Row[]; content: Row[]; link: { youtubeHandle: string | null; youtubeError: string | null } };

/**
 * Your own channels: public YouTube stats by handle and TikTok via read-only sign-in. Every login links its own
 * accounts; nobody else sees them.
 */
export function PerformanceView() {
  const q = useData<OwnData>({ view: "own" });
  const [connecting, setConnecting] = useState<string | null>(null);
  const [handle, setHandle] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  if (!q.data) return <Status loading={q.loading} error={q.error} empty={false} onRetry={q.reload} />;
  const { accounts, history, content } = q.data;
  const link = q.data.link ?? { youtubeHandle: null, youtubeError: null };
  const tiktok = accounts.find((a) => a["platform_id"] === "tiktok");
  const youtube = accounts.find((a) => a["platform_id"] === "youtube");

  const analyticsLinked = youtube?.["analytics_linked"] === true;
  const analyticsOk = analyticsLinked && youtube?.["status"] === "active";
  const yt28 = (((youtube?.["extra"] ?? {}) as Record<string, unknown>)["analytics_28d"] ?? null) as Record<string, unknown> | null;
  const sum = totals(content);
  const connectYouTube = () => {
    setConnecting("Opening Google in your browser… pick the account that owns your channel, leave every box ticked, then come back and press Check now.");
    window.desktop.connectYouTube().catch((e: Error) => setConnecting(e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "")));
  };
  const connect = () => {
    setConnecting("Opening TikTok in your browser… approve access there, then come back and press Refresh.");
    window.desktop.connectTikTok().catch(() => setConnecting("Couldn't start the TikTok sign-in. TikTok linking may not be switched on for this app yet; try again later."));
  };
  const run = (what: string, job: () => Promise<unknown>, done: string) => {
    setBusy(what); setNote(null);
    job().then(() => { setNote({ text: done }); q.reload(); })
      .catch((e: Error) => setNote({ text: e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), bad: true }))
      .finally(() => setBusy(null));
  };
  const linkYoutube = () => run("link", () => window.desktop.own.linkYoutube(handle.trim()), "Linked. Your channel's numbers appear below in a moment (press Refresh if they don't).");
  const unlinkYoutube = () => run("unlink", () => window.desktop.own.linkYoutube(null), "YouTube channel unlinked.");
  const refresh = () => run("refresh", () => window.desktop.own.refresh(), "Checked your accounts.");
  const disconnect = (id: string) => run("disconnect", () => window.desktop.own.disconnect(id), "TikTok account removed from the app.");

  return (
    <div className="bento">
      <Card span={12} i={0} title="Your accounts" sub="Link your own channels to see your numbers here. Only you can see them."
        right={(link.youtubeHandle || tiktok) ? <Paused feature="link.refresh" label="Check now" inline><button className="btn" disabled={busy !== null} onClick={refresh}>{busy === "refresh" ? "Checking…" : "Check now"}</button></Paused> : undefined}>
        <div className="link-grid">
          <div className="link-box">
            <div className="link-head"><PlatformTag id="youtube" /> <b>YouTube</b></div>
            <Paused feature="link.youtube-channel" compact>
            {link.youtubeHandle ? (
              <>
                <p className="small" style={{ margin: "6px 0" }}>Linked: <b>{link.youtubeHandle}</b>{youtube ? ` · synced ${timeAgo(youtube["last_sync_at"])}` : " · first check running"}</p>
                {link.youtubeError && <p className="small error" style={{ margin: "6px 0" }}>{link.youtubeError}</p>}
                <button className="btn" disabled={busy !== null} onClick={unlinkYoutube}>{busy === "unlink" ? "Unlinking…" : "Unlink"}</button>
              </>
            ) : (
              <form className="track-form" onSubmit={(e) => { e.preventDefault(); if (handle.trim()) linkYoutube(); }}>
                <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@yourchannel" maxLength={120} aria-label="Your YouTube handle" />
                <button className="btn primary" type="submit" disabled={busy !== null || !handle.trim()}>{busy === "link" ? "Linking…" : "Link"}</button>
              </form>
            )}
            </Paused>
            <p className="faint small" style={{ margin: "6px 0 0" }}>Type your channel handle (it starts with @ and is shown under your channel name on YouTube). No sign-in needed: only public numbers are read.</p>
            <div style={{ borderTop: "1px dashed var(--border)", marginTop: 10, paddingTop: 10 }}>
              <Paused feature="link.youtube-analytics" compact>
              {analyticsOk ? (
                <p className="small" style={{ margin: 0 }}>YouTube Analytics: <b>connected</b> · watch time, retention and per-video stats are on.</p>
              ) : (
                <>
                  <p className="small" style={{ margin: "0 0 6px" }}>{analyticsLinked ? "YouTube Analytics needs reconnecting (Google sign-in expired)." : "Want watch time and retention? Connect YouTube Analytics."}</p>
                  <button className="btn primary" onClick={connectYouTube}>{analyticsLinked ? "Reconnect YouTube Analytics" : "Connect YouTube Analytics"}</button>
                </>
              )}
              </Paused>
              <p className="faint small" style={{ margin: "6px 0 0" }}>Read-only Google sign-in on Google's own page. The app never sees your password and can't upload or change anything.</p>
            </div>
          </div>
          <div className="link-box">
            <div className="link-head"><PlatformTag id="tiktok" /> <b>TikTok</b></div>
            <Paused feature="link.tiktok" compact>
            {tiktok ? (
              <>
                <p className="small" style={{ margin: "6px 0" }}>Connected: <b>@{String(tiktok["handle"] ?? "your account")}</b>{tiktok["status"] !== "active" ? " · needs reconnecting" : ""}</p>
                <span style={{ display: "flex", gap: 8 }}>
                  {tiktok["status"] !== "active" && <button className="btn primary" onClick={connect}>Reconnect</button>}
                  <button className="btn" disabled={busy !== null} onClick={() => disconnect(String(tiktok["account_id"]))}>Remove</button>
                </span>
              </>
            ) : (
              <button className="btn primary" onClick={connect}>Connect TikTok</button>
            )}
            </Paused>
            <p className="faint small" style={{ margin: "6px 0 0" }}>You sign in on TikTok's own page in your browser. The app never sees your TikTok password and can't post or change anything.</p>
            {connecting && <p className="faint small">{connecting}</p>}
          </div>
        </div>
        {note && <p className={`small ${note.bad ? "error" : "muted"}`} style={{ margin: "10px 0 0" }}>{note.text}</p>}
      </Card>

      {accounts.map((a, i) => {
        const id = String(a["account_id"]);
        const p = String(a["platform_id"]);
        const series = history.filter((h) => h["account_id"] === id);
        const followers = series.map((h) => num(h["followers"])).filter((v): v is number => v !== null);
        const first = followers[0];
        const last = followers[followers.length - 1];
        const extra = (a["extra"] ?? {}) as Record<string, unknown>;
        return (
          <Card key={id} span={6} i={i + 1} title={<>{p === "youtube" ? "YouTube channel" : "TikTok account"} <PlatformTag id={p} /></>}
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

      <Card span={12} i={accounts.length + 1} title="Audience" sub="Across your tracked videos. Click any video below for its own numbers.">
        <div className="viewer-stats" style={{ margin: 0 }}>
          <div className="viewer-stat" title="Neither YouTube's nor TikTok's official API shares returning viewers.">
            <div className="faint small">Returning viewers</div>
            <div className="viewer-stat-value">{NA}</div>
            <div className="faint" style={{ fontSize: 10.5, lineHeight: 1.3 }}>YouTube shows this only in YouTube Studio; TikTok's API doesn't share it. The app won't guess.</div>
          </div>
          <div className="viewer-stat">
            <div className="faint small">Interactions</div>
            <div className="viewer-stat-value">{sum.interactions === null ? NA : fmtNum(sum.interactions)}</div>
            <div className="faint" style={{ fontSize: 10.5 }}>likes + comments + shares{sum.engagement !== null ? ` · ${(sum.engagement * 100).toFixed(1)}% of views` : ""}</div>
          </div>
          <div className="viewer-stat">
            <div className="faint small">Retention (avg % viewed)</div>
            <div className="viewer-stat-value">{sum.avgViewPct === null ? NA : `${sum.avgViewPct.toFixed(1)}%`}</div>
            <div className="faint" style={{ fontSize: 10.5, lineHeight: 1.3 }}>{sum.avgViewPct !== null ? "YouTube videos, weighted by views" : analyticsOk ? "YouTube publishes this about 2 days after posting." : "YouTube only: connect YouTube Analytics above. TikTok doesn't share it."}</div>
          </div>
          <div className="viewer-stat">
            <div className="faint small">Watch time (28 days)</div>
            <div className="viewer-stat-value">{fmtWatch(yt28?.["watchMinutes"]) ?? NA}</div>
            <div className="faint" style={{ fontSize: 10.5, lineHeight: 1.3 }}>{yt28 ? `YouTube · ${num(yt28["subscribersGained"]) !== null ? `+${fmtNum(yt28["subscribersGained"])} subscribers` : ""}` : "YouTube only, with YouTube Analytics connected."}</div>
          </div>
          <div className="viewer-stat">
            <div className="faint small">Views (tracked videos)</div>
            <div className="viewer-stat-value">{sum.views === null ? NA : fmtNum(sum.views)}</div>
            <div className="faint" style={{ fontSize: 10.5 }}>{sum.videos} videos</div>
          </div>
        </div>
      </Card>

      <Card span={12} i={accounts.length + 2} title="Most viewed" sub="Your videos, latest counts">
        {content.length ? (
          <BarList rows={content.slice(0, 10).map((c) => ({
            key: String(c["item_id"]), label: String(c["title"] ?? "(untitled)"), value: num(c["views"]) ?? 0,
            color: platformColor(c["platform_id"]), onClick: () => open(c["url"]),
          }))} format={(v) => fmtNum(v)} />
        ) : <Empty height={160}>{accounts.length ? "Your videos appear after the first sync." : "Link your YouTube or TikTok above to see your videos here."}</Empty>}
      </Card>

      <Card span={12} i={accounts.length + 3} title="All your videos" sub={`${content.length} tracked · click a video to expand its stats`} right={<button className="btn" onClick={q.reload}>Refresh</button>}>
        {content.length ? (
          <table className="table">
            <thead><tr><th>Video</th><th>Type</th><th className="num">Views</th><th className="num">Interactions</th><th className="num">Engagement</th><th className="num">Avg % viewed</th><th>Posted</th></tr></thead>
            <tbody>
              {content.map((c) => {
                const id = String(c["item_id"]);
                const inter = interactions(c);
                const eng = engagementRate(c);
                const pct = num(c["avg_view_pct"]);
                return (
                  <Fragment key={id}>
                    <tr className="clickable" onClick={() => setExpanded((e) => (e === id ? null : id))} title="Click to see this video's stats" aria-expanded={expanded === id}>
                      <td><span className={`viewer-caret${expanded === id ? " up" : ""}`} aria-hidden>▾</span> {String(c["title"] ?? "(untitled)").slice(0, 60)}</td>
                      <td><PlatformTag id={c["platform_id"]} /> <span className="faint small">{TYPE_LABEL[String(c["content_type"])] ?? ""}</span></td>
                      <td className="num">{fmtNum(c["views"])}</td>
                      <td className="num">{inter === null ? NA : fmtNum(inter)}</td>
                      <td className="num">{eng === null ? NA : `${(eng * 100).toFixed(1)}%`}</td>
                      <td className="num">{pct === null ? NA : `${pct.toFixed(0)}%`}</td>
                      <td className="faint small">{timeAgo(c["published_at"])}</td>
                    </tr>
                    {expanded === id && <tr className="expand"><td colSpan={7}><Paused feature="performance.videos" compact><VideoDetail video={c} analyticsLinked={analyticsOk} /></Paused></td></tr>}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        ) : <Empty height={160}>No videos yet.</Empty>}
      </Card>
    </div>
  );
}
