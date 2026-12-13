import { useEffect, useState } from "react";
import type { AlertKind, LocalSettings, Row } from "@sid/validation";
import { useData } from "../lib/useData";
import { fmtNum, num, TYPE_LABEL, timeAgo } from "../lib/format";
import { platformColor } from "../lib/colors";
import { Card, Empty, PlatformTag } from "../components/ui";
import { Icon } from "../components/Icons";
import { ScoreRing } from "../components/charts/Charts";
import { ItemHistory, TopicHistory } from "../components/History";
import { Star, useSaved } from "../lib/saved";
import { Chips, StageBadge, Status, open } from "./common";

/* ------------------------------------------------------------------ shared */
export function Switch({ on, onChange, label, disabled = false }: { on: boolean; onChange(v: boolean): void; label: string; disabled?: boolean }) {
  return (
    <button className={`switch${on ? " on" : ""}`} role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}

type SavedType = "item" | "topic" | "creator";
const TYPE_NAME: Record<SavedType, string> = { item: "Items", topic: "Topics", creator: "Creators" };

/* ------------------------------------------------------------------ Saved */
export function SavedView({ go }: { go(section: string): void }) {
  const q = useData<{ view: "saved"; rows: Row[] }>({ view: "saved" });
  const [type, setType] = useState<SavedType | "">("");
  const [expanded, setExpanded] = useState<number | null>(null);
  const { has } = useSaved();
  const all = q.data?.rows ?? [];
  const rows = type ? all.filter((r) => r["entity_type"] === type) : all;
  const rising = all.filter((r) => r["stage"] === "emerging" || r["stage"] === "early").length;
  const scored = all.map((r) => num(r["score"])).filter((v): v is number => v !== null);
  const avgScore = scored.length ? scored.reduce((a, b) => a + b, 0) / scored.length : null;

  if (!q.loading && !q.error && all.length === 0) {
    return (
      <Card i={0} title="Nothing saved yet" icon="saved" style={{ maxWidth: 640 }}>
        <p className="muted small" style={{ marginTop: 0 }}>Click the ☆ star on any item, topic or creator to keep it here. Saved things show their latest score, and you'll get an alert when one of them jumps.</p>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn primary" onClick={() => go("trending-now")}>Browse Trending Now</button>
          <button className="btn" onClick={() => go("topics")}>Browse Topics</button>
        </div>
      </Card>
    );
  }

  return (
    <div>
      <div className="kpis" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))", marginBottom: 14 }}>
        <div className="card kpi" style={{ ["--i" as string]: 0 }}><div className="faint small">Saved</div><div className="kpi-value">{all.length}{avgScore !== null ? <span className="faint small" style={{ marginLeft: 10 }}>avg score {avgScore.toFixed(0)}</span> : null}</div></div>
        {(["item", "topic", "creator"] as SavedType[]).map((t, i) => (
          <div key={t} className="card kpi" style={{ ["--i" as string]: i + 1 }}>
            <div className="faint small">{t === "creator" ? "Creators" : t === "item" ? `${TYPE_NAME[t]} · ${rising} rising` : TYPE_NAME[t]}</div>
            <div className="kpi-value">{all.filter((r) => r["entity_type"] === t).length}</div>
          </div>
        ))}
      </div>
      <div className="filters">
        <Chips<SavedType> value={type} onChange={setType} options={[["", "All"], ["item", "Items"], ["topic", "Topics"], ["creator", "Creators"]]} />
      </div>
      <Status loading={q.loading} error={q.error} empty={false} onRetry={q.reload} />
      <div className="list">
        {rows.map((r, i) => {
          const id = Number(r["id"]);
          const et = String(r["entity_type"]) as SavedType;
          const label = r["label"] === null || r["label"] === undefined ? null : String(r["label"]);
          const color = platformColor(r["platform_id"]);
          const canTrend = (et === "item" || et === "topic") && label !== null;
          const stillSaved = has(et, String(r["entity_id"]));
          return (
            <div key={id} className={`saved-row${stillSaved ? "" : " unsaved"}`} style={{ ["--i" as string]: Math.min(i, 20) }}>
              <Star type={et} id={r["entity_id"]} />
              <div style={{ minWidth: 0 }}>
                {label === null
                  ? <div className="muted">No longer available <span className="faint small">(YouTube data is kept for 30 days)</span></div>
                  : <button className="title link" onClick={() => open(r["url"])} title={label}>{label}</button>}
                <div className="meta">
                  <span className="badge">{et === "item" ? (TYPE_LABEL[String(r["content_type"])] ?? "Item") : et === "topic" ? "Topic" : "Creator"}</span>
                  {r["platform_id"] ? <PlatformTag id={r["platform_id"]} /> : null}
                  {r["creator_name"] ? <span className="muted small">{String(r["creator_name"])}</span> : null}
                  <span className="faint small">saved {timeAgo(r["created_at"])}</span>
                  {!stillSaved && <span className="faint small">· removed, gone next time you open Saved</span>}
                </div>
              </div>
              <div className="saved-side">
                {et !== "creator" && <StageBadge stage={r["stage"]} />}
                {canTrend && <button className="link tiny" style={{ color: "var(--accent)" }} onClick={() => setExpanded((e) => (e === id ? null : id))}>{expanded === id ? "Hide trend" : "Trend"}</button>}
                {et !== "creator" ? <ScoreRing score={num(r["score"])} size={42} color={color} /> : null}
              </div>
              {expanded === id && (
                <div className="item-wide">
                  {et === "item"
                    ? <ItemHistory itemId={String(r["entity_id"])} color={color} live={r["content_type"] === "livestream"} />
                    : <TopicHistory topicId={String(r["entity_id"])} color={color} />}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {rows.length > 0 && <p className="faint tiny">Scores are from the latest hourly trend run. {fmtNum(rows.length)} shown.</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ Notifications */
const KIND: Record<AlertKind, { label: string; help: string; icon: string; color: string }> = {
  new_emerging: { label: "New emerging", help: "A strong item enters the emerging or early stage (up to 5 per hour).", icon: "emerging", color: "var(--accent)" },
  rapid_growth: { label: "Rapid growth", help: "Growth at least 3× faster than similar items, with enough snapshots to trust it.", icon: "bolt", color: "#f59e0b" },
  saved_topic: { label: "Saved things rising", help: "Something you saved jumps 10+ score points in an hour.", icon: "saved", color: "var(--good)" },
};
const IMPORTANCE = ["", "Low", "Medium", "High"];

export function NotificationsView({ onUnread }: { onUnread(n: number): void }) {
  const q = useData<{ view: "alerts"; rows: Row[]; unread: number }>({ view: "alerts", limit: 200 });
  const [filter, setFilter] = useState<"unread" | AlertKind | "">("");
  const [readIds, setReadIds] = useState<Set<number>>(new Set());
  const [expanded, setExpanded] = useState<number | null>(null);
  const all = q.data?.rows ?? [];
  const isUnread = (r: Row) => r["read_at"] === null && !readIds.has(Number(r["id"]));
  const unread = all.filter(isUnread).length;
  const rows = all.filter((r) => (filter === "unread" ? isUnread(r) : filter ? r["rule_kind"] === filter : true));

  useEffect(() => { if (q.data) onUnread(unread); }, [q.data, unread, onUnread]);

  const markRead = (ids?: number[]) => {
    const target = ids ?? all.filter(isUnread).map((r) => Number(r["id"]));
    if (!target.length) return;
    setReadIds((s) => new Set([...s, ...target]));
    void window.desktop.alerts.markRead(ids).catch(() => undefined);
  };

  return (
    <div className="bento">
      <div className="span-8">
        <div className="filters" style={{ justifyContent: "space-between" }}>
          <Chips<"unread" | AlertKind> value={filter} onChange={setFilter}
            options={[["", "All"], ["unread", `Unread (${unread})`], ["new_emerging", "Emerging"], ["rapid_growth", "Rapid growth"], ["saved_topic", "Saved"]]} />
          <button className="btn" onClick={() => markRead()} disabled={unread === 0}><Icon name="notifications" size={14} />Mark all read</button>
        </div>
        <Status loading={q.loading} error={q.error} empty={false} onRetry={q.reload} />
        {!q.loading && rows.length === 0 && (
          <Empty height={160}>{all.length === 0
            ? "No alerts yet. They're created after each hourly trend run when something breaks out, grows unusually fast, or something you saved jumps."
            : "Nothing matches this filter."}</Empty>
        )}
        <div className="list">
          {rows.map((r, i) => {
            const id = Number(r["id"]);
            const k = KIND[r["rule_kind"] as AlertKind] ?? { label: String(r["rule_kind"]), icon: "notifications", color: "var(--text-3)", help: "" };
            const un = isUnread(r);
            const et = String(r["entity_type"]);
            return (
              <div key={id} className={`alert-row${un ? " unread" : ""}`} style={{ ["--i" as string]: Math.min(i, 20), ["--k" as string]: k.color }}
                onClick={() => { if (un) markRead([id]); setExpanded((e) => (e === id ? null : id)); }}>
                <span className="alert-ico"><Icon name={k.icon} size={16} /></span>
                <div style={{ minWidth: 0 }}>
                  <div className="alert-title">{String(r["title"])}</div>
                  <div className="muted small">{String(r["body"])}</div>
                  <div className="faint tiny" style={{ marginTop: 3 }}>{k.label} · {IMPORTANCE[Number(r["importance"])] ?? ""} importance · {timeAgo(r["created_at"])}</div>
                </div>
                <div className="saved-side">
                  {(et === "item" || et === "topic") && <Star type={et} id={r["entity_id"]} />}
                  {un && <span className="unread-dot" title="Unread" />}
                </div>
                {expanded === id && (et === "item" || et === "topic") && (
                  <div className="item-wide" onClick={(e) => e.stopPropagation()}>
                    {et === "item" ? <ItemHistory itemId={String(r["entity_id"])} color={k.color} live={false} /> : <TopicHistory topicId={String(r["entity_id"])} color={k.color} />}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="span-4" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <AlertSettings />
      </div>
    </div>
  );
}

function AlertSettings() {
  const [rules, setRules] = useState<Record<AlertKind, boolean> | null>(null);
  const [local, setLocal] = useState<LocalSettings | null>(null);
  useEffect(() => {
    void window.desktop.alerts.rules().then(setRules).catch(() => undefined);
    void window.desktop.settings.get().then(setLocal).catch(() => undefined);
    return window.desktop.on("settings-changed", () => { void window.desktop.settings.get().then(setLocal); });
  }, []);
  const setLocalPatch = (p: Partial<LocalSettings>) => void window.desktop.settings.set(p).then(setLocal);
  return (
    <>
      <Card i={1} title="What to alert on" icon="notifications" sub="Alerts are created in the cloud after each hourly trend run.">
        {(Object.keys(KIND) as AlertKind[]).map((k) => (
          <div key={k} className="setting">
            <div><div>{KIND[k].label}</div><div className="faint small">{KIND[k].help}</div></div>
            <Switch label={KIND[k].label} on={rules?.[k] ?? true} disabled={!rules}
              onChange={(v) => { setRules((r) => (r ? { ...r, [k]: v } : r)); void window.desktop.alerts.setRule(k, v).then(setRules); }} />
          </div>
        ))}
      </Card>
      <Card i={2} title="Desktop pop-ups" icon="bolt" sub="Windows notifications while the app runs, including from the tray.">
        <div className="setting">
          <div><div>Show pop-ups</div><div className="faint small">Checked every 5 minutes.</div></div>
          <Switch label="Show pop-ups" on={local?.desktopAlerts ?? true} disabled={!local} onChange={(v) => setLocalPatch({ desktopAlerts: v })} />
        </div>
        <div className="setting" style={{ borderBottom: 0 }}>
          <div><div>Which alerts</div><div className="faint small">Everything still appears in this list.</div></div>
          <div className="seg">
            {[[1, "All"], [2, "Medium+"], [3, "High"]].map(([v, l]) => (
              <button key={v} className={local?.minImportance === v ? "on" : ""} onClick={() => setLocalPatch({ minImportance: Number(v) })}>{l}</button>
            ))}
          </div>
        </div>
      </Card>
    </>
  );
}
