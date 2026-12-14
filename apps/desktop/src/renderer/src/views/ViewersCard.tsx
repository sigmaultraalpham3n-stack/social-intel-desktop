import { useEffect, useState } from "react";
import type { ViewerDetails, ViewerSummary } from "@sid/validation";
import { Card, PlatformTag } from "../components/ui";
import { Icon } from "../components/Icons";
import { BarList, Sparkline } from "../components/charts/Charts";
import { SECTIONS } from "../sections";
import { seriesColor } from "../lib/colors";
import { timeAgo } from "../lib/format";
import { fmtDuration, mergeDays, streaks, ymd } from "../lib/lifetime";
import { open } from "./common";

const MAX_VIEWERS = 10;
const AVATAR = ["#8b7bff", "#22d3ee", "#34d399", "#fbbf24", "#f472b6", "#60a5fa", "#fb923c", "#a3e635", "#e879f9", "#2dd4bf"];
const initials = (v: ViewerSummary) => (v.name ?? v.email).replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const KIND: Record<string, string> = { item: "Video / stream", topic: "Topic", creator: "Creator" };

/** Electron wraps IPC errors; show only the readable part. */
export function clean(e: Error): string {
  const m = e.message.replace(/^Error invoking remote method '[^']+': /, "").replace(/^Error: /, "").replace(/^Request failed: [a-z:-]+/, "").trim();
  return m || "Something went wrong. Try again.";
}

/** A strong random password (no look-alike characters) the owner can read out or text to the person. */
function suggestPassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

/** Owner only: up to 10 view-only logins. Click a login to see how that person uses the app. */
export function ViewersCard() {
  const [list, setList] = useState<ViewerSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [now] = useState(() => Date.now());
  const load = () => void window.desktop.viewer.list().then(setList).catch((e: Error) => { setList([]); setError(clean(e)); });
  useEffect(load, []);
  const full = (list?.length ?? 0) >= MAX_VIEWERS;
  return (
    <Card span={12} i={5} title="Shared logins" icon="creators"
      sub={`View-only logins you create for other people (up to ${MAX_VIEWERS}). They see all trends and data and can change only their own saved items, alerts and appearance. Click a login to see how they use the app.`}
      right={list && !adding && !full ? <button className="btn primary" onClick={() => setAdding(true)}><Icon name="creators" size={14} />Add a login</button> : undefined}>
      {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
      {list === null && <div className="faint small">Loading…</div>}
      {adding && <AddViewer onCancel={() => setAdding(false)} onDone={(l) => { setList(l); setAdding(false); setError(null); }} />}
      {list && list.length === 0 && !adding && (
        <div className="viewer-empty">
          <div className="faint small">No shared logins yet. Press <b>Add a login</b>, choose their email and a password, then tell them both. They download the same app and sign in with them.</div>
        </div>
      )}
      <div className="viewer-list">
        {list?.map((v, i) => (
          <ViewerRow key={v.userId} v={v} now={now} color={AVATAR[i % AVATAR.length]!} open={openId === v.userId}
            onToggle={() => setOpenId(openId === v.userId ? null : v.userId)}
            onChanged={(l) => { setList(l); setOpenId(null); }} />
        ))}
      </div>
      {full && <div className="faint small" style={{ marginTop: 8 }}>You have {MAX_VIEWERS} logins, the most allowed. Remove one to add another.</div>}
    </Card>
  );
}

function AddViewer({ onCancel, onDone }: { onCancel(): void; onDone(list: ViewerSummary[]): void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && password.length >= 10 && password.length <= 72 && name.trim().length <= 40;
  const create = () => {
    setBusy(true); setError(null);
    void window.desktop.viewer.create(email.trim(), password, name.trim() || undefined).then(onDone)
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  return (
    <div className="viewer-add">
      {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
      <div className="setting">
        <div><div>Name <span className="faint">(optional)</span></div><div className="faint small">Only you see it, to tell logins apart.</div></div>
        <input style={{ width: 240 }} aria-label="Viewer name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sam" />
      </div>
      <div className="setting">
        <div><div>Their email</div><div className="faint small">They sign in with this. It doesn't have to be a real inbox; no email is sent.</div></div>
        <input style={{ width: 240 }} type="email" aria-label="Viewer email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
      </div>
      <div className="setting">
        <div><div>A password for them</div><div className="faint small">10 or more characters. Tell it to them in person or by text.</div></div>
        <span style={{ display: "flex", gap: 6 }}>
          <input style={{ width: 180 }} type={show ? "text" : "password"} aria-label="Viewer password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          <button className="btn" onClick={() => setShow((s) => !s)} title={show ? "Hide" : "Show"}><Icon name="eye" size={14} /></button>
          <button className="btn" onClick={() => { setPassword(suggestPassword()); setShow(true); }}>Suggest</button>
        </span>
      </div>
      <div className="setting" style={{ borderBottom: 0 }}>
        <div className="faint small">You can remove a login or change its password at any time.</div>
        <span style={{ display: "flex", gap: 6 }}>
          <button className="btn" disabled={busy} onClick={onCancel}>Cancel</button>
          <button className="btn primary" disabled={!valid || busy} onClick={create}>{busy ? "Creating…" : "Create login"}</button>
        </span>
      </div>
    </div>
  );
}

function ViewerRow({ v, now, color, open: isOpen, onToggle, onChanged }: { v: ViewerSummary; now: number; color: string; open: boolean; onToggle(): void; onChanged(list: ViewerSummary[]): void }) {
  const status = v.lastUsedAt
    ? `Last used ${timeAgo(v.lastUsedAt)}`
    : v.lastSignInAt ? `Signed in ${timeAgo(v.lastSignInAt)}` : "Hasn't signed in yet";
  const recent = v.lastUsedAt && now - new Date(v.lastUsedAt).getTime() < 10 * 60_000;
  return (
    <div className={`viewer${isOpen ? " open" : ""}`}>
      <button className="viewer-head" onClick={onToggle} aria-expanded={isOpen}>
        <span className="viewer-avatar" style={{ ["--c" as string]: color }}>{initials(v)}{recent && <i className="viewer-online" title="Using the app now" />}</span>
        <span className="viewer-id">
          <span className="viewer-name">{v.name ?? v.email.replace(/@.*/, "")}</span>
          <span className="faint small">{v.email}</span>
        </span>
        <span className="viewer-chips">
          <span className="chip-stat"><b>{fmtDuration(v.activeMinutes7d)}</b><span>this week</span></span>
          <span className="chip-stat"><b>{fmtDuration(v.activeMinutes)}</b><span>all time</span></span>
          <span className="chip-stat"><b>{v.saved.toLocaleString()}</b><span>saved</span></span>
          <span className="chip-stat wide"><b>{status}</b><span>added {new Date(v.addedAt).toLocaleDateString()}</span></span>
        </span>
        <span className={`viewer-caret${isOpen ? " up" : ""}`} aria-hidden>▾</span>
      </button>
      {isOpen && <ViewerPanel v={v} color={color} onChanged={onChanged} />}
    </div>
  );
}

function ViewerPanel({ v, color, onChanged }: { v: ViewerSummary; color: string; onChanged(list: ViewerSummary[]): void }) {
  const [d, setD] = useState<ViewerDetails | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pw, setPw] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void window.desktop.viewer.details(v.userId).then(setD).catch((e: Error) => { setD(null); setError(clean(e)); }); }, [v.userId]);

  const days = Array.from({ length: 30 }, (_, i) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - (29 - i));
    return d?.days.find((x) => x.date === ymd(dt))?.activeMinutes ?? 0;
  });
  const merged = mergeDays(d?.days ?? []);
  const st = streaks(merged, ymd(new Date()));
  const pages = (d?.pages ?? []).filter((p) => p.seconds >= 30).slice(0, 6).map((p, i) => ({
    key: p.page, label: SECTIONS.find((s) => s.id === p.page)?.label ?? p.page, value: Math.round(p.seconds / 60), color: seriesColor(i),
  }));
  const remove = () => {
    setBusy(true);
    void window.desktop.viewer.remove(v.userId).then(onChanged).catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  const savePw = () => {
    if (!pw) return;
    setBusy(true); setError(null);
    void window.desktop.viewer.setPassword(v.userId, pw).then(() => { setNote("Password changed. Tell them the new one."); setPw(null); })
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };

  return (
    <div className="viewer-panel">
      {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
      {d === undefined && <div className="faint small">Loading their activity…</div>}
      {d !== undefined && (
        <>
          <div className="viewer-stats">
            <Stat label="Time in app" value={fmtDuration(v.activeMinutes)} sub="window in use, all time" />
            <Stat label="Last used" value={v.lastUsedAt ? timeAgo(v.lastUsedAt) : "Not available"} sub={v.lastSignInAt ? `last sign-in ${timeAgo(v.lastSignInAt)}` : "never signed in"} />
            <Stat label="Days used" value={v.daysUsed.toLocaleString()} sub={st.longest ? `best streak ${st.longest} day${st.longest === 1 ? "" : "s"}` : "no streak yet"} />
            <Stat label="App opens" value={v.launches.toLocaleString()} sub={d?.firstUsed ? `since ${new Date(d.firstUsed).toLocaleDateString()}` : "Not available"} />
            <Stat label="Alerts" value={d ? d.alertsTotal.toLocaleString() : "Not available"} sub={d ? `${d.alertsUnread.toLocaleString()} unread` : ""} />
          </div>
          <div className="viewer-grid">
            <div>
              <div className="faint tiny viewer-label">Minutes in use, last 30 days</div>
              {days.some((x) => x > 0) ? <Sparkline values={days} color={color} height={70} bars /> : <div className="faint small">No usage synced yet. It appears once they open app 0.1.8 or newer.</div>}
              <div className="faint tiny viewer-label" style={{ marginTop: 14 }}>Pages they use most (minutes)</div>
              {pages.length ? <BarList rows={pages} format={(x) => `${x} min`} /> : <div className="faint small">Not available yet.</div>}
            </div>
            <div>
              <div className="faint tiny viewer-label">What they saved ({d?.saved.length ?? 0}{(d?.saved.length ?? 0) >= 100 ? "+" : ""})</div>
              {d && d.saved.length ? (
                <ul className="viewer-saved">
                  {d.saved.slice(0, 12).map((s, i) => (
                    <li key={`${s.createdAt}-${i}`}>
                      <span className="viewer-star">★</span>
                      <span className="viewer-saved-label">
                        {s.url ? <a href="#" onClick={(e) => { e.preventDefault(); open(s.url); }}>{s.label ?? "(no title)"}</a> : (s.label ?? "(no longer in the data)")}
                        <span className="faint tiny">{KIND[s.entityType] ?? s.entityType} · {timeAgo(s.createdAt)}</span>
                      </span>
                      {s.platform && <PlatformTag id={s.platform} />}
                    </li>
                  ))}
                </ul>
              ) : <div className="faint small">Nothing saved yet.</div>}
            </div>
          </div>
        </>
      )}
      <div className="viewer-actions">
        {note && <span className="small" style={{ color: "var(--good)" }}>{note}</span>}
        {pw !== null ? (
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input style={{ width: 180 }} aria-label="New password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password (10+)" />
            <button className="btn" onClick={() => setPw(suggestPassword())}>Suggest</button>
            <button className="btn primary" disabled={busy || pw.length < 10 || pw.length > 72} onClick={savePw}>Save</button>
            <button className="btn" onClick={() => setPw(null)}>Cancel</button>
          </span>
        ) : <button className="btn" onClick={() => { setPw(""); setNote(null); }}>Change password</button>}
        {confirm
          ? <span style={{ display: "flex", gap: 6 }}><button className="btn danger" disabled={busy} onClick={remove}>Yes, remove {v.name ?? "this login"}</button><button className="btn" onClick={() => setConfirm(false)}>Cancel</button></span>
          : <button className="btn" onClick={() => setConfirm(true)}>Remove access</button>}
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="viewer-stat">
      <div className="faint tiny">{label}</div>
      <div className="viewer-stat-value">{value}</div>
      <div className="faint tiny">{sub}</div>
    </div>
  );
}
