import { useEffect, useState } from "react";
import { BANNERS, BANNER_BY_ID, THEMES, THEME_BY_ID, HANDLE_MAX, USERNAME_MAX, handleProblem, usernameProblem } from "@sid/shared";
import { Paused } from "../lib/downtime";
import type { AdminInventory, InventoryEntry } from "@sid/validation";
import { Icon } from "../components/Icons";
import { timeAgo } from "../lib/format";
import { clean } from "./ViewersCard";

/**
 * Owner and co-owner tools used in Records and Settings > People: change someone's username (with a message to them)
 * and see / edit their inventory. The database checks every action again and logs it.
 */

/** "Change username": new name + a required note that goes to the person's Overview. */
export function RenameForm({ userId, current, onDone }: { userId: string; current: string | null; onDone(name: string): void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problem = name.trim() ? usernameProblem(name) : null;
  if (!open) return <button className="btn" onClick={() => setOpen(true)}><Icon name="lifetime" size={14} />Change display name</button>;
  const save = () => {
    setBusy(true); setError(null);
    void window.desktop.admin.rename(userId, name.trim(), message.trim())
      .then((r) => { setOpen(false); setName(""); setMessage(""); onDone(r.username); })
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  return (
    <div className="msg-compose" style={{ width: "100%" }}>
      <div className="rec-action-row">
        <span className="small">Display name{current ? <> (now <b>{current}</b>)</> : null}</span>
        <input style={{ width: 180 }} value={name} maxLength={USERNAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="New display name" aria-label="New display name" />
        {problem && <span className="small" style={{ color: "var(--warn)" }}>{problem}</span>}
      </div>
      <textarea className="admin-textarea" rows={2} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)}
        placeholder="Tell them why (required). It shows on their Overview and is saved in Records." aria-label="Why the display name changed" />
      <div className="rec-action-row" style={{ justifyContent: "flex-end" }}>
        {error && <span className="small" style={{ color: "var(--warn)", marginRight: "auto" }}>{error}</span>}
        <button className="btn" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn primary" disabled={busy || !name.trim() || problem !== null || !message.trim()} onClick={save}>{busy ? "Saving…" : "Change and send"}</button>
      </div>
    </div>
  );
}

/** "Change @": a new handle (unique, no 30-day wait for admins) + a required note that goes to the person's Overview. */
export function HandleAdminForm({ userId, current, onDone }: { userId: string; current: string | null; onDone(handle: string): void }) {
  const [open, setOpen] = useState(false);
  const [handle, setHandle] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = handle.trim().replace(/^@/, "");
  const problem = value ? handleProblem(value) : null;
  if (!open) return <Paused feature="admin.handle" inline><button className="btn" onClick={() => setOpen(true)}><Icon name="lifetime" size={14} />Change @</button></Paused>;
  const save = () => {
    setBusy(true); setError(null);
    void window.desktop.admin.setHandle(userId, value, message.trim())
      .then((r) => { setOpen(false); setHandle(""); setMessage(""); onDone(r.handle); })
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  return (
    <div className="msg-compose" style={{ width: "100%" }}>
      <div className="rec-action-row">
        <span className="small">@ handle{current ? <> (now <b>@{current}</b>)</> : null}</span>
        <span className="handle-input"><span aria-hidden>@</span>
          <input value={handle} maxLength={HANDLE_MAX + 1} onChange={(e) => setHandle(e.target.value.replace(/\s/g, ""))} placeholder="new.handle" aria-label="New @ handle" />
        </span>
        {problem && <span className="small" style={{ color: "var(--warn)" }}>{problem}</span>}
      </div>
      <textarea className="admin-textarea" rows={2} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)}
        placeholder="Tell them why (required). It shows on their Overview and is saved in Records." aria-label="Why the @ changed" />
      <div className="rec-action-row" style={{ justifyContent: "flex-end" }}>
        {error && <span className="small" style={{ color: "var(--warn)", marginRight: "auto" }}>{error}</span>}
        <button className="btn" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn primary" disabled={busy || !value || problem !== null || !message.trim()} onClick={save}>{busy ? "Saving…" : "Change and send"}</button>
      </div>
    </div>
  );
}

export function Swatch({ id }: { id: string }) {
  const b = BANNER_BY_ID.get(id);
  const t = THEME_BY_ID.get(id);
  const bg = b ? `linear-gradient(120deg, ${b.colors[0]}, ${b.colors[1]})` : t ? `linear-gradient(120deg, ${t.bg} 0 45%, ${t.accent} 45% 75%, ${t.accent2} 75%)` : "var(--surface-2)";
  return <span className="inv-swatch" style={{ background: bg }} aria-hidden />;
}

/** A person's banners and themes, including ones taken away, with Give / Take away. */
export function InventoryEditor({ userId }: { userId: string }) {
  const [inv, setInv] = useState<AdminInventory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState("");
  const [showGone, setShowGone] = useState(false);
  useEffect(() => { void window.desktop.admin.inventory(userId).then(setInv).catch((e: Error) => setError(clean(e))); }, [userId]);
  const act = (f: () => Promise<AdminInventory>) => {
    setBusy(true); setError(null);
    void f().then(setInv).catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  if (error && !inv) return <div className="small" style={{ color: "var(--warn)" }}>{error}</div>;
  if (!inv) return <div className="faint small">Loading inventory…</div>;
  const owned = inv.items.filter((i) => !i.revokedAt);
  const gone = inv.items.filter((i) => i.revokedAt);
  const has = new Set(owned.map((i) => i.itemId));
  const options = [...BANNERS.map((b) => ({ id: b.id, label: `Banner: ${b.name} (${b.rarity})` })), ...THEMES.filter((t) => t.source !== "free").map((t) => ({ id: t.id, label: `Theme: ${t.name}` }))]
    .filter((o) => !has.has(o.id));
  const row = (i: InventoryEntry, taken: boolean) => (
    <li key={i.itemId} className={taken ? "gone" : ""}>
      <Swatch id={i.itemId} />
      <span className="inv-name">
        {i.name}{inv.bannerId === i.itemId || inv.themeId === i.itemId ? <span className="badge" style={{ marginLeft: 6 }}>In use</span> : null}
        <span className="faint tiny">{i.kind} · {i.source}{i.grantedBy ? ` · given by ${i.grantedBy}` : ""} · {timeAgo(i.grantedAt)}{taken ? ` · taken away ${timeAgo(i.revokedAt!)}${i.revokedBy ? ` by ${i.revokedBy}` : ""}` : ""}</span>
      </span>
      {inv.canManage && (taken
        ? <button className="btn" disabled={busy} onClick={() => act(() => window.desktop.admin.giveItem(userId, i.itemId))}>Give back</button>
        : <button className="btn" disabled={busy} onClick={() => act(() => window.desktop.admin.takeItem(userId, i.itemId))}>Take away</button>)}
    </li>
  );
  return (
    <div className="inv">
      <div className="rec-action-row" style={{ justifyContent: "space-between" }}>
        <span className="small">{inv.perksByRole
          ? <><b>Has everything</b> ({inv.catalogSize} banners and themes, plus VIP and Beta Tester) through their role, including anything added later. Items listed below are ones they own on their own.</>
          : <><b>{owned.length}</b> item{owned.length === 1 ? "" : "s"} ({owned.filter((i) => i.kind === "banner").length} banners, {owned.filter((i) => i.kind === "theme").length} themes). Free themes aren't listed.</>}</span>
        {inv.canManage && !inv.perksByRole && (
          <span className="rec-action-row">
            <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Item to give" style={{ maxWidth: 300 }}>
              <option value="">Give an item…</option>
              {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <button className="btn primary" disabled={busy || !pick} onClick={() => { const id = pick; setPick(""); act(() => window.desktop.admin.giveItem(userId, id)); }}>Give</button>
          </span>
        )}
      </div>
      {error && <div className="small" style={{ color: "var(--warn)" }}>{error}</div>}
      {owned.length ? <ul className="inv-list">{owned.map((i) => row(i, false))}</ul> : <div className="faint small">Nothing yet.</div>}
      {gone.length > 0 && <button className="btn" style={{ marginTop: 6 }} onClick={() => setShowGone((v) => !v)}>{showGone ? "Hide" : "Show"} taken away ({gone.length})</button>}
      {showGone && <ul className="inv-list">{gone.map((i) => row(i, true))}</ul>}
    </div>
  );
}
