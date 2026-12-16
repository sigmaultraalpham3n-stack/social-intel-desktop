import { useEffect, useState } from "react";
import type { AccessRequest, PersonRecord, PersonRole, ViewerDetails, ViewerSummary } from "@sid/validation";
import { useRole } from "../lib/role";
import { Card, PlatformTag, Switch } from "../components/ui";
import { PersonMarks } from "./RecordsView";
import { HandleAdminForm, InventoryEditor, RenameForm } from "./AdminProfileTools";
import { Icon } from "../components/Icons";
import { BarList, Sparkline } from "../components/charts/Charts";
import { SECTIONS } from "../sections";
import { seriesColor } from "../lib/colors";
import { timeAgo } from "../lib/format";
import { fmtDuration, mergeDays, streaks, ymd } from "../lib/lifetime";
import { open } from "./common";
import { clean } from "../lib/errors";

const MAX_VIEWERS = 100;
const AVATAR = ["#8b7bff", "#22d3ee", "#34d399", "#fbbf24", "#f472b6", "#60a5fa", "#fb923c", "#a3e635", "#e879f9", "#2dd4bf"];
const initials = (v: ViewerSummary) => (v.name ?? v.email).replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const KIND: Record<string, string> = { item: "Video / stream", topic: "Topic", creator: "Creator" };

// clean() lives in lib/errors so the first screen can use it without loading this admin page; re-exported for existing imports.
export { clean };

/** A strong random password (no look-alike characters) the owner can read out or text to the person. */
function suggestPassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

/**
 * Owner and co-owners: everyone who can use the app (up to 100), plus people waiting for approval.
 * Only the owner can make or remove co-owners; co-owners manage members. The Edge Function enforces it again.
 */
export function ViewersCard() {
  const role = useRole();
  const isOwner = role === "owner";
  const [list, setList] = useState<ViewerSummary[] | null>(null);
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState("");
  const [now] = useState(() => Date.now());
  // VIP, beta, strikes and the paid "+" from Records (empty before the backend update).
  const [status, setStatus] = useState<Record<string, PersonRecord>>({});
  const loadStatus = () => void window.desktop.admin.records()
    .then((r) => setStatus(Object.fromEntries(r.people.map((p) => [p.userId, p])))).catch(() => undefined);
  const load = () => {
    void window.desktop.viewer.list().then(setList).catch((e: Error) => { setList([]); setError(clean(e)); });
    void window.desktop.access.list().then(setRequests).catch(() => undefined);
    loadStatus();
  };
  useEffect(load, []);
  const full = (list?.length ?? 0) >= MAX_VIEWERS;
  const f = filter.trim().toLowerCase();
  const shown = (list ?? []).filter((v) => !f || v.email.toLowerCase().includes(f) || (v.name ?? "").toLowerCase().includes(f));
  const coOwners = (list ?? []).filter((v) => v.role === "co_owner").length;
  const ownerRec = Object.values(status).find((p) => p.role === "owner");
  return (
    <Card span={12} i={5} title="People" icon="creators"
      sub={`Who can use the app: ${list?.length ?? 0} of ${MAX_VIEWERS}${coOwners ? ` (${coOwners} co-owner${coOwners === 1 ? "" : "s"})` : ""}. Everyone starts with a clean slate: their own saved items, tracked accounts and Performance. Click a person to see how they use the app.`}
      right={list && !adding && !full ? <button className="btn primary" onClick={() => setAdding(true)}><Icon name="creators" size={14} />Add a person</button> : undefined}>
      {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
      {requests.length > 0 && (
        <RequestList requests={requests} isOwner={isOwner} full={full}
          onChanged={(r) => { setRequests(r); void window.desktop.viewer.list().then(setList).catch(() => undefined); }} />
      )}
      {list === null && <div className="faint small">Loading…</div>}
      {adding && <AddViewer isOwner={isOwner} onCancel={() => setAdding(false)} onDone={(l) => { setList(l); setAdding(false); setError(null); loadStatus(); }} />}
      {list && list.length === 0 && !adding && (
        <div className="viewer-empty">
          <div className="faint small">Nobody else yet. People can press <b>Request access</b> on the app's sign-in screen and you approve them here, or press <b>Add a person</b>, choose their email and a password, and tell them both.</div>
        </div>
      )}
      {(list?.length ?? 0) > 8 && (
        <input className="people-filter" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a person by name or email" aria-label="Find a person" />
      )}
      <div className="viewer-list">
        {ownerRec && (!f || ownerRec.email.toLowerCase().includes(f) || (ownerRec.username ?? "").toLowerCase().includes(f)) && <OwnerRow p={ownerRec} isOwner={isOwner} />}
        {shown.map((v, i) => (
          <ViewerRow key={v.userId} v={v} st={status[v.userId]} now={now} color={AVATAR[i % AVATAR.length]!} open={openId === v.userId} isOwner={isOwner}
            onToggle={() => setOpenId(openId === v.userId ? null : v.userId)}
            onChanged={(l) => { setList(l); setOpenId(null); loadStatus(); }} onStatus={loadStatus} />
        ))}
      </div>
      {full && <div className="faint small" style={{ marginTop: 8 }}>You have {MAX_VIEWERS} people, the most allowed for now. Remove someone to add another.</div>}
    </Card>
  );
}

function RequestList({ requests, isOwner, full, onChanged }: { requests: AccessRequest[]; isOwner: boolean; full: boolean; onChanged(r: AccessRequest[]): void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const decide = (r: AccessRequest, approve: boolean, role?: PersonRole) => {
    setBusy(r.userId); setError(null);
    void window.desktop.access.decide(r.userId, approve, role).then(onChanged).catch((e: Error) => setError(clean(e))).finally(() => setBusy(null));
  };
  return (
    <div className="requests">
      <div className="requests-title"><span className="pulse" /> {requests.length} {requests.length === 1 ? "person is" : "people are"} waiting for access</div>
      {error && <div className="small" style={{ color: "var(--warn)", margin: "6px 0" }}>{error}</div>}
      {requests.map((r) => (
        <div key={r.userId} className="request">
          <div className="request-id">
            <b>{r.name ?? r.email.replace(/@.*/, "")}</b> <span className="faint small">{r.email} · asked {timeAgo(r.createdAt)}</span>
            {r.note && <div className="small muted">"{r.note}"</div>}
          </div>
          <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button className="btn primary" disabled={busy !== null || full} onClick={() => decide(r, true)}>{busy === r.userId ? "Working…" : "Approve"}</button>
            {isOwner && <button className="btn" disabled={busy !== null || full} onClick={() => decide(r, true, "co_owner")}>Approve as co-owner</button>}
            <button className="btn" disabled={busy !== null} onClick={() => decide(r, false)}>Deny</button>
          </span>
        </div>
      ))}
      {full && <div className="faint small">You're at 100 people. Remove someone before approving.</div>}
    </div>
  );
}

function AddViewer({ isOwner, onCancel, onDone }: { isOwner: boolean; onCancel(): void; onDone(list: ViewerSummary[]): void }) {
  const [role, setRole] = useState<PersonRole>("member");
  const [beta, setBeta] = useState(false);
  const [vip, setVip] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && password.length >= 10 && password.length <= 72 && name.trim().length <= 40;
  const create = () => {
    setBusy(true); setError(null);
    void window.desktop.viewer.create(email.trim(), password, name.trim() || undefined, role, { beta, vip }).then(onDone)
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  return (
    <div className="viewer-add">
      {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
      <div className="setting">
        <div><div>Name <span className="faint">(optional)</span></div><div className="faint small">Only you and co-owners see it, to tell people apart.</div></div>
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
      {isOwner && (
        <div className="setting">
          <div><div>Access</div><div className="faint small">A co-owner has your powers (settings, schedules, budget, people) except making or removing co-owners. Their saved items and tracked accounts are still their own.</div></div>
          <div className="seg" role="radiogroup" aria-label="Access level">
            <button className={role === "member" ? "on" : ""} onClick={() => setRole("member")} role="radio" aria-checked={role === "member"}>Member</button>
            <button className={role === "co_owner" ? "on" : ""} onClick={() => setRole("co_owner")} role="radio" aria-checked={role === "co_owner"}>Co-owner</button>
          </div>
        </div>
      )}
      <div className="setting">
        <div><div>Extras</div><div className="faint small">Beta tester gets the Beta badge and banner. VIP gets everything VIP unlocks, without paying. Both are saved in Records.</div></div>
        <span className="person-flags">
          <span className="toggle-inline">Beta tester <Switch on={beta} label="Beta tester" onChange={setBeta} /></span>
          <span className="toggle-inline">VIP <Switch on={vip} label="VIP" onChange={setVip} /></span>
        </span>
      </div>
      <div className="setting" style={{ borderBottom: 0 }}>
        <div className="faint small">You can remove a person or change their password at any time.</div>
        <span style={{ display: "flex", gap: 6 }}>
          <button className="btn" disabled={busy} onClick={onCancel}>Cancel</button>
          <button className="btn primary" disabled={!valid || busy} onClick={create}>{busy ? "Creating…" : "Create login"}</button>
        </span>
      </div>
    </div>
  );
}

/** The owner at the top of People: shown to everyone who manages people, but nobody except the owner can change it. */
function OwnerRow({ p, isOwner }: { p: PersonRecord; isOwner: boolean }) {
  const name = p.username ?? p.name ?? p.email.replace(/@.*/, "");
  return (
    <div className="viewer owner-row">
      <div className="viewer-head" style={{ cursor: "default" }}>
        <span className="viewer-avatar" style={{ ["--c" as string]: "#fbbf24" }}>{name.slice(0, 2).toUpperCase()}</span>
        <span className="viewer-id">
          <span className="viewer-name">{name}<span className="badge" style={{ marginLeft: 8 }}>Owner</span><span className="badge lock-badge" title="Only the owner can change the owner's account.">🔒 Locked</span></span>
          <span className="faint small" title={p.email}>{p.handle ? `@${p.handle}` : p.email}</span>
        </span>
        <span className="faint small owner-row-note">
          {isOwner ? "This is you. Nobody else can change your account. Edit your profile in Lifetime." : "Only the owner can change this account."}
        </span>
      </div>
    </div>
  );
}

function ViewerRow({ v, st, now, color, open: isOpen, isOwner, onToggle, onChanged, onStatus }: { v: ViewerSummary; st: PersonRecord | undefined; now: number; color: string; open: boolean; isOwner: boolean; onToggle(): void; onChanged(list: ViewerSummary[]): void; onStatus(): void }) {
  const status = v.lastUsedAt
    ? `Last used ${timeAgo(v.lastUsedAt)}`
    : v.lastSignInAt ? `Signed in ${timeAgo(v.lastSignInAt)}` : "Hasn't signed in yet";
  const recent = v.lastUsedAt && now - new Date(v.lastUsedAt).getTime() < 10 * 60_000;
  return (
    <div className={`viewer${isOpen ? " open" : ""}`}>
      <button className="viewer-head" onClick={onToggle} aria-expanded={isOpen}>
        <span className="viewer-avatar" style={{ ["--c" as string]: color }}>{initials(v)}{recent && <i className="viewer-online" title="Using the app now" />}</span>
        <span className="viewer-id">
          <span className="viewer-name">{st?.username ?? v.name ?? v.email.replace(/@.*/, "")}{st && <PersonMarks vipPending={st.vipPending} isVip={st.isVip} isBeta={st.isBeta} strikes={st.strikes} />}{v.role === "co_owner" && <span className="badge" style={{ marginLeft: 8 }}>Co-owner</span>}</span>
          <span className="faint small" title={v.email}>{st?.handle ? `@${st.handle}` : v.email}</span>
        </span>
        <span className="viewer-chips">
          <span className="chip-stat"><b>{fmtDuration(v.activeMinutes7d)}</b><span>this week</span></span>
          <span className="chip-stat"><b>{fmtDuration(v.activeMinutes)}</b><span>all time</span></span>
          <span className="chip-stat"><b>{v.saved.toLocaleString()}</b><span>saved</span></span>
          <span className="chip-stat wide"><b>{status}</b><span>added {new Date(v.addedAt).toLocaleDateString()}</span></span>
        </span>
        <span className={`viewer-caret${isOpen ? " up" : ""}`} aria-hidden>▾</span>
      </button>
      {isOpen && <ViewerPanel v={v} st={st} color={color} isOwner={isOwner} onChanged={onChanged} onStatus={onStatus} />}
    </div>
  );
}

function ViewerPanel({ v, st, color, isOwner, onChanged, onStatus }: { v: ViewerSummary; st: PersonRecord | undefined; color: string; isOwner: boolean; onChanged(list: ViewerSummary[]): void; onStatus(): void }) {
  // Co-owners manage members only; the owner manages everyone.
  const canManage = isOwner || v.role === "member";
  const [d, setD] = useState<ViewerDetails | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pw, setPw] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showInv, setShowInv] = useState(false);
  useEffect(() => { void window.desktop.viewer.details(v.userId).then(setD).catch((e: Error) => { setD(null); setError(clean(e)); }); }, [v.userId]);

  const days = Array.from({ length: 30 }, (_, i) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - (29 - i));
    return d?.days.find((x) => x.date === ymd(dt))?.activeMinutes ?? 0;
  });
  const merged = mergeDays(d?.days ?? []);
  const streak = streaks(merged, ymd(new Date()));
  const pages = (d?.pages ?? []).filter((p) => p.seconds >= 30).slice(0, 6).map((p, i) => ({
    key: p.page, label: SECTIONS.find((s) => s.id === p.page)?.label ?? p.page, value: Math.round(p.seconds / 60), color: seriesColor(i),
  }));
  const remove = () => {
    setBusy(true);
    void window.desktop.viewer.remove(v.userId).then(onChanged).catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  const setRole = (r: PersonRole) => {
    setBusy(true); setError(null);
    void window.desktop.viewer.setRole(v.userId, r).then(onChanged).catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  const grantVip = () => {
    setBusy(true); setError(null);
    void window.desktop.admin.setFlags(v.userId, { vip: true }).then(() => { setNote("VIP granted. The + is gone and the grant is saved in Records."); onStatus(); })
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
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
            <Stat label="Days used" value={v.daysUsed.toLocaleString()} sub={streak.longest ? `best streak ${streak.longest} day${streak.longest === 1 ? "" : "s"}` : "no streak yet"} />
            <Stat label="App opens" value={v.launches.toLocaleString()} sub={d?.firstUsed ? `since ${new Date(d.firstUsed).toLocaleDateString()}` : "Not available"} />
            <Stat label="Alerts" value={d ? d.alertsTotal.toLocaleString() : "Not available"} sub={d ? `${d.alertsUnread.toLocaleString()} unread` : ""} />
          </div>
          <div className="viewer-grid">
            <div>
              <div className="faint tiny viewer-label">Minutes in use, last 30 days</div>
              {days.some((x) => x > 0) ? <Sparkline values={days} color={color} height={70} bars /> : <div className="faint small">No usage synced yet. It appears after they use the app for a few minutes.</div>}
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
      {canManage && st?.vipPending && (
        <div className="vip-waiting">
          <span className="vip-plus">+</span>
          <span className="small">Paid for VIP{st.vipPaidAt ? ` on ${new Date(st.vipPaidAt).toLocaleDateString()}` : ""}{st.username ? ` as ${st.username}` : ""} ({v.email}). Check it's them, then grant it.</span>
          <button className="btn primary" disabled={busy} onClick={grantVip}>Grant VIP</button>
        </div>
      )}
      {canManage && <div className="viewer-actions">
        {note && <span className="small" style={{ color: "var(--good)" }}>{note}</span>}
        {isOwner && (v.role === "co_owner"
          ? <button className="btn" disabled={busy} onClick={() => setRole("member")}>Make member</button>
          : <button className="btn" disabled={busy} onClick={() => setRole("co_owner")}>Make co-owner</button>)}
        <RenameForm userId={v.userId} current={st?.username ?? null} onDone={(n) => { setNote(`Display name changed to ${n}. They'll see your message on their Overview.`); onStatus(); }} />
        <HandleAdminForm userId={v.userId} current={st?.handle ?? null} onDone={(h) => { setNote(`@ changed to @${h}. They'll see your message on their Overview.`); onStatus(); }} />
        <button className="btn" onClick={() => setShowInv((x) => !x)}>{showInv ? "Hide inventory" : "Inventory"}</button>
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
      </div>}
      {canManage && showInv && <div style={{ marginTop: 10 }}><InventoryEditor userId={v.userId} /></div>}
      {!canManage && <div className="faint small" style={{ marginTop: 10 }}>Only the owner can change or remove a co-owner.</div>}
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
