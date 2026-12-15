import { useEffect, useMemo, useState } from "react";
import type { RolloutOverview, RolloutPerson, RolloutRelease, RolloutStage } from "@sid/validation";
import { Card, Empty, Switch } from "../components/ui";
import { timeAgo } from "../lib/format";
import { useIsAdmin } from "../lib/role";
import { clean } from "./ViewersCard";

const dateTime = (s: string | null) => (s ? new Date(s).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Not available");
const date = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "Not available");

export const STAGE_LABEL: Record<RolloutStage, string> = {
  held: "Held",
  people: "Picked people",
  beta: "Beta testers",
  everyone: "Everyone",
  paused: "Paused",
};

/** "2026-12-16T15:00" (the picker's local time) from an ISO time, and back. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** One plain sentence on who can install a version right now, and what's coming. */
export function describeRollout(r: RolloutRelease, now = Date.now()): string {
  if (!r.managed) return r.onPage === false
    ? "Held on the download page. Nobody gets it until you send it."
    : "Out for everyone (published before rollout controls, or with \"Everyone now\").";
  const future = (t: string | null) => t !== null && Date.parse(t) > now;
  const parts: string[] = [];
  switch (r.stage) {
    case "paused": parts.push("Paused: nobody new gets it. People who already installed it keep it."); break;
    case "everyone": parts.push("Out for everyone."); break;
    case "beta": parts.push("Beta testers, co-owners and you can install it."); break;
    case "people": parts.push(`Only the ${r.people.length === 1 ? "person" : `${r.people.length} people`} you picked can install it.`); break;
    case "held": parts.push("Held: nobody gets it yet."); break;
  }
  if (r.stage !== "paused") {
    if (future(r.betaAt)) parts.push(`Beta testers get it ${dateTime(r.betaAt)}.`);
    if (future(r.everyoneAt)) parts.push(`Everyone gets it ${dateTime(r.everyoneAt)}.`);
  }
  return parts.join(" ");
}

/** Updates: owner and co-owners choose when each new version reaches beta testers, picked people and everyone. */
export function UpdatesView({ go }: { go?: (id: string) => void }) {
  const isAdmin = useIsAdmin();
  const [ov, setOv] = useState<RolloutOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const load = () => void window.desktop.rollout.get().then((o) => { setOv(o); setError(null); }).catch((e: Error) => setError(clean(e)));
  useEffect(() => { if (isAdmin) load(); }, [isAdmin]);
  useEffect(() => { void window.desktop.getAppInfo().then((i) => setCurrent(i.version)).catch(() => undefined); }, []);

  // The newest version out for everyone, and everything newer: those are the ones to manage.
  const { active, older } = useMemo(() => {
    const list = ov?.releases ?? [];
    const firstPublic = list.findIndex((r) => r.stage === "everyone");
    const cut = firstPublic === -1 ? list.length : firstPublic + 1;
    return { active: list.slice(0, Math.max(cut, 1)), older: list.slice(Math.max(cut, 1)) };
  }, [ov]);

  if (!isAdmin) return <Card span={12}><Empty>Updates are only for the owner and co-owners.</Empty></Card>;

  const sync = () => {
    setSyncing(true); setSyncMsg(null);
    void window.desktop.rollout.sync()
      .then((r) => { setOv(r.overview); setSyncMsg(r.message ?? "Download page is up to date."); })
      .catch((e: Error) => setSyncMsg(clean(e)))
      .finally(() => setSyncing(false));
  };

  return (
    <div className="grid">
      <Card span={12} title="Updates" icon="updates"
        sub="Choose when each new version reaches people: beta testers first, anyone you pick, then everyone, now or at a time you set. New versions arrive here held, so nobody gets one until you send it."
        right={<button className="btn" disabled={syncing} onClick={sync}>{syncing ? "Syncing…" : "Sync download page"}</button>}>
        {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
        {syncMsg && <div className="small muted" style={{ marginBottom: 8 }}>{syncMsg}</div>}
        <div className="rec-stats rollout-stats">
          <div className="rec-stat"><b>{ov ? ov.betaTesters : "…"}</b><span className="faint tiny">Beta testers</span></div>
          <div className="rec-stat"><b>{ov ? ov.people.length : "…"}</b><span className="faint tiny">People with access</span></div>
          <div className="rec-stat"><b>{current ?? "…"}</b><span className="faint tiny">Your version</span></div>
          <div className="rec-stat"><b>{ov?.releases.find((r) => r.stage === "everyone")?.version ?? "None yet"}</b><span className="faint tiny">Out for everyone</span></div>
        </div>
        <div className="faint small">
          Beta testers are set per person in <button className="linklike" onClick={() => go?.("records")}>Records</button> (Beta tester switch).
          Co-owners and you always get beta versions too. Apps check for updates when they start and every hour.
        </div>
        {ov?.pageError && <div className="small" style={{ color: "var(--warn)", marginTop: 8 }}>{ov.pageError}</div>}
      </Card>

      {ov === null && !error && <Card span={12}><div className="faint small">Loading…</div></Card>}
      {ov && ov.releases.length === 0 && <Card span={12}><Empty height={80}>No versions on the download page yet. Publish one with Actions › Release on GitHub.</Empty></Card>}
      {active.map((r) => <ReleaseCard key={r.version} r={r} people={ov?.people ?? []} onChange={setOv} />)}
      {older.length > 0 && (
        <Card span={12} title="Older versions" sub="Versions before the one everyone has. Nothing to manage here.">
          <button className="btn" onClick={() => setShowOld(!showOld)}>{showOld ? "Hide" : `Show ${older.length}`}</button>
          {showOld && (
            <ul className="rec-log wide" style={{ marginTop: 10 }}>
              {older.map((r) => <li key={r.version}><span><b>{r.version}</b> · {STAGE_LABEL[r.stage]}</span><span className="faint tiny">published {date(r.publishedAt)} · {r.running} on it</span></li>)}
            </ul>
          )}
        </Card>
      )}
      {ov && ov.people.length > 0 && <WhoHasWhat people={ov.people} />}
    </div>
  );
}

function ReleaseCard({ r, people, onChange }: { r: RolloutRelease; people: RolloutPerson[]; onChange(o: RolloutOverview): void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<"beta" | "everyone" | null>(null);
  const [when, setWhen] = useState("");
  const [confirmAll, setConfirmAll] = useState(false);
  const [pick, setPick] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const legacyPublic = !r.managed && r.onPage !== false;

  const run = (f: () => Promise<RolloutOverview>) => {
    setBusy(true); setError(null);
    void f().then((o) => { onChange(o); setNow(Date.now()); setEditing(null); setConfirmAll(false); }).catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  const save = (patch: Partial<{ betaAt: string | null; everyoneAt: string | null; paused: boolean }>) => run(() => window.desktop.rollout.set(r.version, {
    betaAt: patch.betaAt !== undefined ? patch.betaAt : r.betaAt,
    everyoneAt: patch.everyoneAt !== undefined ? patch.everyoneAt : r.everyoneAt,
    paused: patch.paused ?? r.paused,
    note: r.note,
  }));
  const nowIso = () => new Date().toISOString();
  const picked = people.filter((p) => r.people.includes(p.userId));
  const pickable = people.filter((p) => !r.people.includes(p.userId));
  const name = (p: RolloutPerson) => p.name ?? p.email.replace(/@.*/, "");

  const stepRow = (kind: "beta" | "everyone") => {
    const at = kind === "beta" ? r.betaAt : r.everyoneAt;
    const live = at !== null && Date.parse(at) <= now;
    const label = kind === "beta" ? "Beta testers" : "Everyone";
    return (
      <div className="rollout-step">
        <span className="rollout-step-name">{label}</span>
        <span className="small muted rollout-step-state">
          {live ? `Since ${dateTime(at)}` : at ? `Scheduled for ${dateTime(at)}` : "Not sent"}
        </span>
        {editing === kind ? (
          <span className="rollout-step-btns">
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label={`${label}: date and time`} />
            <button className="btn primary" disabled={busy || !fromLocalInput(when)} onClick={() => save(kind === "beta" ? { betaAt: fromLocalInput(when) } : { everyoneAt: fromLocalInput(when) })}>Save</button>
            <button className="btn" onClick={() => setEditing(null)}>Cancel</button>
          </span>
        ) : kind === "everyone" && confirmAll ? (
          <span className="rollout-step-btns">
            <span className="small">Send {r.version} to everyone now?</span>
            <button className="btn primary" disabled={busy} onClick={() => save({ everyoneAt: nowIso(), paused: false })}>Yes, release it</button>
            <button className="btn" onClick={() => setConfirmAll(false)}>Cancel</button>
          </span>
        ) : (
          <span className="rollout-step-btns">
            {!live && <button className={`btn${kind === "beta" ? " primary" : ""}`} disabled={busy}
              onClick={() => (kind === "beta" ? save({ betaAt: nowIso() }) : setConfirmAll(true))}>{kind === "beta" ? "Send now" : "Release now"}</button>}
            <button className="btn" disabled={busy} onClick={() => { setWhen(toLocalInput(at ?? new Date(now + 86400_000).toISOString())); setEditing(kind); }}>{at && !live ? "Change time" : "Schedule…"}</button>
            {at && <button className="btn" disabled={busy} onClick={() => save(kind === "beta" ? { betaAt: null } : { everyoneAt: null })}>{live ? "Take back" : "Cancel"}</button>}
          </span>
        )}
      </div>
    );
  };

  return (
    <Card span={12} className={`rollout rollout-${r.stage}`}
      title={`Version ${r.version}`}
      sub={`${r.publishedAt ? `Published ${date(r.publishedAt)}` : "Not on the download page yet"} · ${r.running} ${r.running === 1 ? "person has" : "people have"} it`}
      right={<span className={`badge rollout-pill ${r.stage}`}>{STAGE_LABEL[r.stage]}</span>}>
      <div className="small" style={{ marginBottom: 10 }}>{describeRollout(r, now)}</div>
      {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
      {legacyPublic ? null : (
        <div className="rec-actions">
          {stepRow("beta")}
          {stepRow("everyone")}
          <div className="rollout-step">
            <span className="rollout-step-name">Early for</span>
            <span className="rollout-people">
              {picked.length === 0 && <span className="small muted">Nobody picked</span>}
              {picked.map((p) => (
                <span key={p.userId} className="chip on">
                  {name(p)}
                  <button className="chip-x" aria-label={`Remove ${name(p)}`} disabled={busy} onClick={() => run(() => window.desktop.rollout.person(r.version, p.userId, false))}>×</button>
                </span>
              ))}
            </span>
            <span className="rollout-step-btns">
              <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Pick a person">
                <option value="">Pick a person…</option>
                {pickable.map((p) => <option key={p.userId} value={p.userId}>{name(p)}{p.isBeta ? " (beta)" : ""} · {p.email}</option>)}
              </select>
              <button className="btn" disabled={busy || !pick} onClick={() => { const id = pick; setPick(""); run(() => window.desktop.rollout.person(r.version, id, true)); }}>Give it early</button>
            </span>
          </div>
          <div className="rollout-step">
            <span className="rollout-step-name">Pause</span>
            <span className="small muted rollout-step-state">{r.paused ? "Nobody new gets it until you turn this off." : "Stops this version for everyone who doesn't have it yet."}</span>
            <span className="rollout-step-btns"><Switch on={r.paused} disabled={busy} label="Pause" onChange={(v) => save({ paused: v })} /></span>
          </div>
        </div>
      )}
      {r.managed && (
        <div className="faint tiny" style={{ marginTop: 8 }}>
          Download page: {r.githubPublic === true ? "everyone sees it" : r.githubPublic === false ? "held back (copies before rollout controls and the website don't see it)" : "not checked yet"}
          {r.githubSyncedAt ? `, checked ${timeAgo(r.githubSyncedAt)}` : ""}
          {r.githubError ? `. ${r.githubError}` : ""}
          {r.updatedBy ? ` · last change by ${r.updatedBy} ${r.updatedAt ? timeAgo(r.updatedAt) : ""}` : ""}
        </div>
      )}
    </Card>
  );
}

function WhoHasWhat({ people }: { people: RolloutPerson[] }) {
  const [open, setOpen] = useState(false);
  const counts = people.reduce<Record<string, number>>((m, p) => { const k = p.version ?? "Not available"; m[k] = (m[k] ?? 0) + 1; return m; }, {});
  return (
    <Card span={12} title="Who has which version" sub="The version each person's app last reported (apps report it when they check for updates).">
      <div className="chips" style={{ marginBottom: 8 }}>
        {Object.entries(counts).sort().reverse().map(([v, n]) => <span key={v} className="chip">{v}: {n}</span>)}
      </div>
      <button className="btn" onClick={() => setOpen(!open)}>{open ? "Hide people" : "Show people"}</button>
      {open && (
        <ul className="rec-log wide" style={{ marginTop: 10 }}>
          {people.map((p) => (
            <li key={p.userId}>
              <span><b>{p.name ?? p.email}</b>{p.isBeta && <span className="badge beta-badge">Beta</span>}{p.role !== "member" && <span className="badge" style={{ marginLeft: 6 }}>{p.role === "owner" ? "Owner" : "Co-owner"}</span>}</span>
              <span className="faint tiny">{p.version ? `${p.version}, ${p.seenAt ? timeAgo(p.seenAt) : ""}` : "Not available (older app or never opened)"}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
