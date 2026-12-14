import { useState } from "react";
import type { Row } from "@sid/validation";
import { Card, Empty, PlatformTag } from "../components/ui";
import { BarList, Sparkline } from "../components/charts/Charts";
import { CountUp } from "../components/charts/base";
import { useData } from "../lib/useData";
import { platformColor } from "../lib/colors";
import { NA, fmtNum, num, timeAgo, TYPE_LABEL } from "../lib/format";
import { Status, open } from "./common";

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
  if (!q.data) return <Status loading={q.loading} error={q.error} empty={false} onRetry={q.reload} />;
  const { accounts, history, content } = q.data;
  const link = q.data.link ?? { youtubeHandle: null, youtubeError: null };
  const tiktok = accounts.find((a) => a["platform_id"] === "tiktok");
  const youtube = accounts.find((a) => a["platform_id"] === "youtube");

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
        right={(link.youtubeHandle || tiktok) ? <button className="btn" disabled={busy !== null} onClick={refresh}>{busy === "refresh" ? "Checking…" : "Check now"}</button> : undefined}>
        <div className="link-grid">
          <div className="link-box">
            <div className="link-head"><PlatformTag id="youtube" /> <b>YouTube</b></div>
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
            <p className="faint small" style={{ margin: "6px 0 0" }}>Type your channel handle (it starts with @ and is shown under your channel name on YouTube). No sign-in needed: only public numbers are read.</p>
          </div>
          <div className="link-box">
            <div className="link-head"><PlatformTag id="tiktok" /> <b>TikTok</b></div>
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

      <Card span={5} i={accounts.length + 1} title="Most viewed" sub="Your videos, latest counts">
        {content.length ? (
          <BarList rows={content.slice(0, 10).map((c) => ({
            key: String(c["item_id"]), label: String(c["title"] ?? "(untitled)"), value: num(c["views"]) ?? 0,
            color: platformColor(c["platform_id"]), onClick: () => open(c["url"]),
          }))} format={(v) => fmtNum(v)} />
        ) : <Empty height={160}>{accounts.length ? "Your videos appear after the first sync." : "Link your YouTube or TikTok above to see your videos here."}</Empty>}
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
