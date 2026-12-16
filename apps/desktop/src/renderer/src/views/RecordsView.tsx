import { useEffect, useMemo, useState } from "react";
import { ADMIN_ACTION_LABEL, type AdminLogEntry, type PersonRecord, type Records } from "@sid/validation";
import { Card, Empty, Switch } from "../components/ui";
import { Icon } from "../components/Icons";
import { timeAgo } from "../lib/format";
import { fmtDuration } from "../lib/lifetime";
import { useIsAdmin } from "../lib/role";
import { clean } from "./ViewersCard";
import { Compose, MessagesAdmin } from "../components/Messages";
import { Paused } from "../lib/downtime";
import { HandleAdminForm, InventoryEditor, RenameForm } from "./AdminProfileTools";
import { PaymentsAdmin } from "./VipViews";
import { BulkGive } from "./BulkGive";

const ROLE: Record<PersonRecord["role"], string> = { owner: "Owner", co_owner: "Co-owner", member: "Member", pending: "Waiting" };
const NA = "Not available";
const date = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : NA);
const dateTime = (s: string | null) => (s ? new Date(s).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : NA);
type Filter = "all" | "vip_waiting" | "vip" | "beta" | "strikes";

/** Words for one log line, e.g. "Added a strike (2 total): spam". */
export function describeLog(l: AdminLogEntry): string {
  const d = l.detail;
  const base = ADMIN_ACTION_LABEL[l.action] ?? l.action.replace(/_/g, " ");
  const bits: string[] = [];
  if (typeof d["total"] === "number") bits.push(`${d["total"]} total`);
  if (l.action === "set_role" && typeof d["to"] === "string") bits.push(`now ${d["to"] === "co_owner" ? "co-owner" : "member"}`);
  if ((l.action === "create" || l.action === "approve") && typeof d["role"] === "string" && d["role"] === "co_owner") bits.push("as co-owner");
  if (l.action === "create" && d["beta"] === true) bits.push("beta tester");
  if (l.action === "create" && d["vip"] === true) bits.push("VIP");
  if (typeof d["from"] === "string" && typeof d["to"] === "string" && l.action === "rename") bits.push(`${d["from"]} → ${d["to"]}`);
  if (typeof d["item"] === "string") bits.push(d["item"]);
  if (l.action === "inventory_add_bulk" || l.action === "bulk_give") {
    const names = Array.isArray(d["items"]) ? (d["items"] as unknown[]).filter((x): x is string => typeof x === "string") : [];
    const more = typeof d["more"] === "number" && d["more"] > 0 ? ` and ${d["more"]} more` : "";
    if (l.action === "bulk_give" && typeof d["people"] === "number") bits.push(`${d["given"] ?? 0} items to ${d["people"]} ${d["people"] === 1 ? "person" : "people"}`);
    else if (typeof d["count"] === "number") bits.push(`${d["count"]} item${d["count"] === 1 ? "" : "s"}`);
    if (names.length) bits.push(names.join(", ") + more);
  }
  if (l.action.startsWith("downtime_")) {
    const what = typeof d["label"] === "string" && d["label"] ? d["label"] : typeof d["feature"] === "string" ? d["feature"] : "a feature";
    let t = `${base}: ${what}`;
    if (l.action === "downtime_off" && typeof d["minutes"] === "number") t += ` (was paused ${fmtDuration(d["minutes"])})`;
    if (typeof d["note"] === "string" && d["note"]) t += ` · note: "${d["note"]}"`;
    return t;
  }
  let s = bits.length ? `${base} (${bits.join(", ")})` : base;
  if (typeof d["reason"] === "string" && d["reason"]) s += `: "${d["reason"]}"`;
  return s;
}

/** Records: owner and co-owners only. Every person, their usernames, email, dates, VIP, beta, strikes and history. */
export function RecordsView() {
  const isAdmin = useIsAdmin();
  const [rec, setRec] = useState<Records | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<"people" | "give" | "messages" | "payments" | "downtime" | "activity">("people");
  const load = () => void window.desktop.admin.records().then((r) => { setRec(r); setError(null); }).catch((e: Error) => setError(clean(e)));
  useEffect(() => { if (isAdmin) load(); }, [isAdmin]);

  const people = useMemo(() => rec?.people ?? [], [rec]);
  const counts = useMemo(() => ({
    all: people.length,
    vip_waiting: people.filter((p) => p.vipPending).length,
    vip: people.filter((p) => p.isVip).length,
    beta: people.filter((p) => p.isBeta).length,
    strikes: people.filter((p) => p.strikes > 0).length,
  }), [people]);
  const f = q.trim().toLowerCase();
  const shown = people.filter((p) => {
    if (filter === "vip_waiting" && !p.vipPending) return false;
    if (filter === "vip" && !p.isVip) return false;
    if (filter === "beta" && !p.isBeta) return false;
    if (filter === "strikes" && p.strikes === 0) return false;
    return !f || [p.email, p.name ?? "", p.handle ? `@${p.handle}` : "", ...p.usernames].some((x) => x.toLowerCase().includes(f));
  });

  if (!isAdmin) return <Card span={12}><Empty>Records are only for the owner and co-owners.</Empty></Card>;

  return (
    <div className="grid">
      <Card span={12} title="Records" icon="records"
        sub="Everyone who has a login, with every display name they've used, their email, when they joined, VIP and beta status, strikes and everything done to their account. Only you and co-owners can see this page. Passwords are stored scrambled, so nobody can read them; use Reset password instead."
        right={<div className="seg" role="tablist">
          <button className={tab === "people" ? "on" : ""} onClick={() => setTab("people")}>People</button>
          <button className={tab === "give" ? "on" : ""} onClick={() => setTab("give")}>Give items</button>
          <button className={tab === "messages" ? "on" : ""} onClick={() => setTab("messages")}>Messages</button>
          <button className={tab === "payments" ? "on" : ""} onClick={() => setTab("payments")}>Payments</button>
          <button className={tab === "downtime" ? "on" : ""} onClick={() => setTab("downtime")}>Downtime</button>
          <button className={tab === "activity" ? "on" : ""} onClick={() => setTab("activity")}>Activity</button>
        </div>}>
        {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
        {tab === "people" && (
          <>
            <div className="rec-stats">
              <RecStat label="People" value={counts.all} />
              <RecStat label="Paid, waiting for VIP" value={counts.vip_waiting} hot={counts.vip_waiting > 0} />
              <RecStat label="VIP" value={counts.vip} />
              <RecStat label="Beta testers" value={counts.beta} />
              <RecStat label="With strikes" value={counts.strikes} />
            </div>
            <div className="rec-tools">
              <input className="people-filter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find by display name, @ or email" aria-label="Find a person" />
              <div className="chips">
                {(["all", "vip_waiting", "vip", "beta", "strikes"] as const).map((k) => (
                  <button key={k} className={`chip${filter === k ? " on" : ""}`} onClick={() => setFilter(k)}>
                    {{ all: "Everyone", vip_waiting: "+ Paid", vip: "VIP", beta: "Beta", strikes: "Strikes" }[k]} ({counts[k]})
                  </button>
                ))}
              </div>
            </div>
            {rec === null && !error && <div className="faint small">Loading…</div>}
            {rec && shown.length === 0 && <Empty height={80}>Nobody matches.</Empty>}
            <div className="rec-list">
              {shown.map((p) => (
                <RecordRow key={p.userId} p={p} open={openId === p.userId} onToggle={() => setOpenId(openId === p.userId ? null : p.userId)}
                  onChanged={(r) => { if (r) setRec(r); else load(); }} />
              ))}
            </div>
            {rec && rec.removed.length > 0 && (
              <details className="rec-removed">
                <summary className="small muted">Removed or denied ({rec.removed.length})</summary>
                {rec.removed.map((r) => (
                  <div key={`${r.userId}-${r.removedAt}`} className="small rec-removed-row">
                    <span>{r.email ?? NA}</span>
                    <span className="faint">{r.action === "deny" ? "request denied" : "removed"} {dateTime(r.removedAt)}{r.removedBy ? ` by ${r.removedBy}` : ""}</span>
                  </div>
                ))}
              </details>
            )}
          </>
        )}
        {tab === "give" && <Paused feature="admin.inventory" compact><BulkGive people={people} onDone={load} /></Paused>}
        {tab === "messages" && <MessagesAdmin people={people} />}
        {tab === "payments" && <PaymentsAdmin />}
        {tab === "downtime" && <DowntimeLog />}
        {tab === "activity" && <ActivityLog />}
      </Card>
    </div>
  );
}

function RecStat({ label, value, hot = false }: { label: string; value: number; hot?: boolean }) {
  return <div className={`rec-stat${hot ? " hot" : ""}`}><b>{value.toLocaleString()}</b><span className="faint tiny">{label}</span></div>;
}

/** The little marks next to a name: "+" (paid, waiting for VIP), VIP, Beta and strike tallies. */
export function PersonMarks({ vipPending, isVip, isBeta, strikes }: { vipPending: boolean; isVip: boolean; isBeta: boolean; strikes: number }) {
  return (
    <>
      {vipPending && <span className="vip-plus" title="Paid for VIP but hasn't been given it yet. Press Grant VIP.">+</span>}
      {isVip && <span className="badge vip-badge">VIP</span>}
      {isBeta && <span className="badge beta-badge">Beta</span>}
      {strikes > 0 && <span className="strike-tally" title={`${strikes} strike${strikes === 1 ? "" : "s"}`} aria-label={`${strikes} strikes`}>{tally(strikes)}</span>}
    </>
  );
}

/** Tally marks: groups of five (𝍸) then single bars. */
export function tally(n: number): string {
  const fives = Math.floor(n / 5);
  return `${"卌 ".repeat(fives)}${"|".repeat(n % 5)}`.trim();
}

function RecordRow({ p, open, onToggle, onChanged }: { p: PersonRecord; open: boolean; onToggle(): void; onChanged(r: Records | null): void }) {
  const display = p.username ?? p.name ?? p.email.replace(/@.*/, "");
  return (
    <div className={`rec${open ? " open" : ""}${p.vipPending ? " paid" : ""}`}>
      <button className="rec-head" onClick={onToggle} aria-expanded={open}>
        <span className="rec-name">
          <b>{display}</b>
          <PersonMarks vipPending={p.vipPending} isVip={p.isVip} isBeta={p.isBeta} strikes={p.strikes} />
          {p.role !== "member" && <span className="badge">{ROLE[p.role]}</span>}
          {p.locked && <span className="badge lock-badge" title="Only the owner can change the owner's account.">🔒 Locked</span>}
        </span>
        <span className="faint small rec-email">{p.handle ? `@${p.handle}` : p.email}</span>
        <span className="faint small">joined {date(p.joinedAt)}</span>
        <span className="faint small">{p.lastUsedAt ? `used ${timeAgo(p.lastUsedAt)}` : "never used"}</span>
        <span className={`viewer-caret${open ? " up" : ""}`} aria-hidden>▾</span>
      </button>
      {open && <RecordPanel p={p} onChanged={onChanged} />}
    </div>
  );
}

function RecordPanel({ p, onChanged }: { p: PersonRecord; onChanged(r: Records | null): void }) {
  const [log, setLog] = useState<AdminLogEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState(p.note ?? "");
  const [pw, setPw] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const loadLog = () => void window.desktop.admin.log(p.userId, 100).then(setLog).catch(() => setLog([]));
  useEffect(loadLog, [p.userId]);
  const run = (f: () => Promise<unknown>, done?: string) => {
    setBusy(true); setError(null); setMsg(null);
    void f().then(() => { if (done) setMsg(done); loadLog(); }).catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  const flags = (x: { vip?: boolean; beta?: boolean }, done: string) => run(() => window.desktop.admin.setFlags(p.userId, x).then(onChanged), done);
  const strike = (delta: number) => run(() => window.desktop.admin.strike(p.userId, delta, reason.trim() || undefined).then(() => { setReason(""); onChanged(null); }));
  const canReset = p.canManage && p.role !== "owner" && p.role !== "pending";

  return (
    <div className="rec-panel">
      {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
      {msg && <div className="small" style={{ color: "var(--good)", marginBottom: 8 }}>{msg}</div>}
      <div className="rec-facts">
        <Fact k="Display names" v={p.usernames.length ? p.usernames.join(" → ") : (p.username ?? "None chosen yet")} />
        <Fact k="@ handle" v={p.handle ? `@${p.handle}` : "Not available"} />
        <Fact k="Email" v={p.email} />
        <Fact k="Password" v="Stored scrambled (nobody can read it)" />
        <Fact k="Role" v={ROLE[p.role]} />
        <Fact k="Joined" v={dateTime(p.joinedAt)} />
        <Fact k="Approved / added" v={p.approvedAt ? `${dateTime(p.approvedAt)}${p.addedBy ? ` by ${p.addedBy}` : ""}` : p.role === "owner" ? "Owner" : NA} />
        <Fact k="Last sign-in" v={dateTime(p.lastSignInAt)} />
        <Fact k="Time in app" v={`${fmtDuration(p.activeMinutes)} over ${p.daysUsed} day${p.daysUsed === 1 ? "" : "s"}`} />
        <Fact k="VIP" v={p.perksByRole ? "Yes, comes with their role" : p.isVip ? `Yes, since ${dateTime(p.vipGrantedAt)}${p.vipGrantedBy ? ` (by ${p.vipGrantedBy})` : ""}` : p.vipPending ? "Paid, waiting for you to grant it" : "No"} />
        <Fact k="Last VIP payment" v={dateTime(p.vipPaidAt)} />
        {p.vipCancelledAt && <Fact k="VIP cancelled" v={dateTime(p.vipCancelledAt)} />}
        <Fact k="Beta tester" v={p.perksByRole ? "Yes, comes with their role" : p.isBeta ? "Yes" : "No"} />
        <Fact k="Strikes" v={p.strikes ? `${p.strikes} ${tally(p.strikes)}` : "None"} />
        <Fact k="Tracked accounts" v={String(p.trackedAccounts)} />
        <Fact k="YouTube linked" v={p.youtube ?? "No"} />
        <Fact k="Saved items" v={String(p.saved)} />
        <Fact k="Feedback sent" v={String(p.feedback)} />
        {p.requestNote && <Fact k="Their request note" v={`"${p.requestNote}"`} />}
      </div>

      {p.canManage ? (
        <div className="rec-actions">
          <div className="rec-action-row">
            {p.vipPending
              ? <button className="btn primary" disabled={busy} onClick={() => flags({ vip: true }, "VIP granted. The + is gone and the grant is saved in their history.")}>Grant VIP</button>
              : null}
            {p.perksByRole
              ? <span className="small faint">VIP, Beta Tester and every banner and theme come with being {p.role === "owner" ? "the owner" : "a co-owner"}.</span>
              : <>
                <span className="toggle-inline">VIP <Switch on={p.isVip} disabled={busy} label="VIP" onChange={(v) => flags({ vip: v }, v ? "VIP given." : "VIP taken away.")} /></span>
                <span className="toggle-inline">Beta tester <Switch on={p.isBeta} disabled={busy} label="Beta tester" onChange={(v) => flags({ beta: v }, v ? "Marked as beta tester." : "No longer a beta tester.")} /></span>
              </>}
          </div>
          <div className="rec-action-row">
            <span className="small">Strikes <b className="strike-tally">{p.strikes ? tally(p.strikes) : "0"}</b></span>
            <input style={{ width: 260 }} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional, saved in history)" aria-label="Strike reason" />
            <button className="btn" disabled={busy} onClick={() => strike(1)}>+1 strike</button>
            <button className="btn" disabled={busy || p.strikes === 0} onClick={() => strike(-1)}>−1 strike</button>
          </div>
          <div className="rec-action-row">
            <textarea rows={2} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="Private note (only owner and co-owners see it)" aria-label="Private note" style={{ flex: 1 }} />
            <button className="btn" disabled={busy || note === (p.note ?? "")} onClick={() => run(() => window.desktop.admin.setNote(p.userId, note).then(() => onChanged(null)), "Note saved.")}>Save note</button>
          </div>
          <div className="rec-action-row rec-tools-row">
            {p.role !== "pending" && <RenameForm userId={p.userId} current={p.username} onDone={(n) => { setMsg(`Display name changed to ${n}. They'll see your message on their Overview.`); onChanged(null); loadLog(); }} />}
            {p.role !== "pending" && <HandleAdminForm userId={p.userId} current={p.handle} onDone={(h) => { setMsg(`@ changed to @${h}. They'll see your message on their Overview.`); onChanged(null); loadLog(); }} />}
            {p.role !== "pending" && (writing
              ? <Compose people={[]} to={p} onSent={() => { setWriting(false); setMsg("Message sent. It shows on their Overview until they press Got it."); loadLog(); }} />
              : <button className="btn" onClick={() => setWriting(true)}><Icon name="feedback" size={14} />Send them a message</button>)}
            {canReset && (pw === null ? <button className="btn" onClick={() => setPw("")}><Icon name="settings" size={14} />Reset password</button> : (
              <span className="rec-action-row">
                <input style={{ width: 200 }} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password (10+)" aria-label="New password" />
                <button className="btn primary" disabled={busy || pw.length < 10 || pw.length > 72}
                  onClick={() => run(() => window.desktop.viewer.setPassword(p.userId, pw).then(() => setPw(null)), "Password reset. Tell them the new one in person or by text.")}>Save</button>
                <button className="btn" onClick={() => setPw(null)}>Cancel</button>
              </span>
            ))}
          </div>
        </div>
      ) : p.locked
        ? <div className="owner-lock small"><b>🔒 Owner account, locked.</b> Nobody but the owner can change anything about it: display name, @ handle, items, strikes, notes, password or access. The server refuses it, not just this screen.</div>
        : <div className="faint small">Only the owner can change a co-owner.</div>}

      {p.role !== "pending" && (
        <>
          <div className="faint tiny viewer-label" style={{ marginTop: 14 }}>Inventory</div>
          <InventoryEditor userId={p.userId} />
        </>
      )}
      <div className="faint tiny viewer-label" style={{ marginTop: 14 }}>History</div>
      {log === null ? <div className="faint small">Loading…</div> : log.length === 0 ? <div className="faint small">Nothing recorded yet.</div> : (
        <ul className="rec-log">
          {log.map((l) => <li key={l.id}><span>{describeLog(l)}</span><span className="faint tiny">{dateTime(l.at)}{l.actor ? ` · ${l.actor}` : ""}</span></li>)}
        </ul>
      )}
    </div>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return <div className="rec-fact"><span className="faint tiny">{k}</span><span className="small">{v}</span></div>;
}

function ActivityLog() {
  const [log, setLog] = useState<AdminLogEntry[] | null>(null);
  useEffect(() => { void window.desktop.admin.log(undefined, 500).then(setLog).catch(() => setLog([])); }, []);
  if (log === null) return <div className="faint small">Loading…</div>;
  if (!log.length) return <Empty height={80}>Nothing recorded yet. Approvals, strikes, VIP grants, display name and @ changes and more show up here.</Empty>;
  return (
    <ul className="rec-log wide">
      {log.map((l) => (
        <li key={l.id}>
          <span><b>{l.target ?? (l.action === "bulk_give" ? "Many people" : l.action.startsWith("downtime_") ? "Downtime" : "(removed)")}</b> · {describeLog(l)}</span>
          <span className="faint tiny">{dateTime(l.at)}{l.actor ? ` · by ${l.actor}` : ""}</span>
        </li>
      ))}
    </ul>
  );
}

/** Records > Downtime: every pause, note change and un-pause, with who did it and when. */
function DowntimeLog() {
  const [log, setLog] = useState<AdminLogEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void window.desktop.downtime.history().then(setLog).catch((e: Error) => { setError(clean(e)); setLog([]); }); }, []);
  if (log === null) return <div className="faint small">Loading…</div>;
  if (error) return <div className="small" style={{ color: "var(--warn)" }}>{error}</div>;
  if (!log.length) return <Empty height={80}>Nothing has been put in Downtime yet. Every pause, note change and un-pause from the Downtime menu shows up here.</Empty>;
  return (
    <ul className="rec-log wide">
      {log.map((l) => (
        <li key={l.id} className={l.action === "downtime_on" ? "dt-log-on" : l.action === "downtime_off" ? "dt-log-off" : ""}>
          <span>{describeLog(l)}</span>
          <span className="faint tiny">{dateTime(l.at)}{l.actor ? ` · by ${l.actor}` : ""}</span>
        </li>
      ))}
    </ul>
  );
}
