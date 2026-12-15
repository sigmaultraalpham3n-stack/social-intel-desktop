import { useMemo, useState } from "react";
import { DOWNTIME_ALL, DOWNTIME_BY_ID, DOWNTIME_FEATURES, type DowntimeArea, type DowntimeFeature, type DowntimePause } from "@sid/shared";
import { Card, Empty } from "../components/ui";
import { Icon } from "../components/Icons";
import { useDowntime } from "../lib/downtime";
import { useIsAdmin } from "../lib/role";
import { timeAgo } from "../lib/format";
import { play } from "../lib/sound";
import { clean } from "../lib/errors";

const AREAS: DowntimeArea[] = ["Whole app", "Account linking", "Start", "Discover", "Analyze", "Personal", "Profile", "System", "Admin"];
type Show = "all" | "paused";

/**
 * Downtime menu (owner and co-owners only). Every page and feature in the app has its own switch. Pausing one covers it
 * for everyone with "being fixed" and your note, right away and without an app update; bringing it back removes the
 * cover. Every pause, note change and un-pause is kept in Records > Downtime.
 */
export function DowntimeView() {
  const isAdmin = useIsAdmin();
  const { paused, refresh } = useDowntime();
  const [q, setQ] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [error, setError] = useState<string | null>(null);

  const f = q.trim().toLowerCase();
  const groups = useMemo(() => {
    // Pauses made by a newer copy of the app (an id this copy doesn't know) still show, so they can be brought back.
    const unknown: DowntimeFeature[] = [...paused.keys()].filter((id) => !DOWNTIME_BY_ID.has(id))
      .map((id) => ({ id, label: id, area: "System", what: "A feature from a newer version of the app" }));
    const all = [...DOWNTIME_FEATURES, ...unknown];
    return AREAS.map((area) => ({
      area,
      items: all.filter((x) => x.area === area
        && (show === "all" || paused.has(x.id))
        && (!f || `${x.label} ${x.what} ${x.id}`.toLowerCase().includes(f))),
    })).filter((g) => g.items.length > 0);
  }, [paused, show, f]);

  if (!isAdmin) return <Card span={12}><Empty>Downtime is only for the owner and co-owners.</Empty></Card>;

  const set = async (x: DowntimeFeature, on: boolean, note?: string) => {
    setError(null);
    try {
      const s = await window.desktop.downtime.set(x.id, on, note, x.label);
      refresh(s);
      play(on ? "alert" : "success");
      return true;
    } catch (e) {
      setError(clean(e as Error));
      play("error");
      return false;
    }
  };

  return (
    <div className="grid">
      <Card span={12} title="Downtime" icon="downtime"
        sub="Pause any page or feature while it's being fixed. It's covered for everyone right away with a &quot;being fixed&quot; message and your note: no app update needed. You and co-owners can still open it with &quot;Open anyway&quot; to check your fix. Every pause is kept in Records > Downtime."
        right={<div className="seg" role="tablist">
          <button className={show === "all" ? "on" : ""} onClick={() => setShow("all")}>Everything</button>
          <button className={show === "paused" ? "on" : ""} onClick={() => setShow("paused")}>Paused now{paused.size ? ` (${paused.size})` : ""}</button>
        </div>}>
        <div className="dt-toolbar">
          <input className="people-filter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a page or feature…" aria-label="Find a page or feature" />
          <span className="faint small">{paused.size ? `${paused.size} paused right now` : "Nothing is paused. Everything is working for everyone."}</span>
        </div>
        {error && <p className="small error" style={{ margin: "8px 0 0" }}>{error}</p>}
        {groups.length === 0 && <Empty height={80}>{show === "paused" ? "Nothing is paused right now." : "Nothing matches that search."}</Empty>}
        {groups.map((g) => (
          <div key={g.area} className="dt-group">
            <div className="dt-group-label">{g.area}</div>
            {g.items.map((x) => <Row key={x.id} x={x} pause={paused.get(x.id) ?? null} coveredBy={coveredBy(x, paused)} onSet={set} />)}
          </div>
        ))}
      </Card>
    </div>
  );
}

/** A bigger pause that already covers this feature (its page or the whole app), for a hint on the row. */
function coveredBy(x: DowntimeFeature, paused: ReadonlyMap<string, DowntimePause>): string | null {
  if (paused.has(x.id) || x.id === DOWNTIME_ALL) return null;
  if (x.page && paused.has(x.page)) return DOWNTIME_BY_ID.get(x.page)?.label ?? x.page;
  if (paused.has(DOWNTIME_ALL)) return "Whole app";
  return null;
}

function Row({ x, pause, coveredBy, onSet }: {
  x: DowntimeFeature; pause: DowntimePause | null; coveredBy: string | null; onSet(x: DowntimeFeature, on: boolean, note?: string): Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(pause?.note ?? "");
  const [busy, setBusy] = useState(false);
  const go = async (on: boolean, n?: string) => {
    setBusy(true);
    const ok = await onSet(x, on, n);
    setBusy(false);
    if (ok) { setOpen(false); if (!on) setNote(""); }
  };
  const whole = x.id === DOWNTIME_ALL;
  return (
    <div className={`dt-row${pause ? " paused" : ""}${whole ? " whole" : ""}`}>
      <div className="dt-main">
        <div className="dt-name">
          {pause && <span className="badge dt-badge"><Icon name="downtime" size={11} />Paused</span>}
          <b>{x.label}</b>
          {coveredBy && <span className="faint tiny">· covered by {coveredBy}</span>}
        </div>
        <div className="faint small">{x.what}</div>
        {pause && <div className="faint tiny">Paused {timeAgo(pause.since)}{pause.by ? ` by ${pause.by}` : ""}</div>}
      </div>
      <div className="dt-actions">
        {pause ? (
          <>
            <button className="btn" disabled={busy} onClick={() => setOpen((o) => !o)}>{open ? "Cancel" : "Edit note"}</button>
            <button className="btn primary" disabled={busy} onClick={() => void go(false)}>{busy ? "Working…" : "Bring back"}</button>
          </>
        ) : (
          <button className={`btn${whole ? " danger" : ""}`} disabled={busy} onClick={() => setOpen((o) => !o)}>{open ? "Cancel" : whole ? "Pause everything" : "Pause"}</button>
        )}
      </div>
      {pause?.note && !open && <p className="downtime-note dt-note">{pause.note}</p>}
      {open && (
        <form className="dt-form" onSubmit={(e) => { e.preventDefault(); void go(true, note.trim()); }}>
          <textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} autoFocus
            placeholder="Optional note shown under &quot;being fixed&quot;, e.g. Google sign-in is down, back tonight." aria-label="Note for everyone" />
          <div className="dt-form-foot">
            <span className="faint tiny">{note.length} / 500 · everyone sees this note</span>
            <button className={`btn ${whole ? "danger" : "primary"}`} disabled={busy}>{busy ? "Saving…" : pause ? "Save note" : whole ? "Pause the whole app now" : "Pause now"}</button>
          </div>
        </form>
      )}
    </div>
  );
}
