import { useState } from "react";
import type { Row } from "@sid/validation";
import { Card, Empty, PlatformTag } from "../components/ui";
import { Sparkline } from "../components/charts/Charts";
import { CountUp } from "../components/charts/base";
import { useData } from "../lib/useData";
import { platformColor } from "../lib/colors";
import { NA, fmtNum, num, timeAgo, TYPE_LABEL } from "../lib/format";
import { Status, open } from "./common";
import { HighlightChips } from "./HighlightsView";
import { useIsAdmin } from "../lib/role";
import { Paused } from "../lib/downtime";

type TrackedData = { view: "tracked"; accounts: Row[]; items: Row[]; highlights: Row[]; history: Row[] };
type Platform = "youtube" | "twitch" | "kick";

const PLACEHOLDER: Record<Platform, string> = {
  youtube: "@channelname, a youtube.com link, or a UC… channel id",
  twitch: "twitch login or a twitch.tv link",
  kick: "kick channel name or a kick.com link",
};
const PLATFORM_NAME: Record<Platform, string> = { youtube: "YouTube channel", twitch: "Twitch channel", kick: "Kick channel" };
const NO_FOLLOWERS: Record<string, string> = { twitch: "Followers need a Twitch sign-in", kick: "Kick doesn't share follower counts" };

function StatusBadge({ a }: { a: Row }) {
  if (a["live_now"] === true) return <span className="badge live">LIVE</span>;
  switch (a["status"]) {
    case "pending": return <span className="badge">Looking up…</span>;
    case "not_found": return <span className="badge warn" title={String(a["error"] ?? "")}>Not found</span>;
    case "error": return <span className="badge warn" title={String(a["error"] ?? "")}>Check failed</span>;
    default: return null;
  }
}

/** Accounts you chose to follow closely: their latest uploads, VODs, clips and live status, with highlights. */
export function TrackedView() {
  const q = useData<TrackedData>({ view: "tracked" });
  // Owner and co-owners can track 25, members 10 (the database enforces it).
  const cap = useIsAdmin() ? 25 : 10;
  const [platform, setPlatform] = useState<Platform>("youtube");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);

  const add = async () => {
    if (!input.trim()) return;
    setBusy("add");
    setMessage({ text: "Looking it up…" });
    try {
      const r = await window.desktop.tracked.add(platform, input.trim());
      if (r.status === "active") setMessage({ text: `Now tracking ${r.displayName ?? input.trim()}.` });
      else if (r.status === "not_found") setMessage({ text: `Couldn't find that ${PLATFORM_NAME[platform]}. Check the spelling, then remove it and try again.`, bad: true });
      else setMessage({ text: r.error ?? "Saved. It will be looked up shortly.", bad: r.status === "error" });
      setInput("");
      q.reload();
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "Couldn't add the account.", bad: true });
    } finally {
      setBusy(null);
    }
  };
  const remove = async (id: string, name: string) => {
    setBusy(id);
    try {
      await window.desktop.tracked.remove(id);
      setMessage({ text: `Stopped tracking ${name}. Videos already collected stay in your data until they age out.` });
      q.reload();
    } catch {
      setMessage({ text: "Couldn't remove it. Try again.", bad: true });
    } finally {
      setBusy(null);
    }
  };
  const refresh = async (id?: string) => {
    setBusy(id ?? "all");
    try {
      await window.desktop.tracked.refresh(id);
      q.reload();
    } catch (err) {
      setMessage({ text: err instanceof Error && /backend update/.test(err.message) ? "Needs the latest backend update (run the deploy step)." : "Refresh didn't finish. It runs again automatically every 3 hours.", bad: true });
    } finally {
      setBusy(null);
    }
  };

  const accounts = q.data?.accounts ?? [];
  const live = accounts.filter((a) => a["live_now"] === true).length;
  const hlByItem = new Map<string, Row[]>();
  for (const h of q.data?.highlights ?? []) {
    const k = String(h["item_id"]);
    hlByItem.set(k, [...(hlByItem.get(k) ?? []), h]);
  }

  return (
    <div className="bento">
      {(
        <Paused feature="link.tracked-add" compact span={12}>
        <Card span={12} i={0} title="Track an account" sub={`Any public YouTube, Twitch or Kick channel, in any language or country. Checked every 3 hours; up to ${cap} accounts. Only you see your list.`}>
          <form className="track-form" onSubmit={(e) => { e.preventDefault(); void add(); }}>
            <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)} aria-label="Platform">
              <option value="youtube">YouTube</option>
              <option value="twitch">Twitch</option>
              <option value="kick">Kick</option>
            </select>
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={PLACEHOLDER[platform]} maxLength={200} aria-label="Account" />
            <button className="btn primary" type="submit" disabled={busy !== null || !input.trim()}>{busy === "add" ? "Adding…" : "Track"}</button>
            {accounts.length > 0 && <button className="btn" type="button" disabled={busy !== null} onClick={() => void refresh()}>{busy === "all" ? "Checking…" : "Check all now"}</button>}
          </form>
          {message && <p className={`small ${message.bad ? "error" : "muted"}`} style={{ margin: "10px 0 0" }}>{message.text}</p>}
          <p className="faint small" style={{ margin: "8px 0 0" }}>Kick shows live status and viewers only: its official API has no past streams or clips yet, so Kick has no highlights. Other platforms (TikTok, Instagram, Facebook, X…) can't be tracked: they don't offer free official access to other people's accounts.</p>
        </Card>
        </Paused>
      )}

      {!q.data ? <div className="span-12"><Status loading={q.loading} error={q.error} empty={false} onRetry={q.reload} /></div> : accounts.length === 0 ? (
        <Card span={12} i={1}><Empty height={160}>You're not tracking any accounts yet. Add one above: only you see your list.</Empty></Card>
      ) : (
        <>
          <Card span={4} i={1} title="Accounts tracked"><div className="kpi"><div className="kpi-value"><CountUp value={accounts.length} format={(n) => Math.round(n).toString()} /><span className="unit">of {cap}</span></div></div></Card>
          <Card span={4} i={2} title="Live right now"><div className="kpi"><div className="kpi-value"><CountUp value={live} format={(n) => Math.round(n).toString()} /></div></div></Card>
          <Card span={4} i={3} title="Highlights found"><div className="kpi"><div className="kpi-value"><CountUp value={(q.data.highlights ?? []).length} format={(n) => Math.round(n).toLocaleString()} /></div></div></Card>

          {accounts.map((a, i) => {
            const id = String(a["id"]);
            const p = String(a["platform_id"]);
            const name = String(a["display_name"] ?? a["handle"] ?? a["input"]);
            const followers = (q.data!.history ?? []).filter((h) => h["creator_id"] === a["creator_id"]).map((h) => num(h["followers"])).filter((v): v is number => v !== null);
            const first = followers[0];
            const last = followers[followers.length - 1];
            const items = q.data!.items.filter((it) => it["tracked_id"] === id);
            return (
              <Card key={id} span={12} i={4 + Math.min(i, 8)}
                title={<><PlatformTag id={p} /> {a["profile_url"] ? <button className="link" onClick={() => open(a["profile_url"])}>{name}</button> : name} <StatusBadge a={a} /></>}
                sub={`${String(a["handle"] ?? a["input"])} · checked ${a["last_checked_at"] ? timeAgo(a["last_checked_at"]) : "not yet"}${a["status"] === "error" || a["status"] === "not_found" ? ` · ${String(a["error"] ?? "")}` : ""}`}
                right={(
                  <Paused feature="tracked.refresh" label="Check and remove" inline><div style={{ display: "flex", gap: 8 }}>
                    <button className="btn" disabled={busy !== null} onClick={() => void refresh(id)}>{busy === id ? "Checking…" : "Check now"}</button>
                    <button className="btn" disabled={busy !== null} onClick={() => void remove(id, name)}>Remove</button>
                  </div></Paused>
                )}>
                {a["creator_id"] ? <div className="bento" style={{ gridTemplateColumns: "repeat(12, minmax(0, 1fr))" }}>
                  <div className="span-3">
                    <div className="kpi">
                      <div className="kpi-value">{num(a["followers"]) === null ? <span className="faint" style={{ fontSize: 16 }}>{NO_FOLLOWERS[p] ?? NA}</span> : <><CountUp value={num(a["followers"])!} format={(n) => fmtNum(n)} /><span className="unit">subscribers</span></>}</div>
                      <div className="kpi-foot"><span className="faint small">
                        {p === "youtube" ? `${fmtNum(a["total_views"])} views · ${fmtNum(a["video_count"])} videos` : p === "kick" ? `${fmtNum(a["items"])} live streams seen` : `${fmtNum(a["items"])} items collected`}
                        {first !== undefined && last !== undefined && followers.length > 1 ? ` · ${last - first >= 0 ? "+" : ""}${fmtNum(last - first)} in 30 days` : ""}
                      </span></div>
                      {followers.length > 1 && <Sparkline values={followers} color={platformColor(p)} height={50} />}
                    </div>
                  </div>
                  <div className="span-9">
                    {items.length ? (
                      <table className="table">
                        <thead><tr><th>Latest</th><th>Type</th><th className="num">{p === "youtube" ? "Views" : "Views / viewers"}</th><th>Posted</th><th>Highlights</th></tr></thead>
                        <tbody>
                          {items.filter((it) => it["content_type"] !== "clip").slice(0, 6).concat(items.filter((it) => it["content_type"] === "clip").slice(0, 3)).map((it) => {
                            const hs = hlByItem.get(String(it["item_id"])) ?? [];
                            return (
                              <tr key={String(it["item_id"])}>
                                <td><button className="link" onClick={() => open(it["url"])}>{String(it["title"] ?? "(untitled)").slice(0, 70)}</button></td>
                                <td className="faint small">{TYPE_LABEL[String(it["content_type"])] ?? ""}</td>
                                <td className="num">{it["content_type"] === "livestream" ? `${fmtNum(it["live_viewers"])} watching` : fmtNum(it["views"])}</td>
                                <td className="faint small">{timeAgo(it["published_at"])}</td>
                                <td>{hs.length ? <div className="hl-inline"><HighlightChips rows={hs} max={3} /></div> : <span className="faint small">{it["content_type"] === "clip" || it["content_type"] === "short" ? "" : p === "kick" ? "Not available on Kick" : "None yet"}</span>}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    ) : <Empty height={120}>{p === "kick" ? (a["live_now"] === true ? "Live now." : "Not live right now. Streams show up here while they're live (checked every 3 hours).") : "No recent videos, VODs or clips."}</Empty>}
                  </div>
                </div> : (
                  <p className="faint small" style={{ margin: 0 }}>
                    {a["status"] === "pending" ? "Videos show up after the first check (within 3 hours, or press Check now)." : "Nothing collected. Check the name, then remove this entry and add it again."}
                  </p>
                )}
              </Card>
            );
          })}
        </>
      )}
    </div>
  );
}
