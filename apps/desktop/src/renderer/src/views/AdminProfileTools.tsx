import { useEffect, useState } from "react";
import { BANNER_BY_ID, BORDER_BY_ID, FRAME_BY_ID, TAG_BY_ID, THEME_BY_ID, HANDLE_MAX, USERNAME_MAX, handleProblem, usernameProblem } from "@sid/shared";
import { Paused } from "../lib/downtime";
import type { AdminInventory, InventoryEntry } from "@sid/validation";
import { Icon } from "../components/Icons";
import { timeAgo } from "../lib/format";
import { clean } from "./ViewersCard";
import { BULK_ITEMS, itemNote, type ItemKind } from "./BulkGive";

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
  const g = TAG_BY_ID.get(id);
  const r = BORDER_BY_ID.get(id) ?? FRAME_BY_ID.get(id);
  const bg = b ? `linear-gradient(120deg, ${b.colors[0]}, ${b.colors[1]})`
    : t ? `linear-gradient(120deg, ${t.bg} 0 45%, ${t.accent} 45% 75%, ${t.accent2} 75%)`
    : g ? g.color
    : r ? `conic-gradient(${r.colors.join(", ")}, ${r.colors[0]})`
    : "var(--surface-2)";
  return <span className={`inv-swatch${r ? " ring" : ""}${g ? " pill" : ""}`} style={{ background: bg }} aria-hidden />;
}

const KIND_WORD: Record<ItemKind, string> = { banner: "Banners", border: "Borders", frame: "Frames", tag: "Tags", theme: "Themes" };
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * A person's inventory as owners and co-owners see it: filter by kind or search, give many items at once (banners,
 * borders, tags, themes), take things away or give them back. The database checks and logs every change.
 */
export function InventoryEditor({ userId }: { userId: string }) {
  const [inv, setInv] = useState<AdminInventory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<ItemKind | "all">("all");
  const [q, setQ] = useState("");
  const [giving, setGiving] = useState(false);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [showGone, setShowGone] = useState(false);
  const load = () => window.desktop.admin.inventory(userId).then(setInv);
  useEffect(() => { void load().catch((e: Error) => setError(clean(e))); }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (f: () => Promise<AdminInventory>) => {
    setBusy(true); setError(null); setNote(null);
    void f().then(setInv).catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  if (error && !inv) return <div className="small" style={{ color: "var(--warn)" }}>{error}</div>;
  if (!inv) return <div className="faint small">Loading inventory…</div>;
  const f = q.trim().toLowerCase();
  const match = (k: string, name: string) => (kind === "all" || k === kind) && (!f || name.toLowerCase().includes(f));
  const owned = inv.items.filter((i) => !i.revokedAt);
  const gone = inv.items.filter((i) => i.revokedAt);
  const has = new Set(owned.map((i) => i.itemId));
  const count = (k: ItemKind) => owned.filter((i) => i.kind === k).length;
  const canGive = BULK_ITEMS.filter((i) => !has.has(i.id) && match(i.kind, i.name));
  const giveMany = () => {
    const ids = [...pick];
    setBusy(true); setError(null); setNote(null);
    void window.desktop.admin.bulkGive([userId], ids)
      .then((r) => { setNote(r.given ? `Gave ${plural(r.given, "item")}.` : "They already had those."); setPick(new Set()); setGiving(false); return load(); })
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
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
  const shownOwned = owned.filter((i) => match(i.kind, i.name));
  const shownGone = gone.filter((i) => match(i.kind, i.name));
  return (
    <div className="inv">
      <div className="small" style={{ marginBottom: 8 }}>{inv.perksByRole
        ? <><b>Has everything</b> ({inv.catalogSize} items, plus VIP and Beta Tester) through their role, including anything added later. Items listed below are ones they own on their own.</>
        : <><b>{owned.length}</b> item{owned.length === 1 ? "" : "s"}: {plural(count("banner"), "banner")}, {plural(count("border"), "border")}, {plural(count("frame"), "frame")}, {plural(count("tag"), "tag")}, {plural(count("theme"), "theme")}. Free themes aren't listed.</>}</div>
      <div className="rec-action-row inv-tools">
        <div className="chips">
          {(["all", "banner", "border", "frame", "tag", "theme"] as const).map((k) => (
            <button key={k} className={`chip${kind === k ? " on" : ""}`} onClick={() => setKind(k)}>{k === "all" ? "All" : KIND_WORD[k]}</button>
          ))}
        </div>
        <input className="people-filter" style={{ width: 180, margin: 0 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an item" aria-label="Find an item" />
        {inv.canManage && !inv.perksByRole && (
          <Paused feature="admin.inventory" inline>
            <button className={`btn${giving ? "" : " primary"}`} onClick={() => { setGiving((v) => !v); setPick(new Set()); }}><Icon name="plus" size={14} />{giving ? "Close" : "Give items"}</button>
          </Paused>
        )}
      </div>
      {giving && (
        <div className="inv-give">
          <div className="faint small">Tick what to give ({canGive.length} they don't have{kind !== "all" || f ? " match" : ""}).</div>
          <ul className="bulk-list" aria-label="Items to give">
            {canGive.map((i) => (
              <li key={i.id}><label>
                <input type="checkbox" checked={pick.has(i.id)} onChange={() => setPick((s) => { const n = new Set(s); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; })} />
                <Swatch id={i.id} />
                <span className="bulk-label"><b>{i.name}</b><span className="faint tiny">{itemNote(i)}</span></span>
              </label></li>
            ))}
            {!canGive.length && <li className="faint small">Nothing left to give here.</li>}
          </ul>
          <div className="rec-action-row" style={{ justifyContent: "flex-end" }}>
            <button className="btn" disabled={!canGive.length} onClick={() => setPick(new Set(canGive.map((i) => i.id)))}>Select all shown</button>
            <button className="btn primary" disabled={busy || !pick.size} onClick={giveMany}>{busy ? "Giving…" : `Give ${plural(pick.size, "item")}`}</button>
          </div>
        </div>
      )}
      {error && <div className="small" style={{ color: "var(--warn)" }}>{error}</div>}
      {note && <div className="small" style={{ color: "var(--good)" }}>{note}</div>}
      {shownOwned.length ? <ul className="inv-list">{shownOwned.map((i) => row(i, false))}</ul> : <div className="faint small">{owned.length ? "Nothing matches." : "Nothing yet."}</div>}
      {shownGone.length > 0 && <button className="btn" style={{ marginTop: 6 }} onClick={() => setShowGone((v) => !v)}>{showGone ? "Hide" : "Show"} taken away ({shownGone.length})</button>}
      {showGone && <ul className="inv-list">{shownGone.map((i) => row(i, true))}</ul>}
    </div>
  );
}
