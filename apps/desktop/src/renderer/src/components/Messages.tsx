import { useEffect, useState } from "react";
import type { InboxMessage, PersonRecord, SentMessage } from "@sid/validation";
import { Icon } from "./Icons";
import { timeAgo } from "../lib/format";
import { clean } from "../lib/errors";

/**
 * Top of the Overview: messages from the owner and co-owners. Messages to everyone always show (until an admin ends
 * them); a message to you shows until you press "Got it".
 */
export function MessagesBoard() {
  const [msgs, setMsgs] = useState<InboxMessage[]>([]);
  useEffect(() => {
    const load = () => void window.desktop.messages.mine().then(setMsgs).catch(() => undefined);
    load();
    const t = setInterval(load, 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  if (!msgs.length) return null;
  return (
    <div className="msg-board" role="region" aria-label="Messages from the owner">
      {msgs.map((m) => (
        <div key={m.id} className={`msg ${m.kind}${m.seenBefore ? "" : " new"}`}>
          <span className="msg-icon" aria-hidden><Icon name={m.kind === "broadcast" ? "notifications" : "feedback"} size={18} /></span>
          <div className="msg-text">
            <div className="msg-title">{m.title}{!m.seenBefore && <span className="badge msg-new">New</span>}</div>
            <div className="msg-body">{m.body}</div>
            <div className="faint tiny">{m.kind === "broadcast" ? "To everyone" : "To you"} · from {m.from ?? "the team"} · {timeAgo(m.createdAt)}</div>
          </div>
          {m.kind !== "broadcast" && (
            <button className="btn" onClick={() => void window.desktop.messages.dismiss(m.id).then(setMsgs).catch(() => undefined)}>Got it</button>
          )}
        </div>
      ))}
    </div>
  );
}

/** Records > Messages: write to everyone or one person, and see what was sent and how many have seen it. */
export function MessagesAdmin({ people }: { people: PersonRecord[] }) {
  const [sent, setSent] = useState<SentMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void window.desktop.admin.messages().then(setSent).catch((e: Error) => { setSent([]); setError(clean(e)); }); }, []);
  const active = (sent ?? []).filter((m) => !m.endedAt);
  const past = (sent ?? []).filter((m) => m.endedAt);
  return (
    <div>
      <Compose people={people} onSent={setSent} />
      {error && <div className="small" style={{ color: "var(--warn)", margin: "8px 0" }}>{error}</div>}
      <div className="faint tiny viewer-label" style={{ marginTop: 16 }}>Showing now ({active.length})</div>
      {sent === null ? <div className="faint small">Loading…</div> : active.length === 0 ? <div className="faint small">Nothing is showing.</div> : (
        <div className="msg-sent-list">{active.map((m) => <SentRow key={m.id} m={m} onChanged={setSent} />)}</div>
      )}
      {past.length > 0 && (
        <details className="rec-removed">
          <summary className="small muted">Ended ({past.length})</summary>
          <div className="msg-sent-list">{past.map((m) => <SentRow key={m.id} m={m} onChanged={setSent} />)}</div>
        </details>
      )}
    </div>
  );
}

function SentRow({ m, onChanged }: { m: SentMessage; onChanged(s: SentMessage[]): void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className={`msg-sent${m.endedAt ? " ended" : ""}`}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div><b>{m.title}</b> <span className="faint small">{m.targetId ? `to ${m.target ?? "a removed login"}` : "to everyone"}{m.kind === "rename" ? " (display name change)" : ""}</span></div>
        <div className="small msg-body">{m.body}</div>
        <div className="faint tiny">
          {m.from ?? "Not available"} · {timeAgo(m.createdAt)} · seen by {m.seen} of {m.audience}{m.targetId && m.dismissed ? " · they pressed Got it" : ""}{m.endedAt ? ` · ended ${timeAgo(m.endedAt)}` : ""}
        </div>
      </div>
      {!m.endedAt && <button className="btn" disabled={busy} onClick={() => { setBusy(true); void window.desktop.admin.endMessage(m.id).then(onChanged).finally(() => setBusy(false)); }}>End</button>}
    </div>
  );
}

/** Write a message. With `to` set, it goes to that person only; otherwise you pick everyone or one person. */
export function Compose({ people, to, onSent }: { people: PersonRecord[]; to?: PersonRecord; onSent(s: SentMessage[]): void }) {
  const [target, setTarget] = useState<string>(to?.userId ?? "");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const everyone = !to && target === "";
  const send = () => {
    setBusy(true); setError(null); setDone(null);
    void window.desktop.admin.sendMessage(target || null, title.trim(), body.trim())
      .then((s) => { onSent(s); setTitle(""); setBody(""); setDone(everyone ? "Sent. It now shows at the top of everyone's Overview until you end it." : "Sent. It shows on their Overview until they press Got it."); })
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  return (
    <div className="msg-compose">
      {!to && (
        <div className="rec-action-row">
          <span className="small">To</span>
          <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Send to">
            <option value="">Everyone (shows on every Overview)</option>
            {people.filter((p) => p.role !== "pending").map((p) => <option key={p.userId} value={p.userId}>{p.username ?? p.name ?? p.email} ({p.handle ? `@${p.handle}` : p.email})</option>)}
          </select>
        </div>
      )}
      <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Title, e.g. New feature this week" aria-label="Message title" />
      <textarea className="admin-textarea" rows={3} value={body} maxLength={1000} onChange={(e) => setBody(e.target.value)} placeholder="Your message" aria-label="Message" />
      <div className="rec-action-row" style={{ justifyContent: "space-between" }}>
        <span className="faint tiny">{body.length}/1000{everyone ? " · up to 5 messages to everyone can show at once" : ""}</span>
        <button className="btn primary" disabled={busy || !title.trim() || !body.trim()} onClick={send}>{busy ? "Sending…" : everyone ? "Send to everyone" : "Send"}</button>
      </div>
      {error && <div className="small" style={{ color: "var(--warn)" }}>{error}</div>}
      {done && <div className="small" style={{ color: "var(--good)" }}>{done}</div>}
    </div>
  );
}
