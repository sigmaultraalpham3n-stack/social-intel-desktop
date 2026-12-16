import { useMemo, useState } from "react";
import { BANNERS, BORDERS, FRAMES, TAGS, THEMES } from "@sid/shared";
import type { BulkGiveResult, PersonRecord } from "@sid/validation";
import { Empty } from "../components/ui";
import { Icon } from "../components/Icons";
import { clean } from "./ViewersCard";
import { PersonMarks } from "./RecordsView";
import { Swatch } from "./AdminProfileTools";

/**
 * Records > Give items: pick many people (or everyone, VIP, beta, a search) and many banners, borders, tags and themes, then give them
 * all in one go. The owner and co-owners aren't pickable: they already have everything through their role. The
 * database checks the permission for every person again and logs one line per person.
 */
type PeopleFilter = "all" | "vip" | "beta" | "new";
export type ItemKind = "banner" | "border" | "frame" | "tag" | "theme";
type Group = "all" | ItemKind;

/** source: where it normally comes from (drop, reward, special, paid...). */
export interface BulkItem { id: string; name: string; kind: ItemKind; rarity: string; source: string }
export const BULK_ITEMS: BulkItem[] = [
  ...BANNERS.map((b) => ({ id: b.id, name: b.name, kind: "banner" as const, rarity: b.rarity, source: b.source })),
  ...BORDERS.map((b) => ({ id: b.id, name: b.name, kind: "border" as const, rarity: b.rarity, source: b.source })),
  ...FRAMES.map((f) => ({ id: f.id, name: f.name, kind: "frame" as const, rarity: f.rarity, source: f.exclusive ? `${f.exclusive.toUpperCase()} only` : f.source })),
  ...TAGS.map((t) => ({ id: t.id, name: t.name, kind: "tag" as const, rarity: t.rarity, source: t.source })),
  ...THEMES.filter((t) => t.source !== "free").map((t) => ({ id: t.id, name: t.name, kind: "theme" as const, rarity: "theme", source: t.source })),
];
/** e.g. "drop banner · rare", "reward tag · epic", "theme". */
export const itemNote = (i: BulkItem) => (i.kind === "theme" ? "theme" : `${i.source} ${i.kind} · ${i.rarity}`);

/** Who can get items in bulk: members only (owner and co-owners have everything; waiting logins have no inventory). */
export const bulkEligible = (p: PersonRecord) => p.role === "member" && p.canManage && !p.perksByRole;

/** Words for the result, e.g. "Gave 46 items to 23 people. 4 they already had." */
export function describeBulk(r: BulkGiveResult): string {
  const s = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
  const parts = [r.given ? `Gave ${s(r.given, "item", "items")} to ${s(r.people, "person", "people")}.` : "Nobody needed anything new."];
  if (r.alreadyHad) parts.push(`${s(r.alreadyHad, "item was", "items were")} already theirs.`);
  if (r.skipped.length) parts.push(`Skipped ${s(r.skipped.length, "person", "people")} (the owner's account is locked, and the owner and co-owners already have everything).`);
  return parts.join(" ");
}

export function BulkGive({ people, onDone }: { people: PersonRecord[]; onDone(): void }) {
  const [pf, setPf] = useState<PeopleFilter>("all");
  const [q, setQ] = useState("");
  const [who, setWho] = useState<Set<string>>(new Set());
  const [group, setGroup] = useState<Group>("all");
  const [iq, setIq] = useState("");
  const [what, setWhat] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const eligible = useMemo(() => people.filter(bulkEligible), [people]);
  const admins = people.filter((p) => p.perksByRole).length;
  const [week] = useState(() => Date.now() - 7 * 86_400_000);
  const f = q.trim().toLowerCase();
  const shownPeople = eligible.filter((p) => {
    if (pf === "vip" && !p.isVip) return false;
    if (pf === "beta" && !p.isBeta) return false;
    if (pf === "new" && !(new Date(p.approvedAt ?? p.joinedAt).getTime() >= week)) return false;
    return !f || [p.email, p.name ?? "", p.handle ? `@${p.handle}` : "", ...p.usernames].some((x) => x.toLowerCase().includes(f));
  });
  const fi = iq.trim().toLowerCase();
  const shownItems = BULK_ITEMS.filter((i) => (group === "all" || i.kind === group) && (!fi || i.name.toLowerCase().includes(fi)));

  const toggle = (set: Set<string>, id: string, put: (s: Set<string>) => void) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id); else n.add(id);
    put(n); setConfirm(false); setDone(null);
  };
  const addAll = (set: Set<string>, ids: string[], put: (s: Set<string>) => void) => { put(new Set([...set, ...ids])); setConfirm(false); setDone(null); };
  const give = () => {
    setBusy(true); setError(null);
    void window.desktop.admin.bulkGive([...who], [...what])
      .then((r) => { setDone(describeBulk(r)); setConfirm(false); setWho(new Set()); setWhat(new Set()); onDone(); })
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };

  if (!eligible.length) return <Empty height={80}>Nobody to give items to yet. Members show up here once they have access.</Empty>;

  return (
    <div className="bulk">
      <p className="faint small" style={{ marginTop: 0 }}>
        Pick people and items, then give them all at once. Each person's history in Records shows what they got.
        {admins > 0 && ` The owner and co-owners aren't listed: they already have every banner, border, tag, theme, VIP and Beta Tester perk.`}
      </p>
      <div className="bulk-cols">
        <section className="bulk-col">
          <div className="bulk-head"><b>1. People</b><span className="faint small">{who.size} of {eligible.length} picked</span></div>
          <div className="chips">
            {(["all", "vip", "beta", "new"] as const).map((k) => (
              <button key={k} className={`chip${pf === k ? " on" : ""}`} onClick={() => setPf(k)}>
                {{ all: "Everyone", vip: "VIP", beta: "Beta testers", new: "Joined this week" }[k]}
              </button>
            ))}
          </div>
          <input className="people-filter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find by display name, @ or email" aria-label="Find people" />
          <div className="rec-action-row">
            <button className="btn" onClick={() => addAll(who, shownPeople.map((p) => p.userId), setWho)}>Select all shown ({shownPeople.length})</button>
            <button className="btn" disabled={!who.size} onClick={() => { setWho(new Set()); setConfirm(false); }}>Clear</button>
          </div>
          <ul className="bulk-list" aria-label="People">
            {shownPeople.map((p) => (
              <li key={p.userId}>
                <label>
                  <input type="checkbox" checked={who.has(p.userId)} onChange={() => toggle(who, p.userId, setWho)} />
                  <span className="bulk-label"><b>{p.username ?? p.name ?? p.email.replace(/@.*/, "")}</b><PersonMarks vipPending={false} isVip={p.isVip} isBeta={p.isBeta} strikes={0} /><span className="faint tiny" title={p.email}>{p.handle ? `@${p.handle}` : p.email}</span></span>
                </label>
              </li>
            ))}
            {!shownPeople.length && <li className="faint small">Nobody matches.</li>}
          </ul>
        </section>
        <section className="bulk-col">
          <div className="bulk-head"><b>2. Items</b><span className="faint small">{what.size} picked</span></div>
          <div className="chips">
            {(["all", "banner", "border", "frame", "tag", "theme"] as const).map((k) => (
              <button key={k} className={`chip${group === k ? " on" : ""}`} onClick={() => setGroup(k)}>
                {{ all: "All", banner: "Banners", border: "Borders", frame: "Frames", tag: "Tags", theme: "Themes" }[k]}
              </button>
            ))}
          </div>
          <input className="people-filter" value={iq} onChange={(e) => setIq(e.target.value)} placeholder="Find an item" aria-label="Find items" />
          <div className="rec-action-row">
            <button className="btn" onClick={() => addAll(what, shownItems.map((i) => i.id), setWhat)}>Select all shown ({shownItems.length})</button>
            <button className="btn" disabled={!what.size} onClick={() => { setWhat(new Set()); setConfirm(false); }}>Clear</button>
          </div>
          <ul className="bulk-list" aria-label="Items">
            {shownItems.map((i) => (
              <li key={i.id}>
                <label>
                  <input type="checkbox" checked={what.has(i.id)} onChange={() => toggle(what, i.id, setWhat)} />
                  <Swatch id={i.id} />
                  <span className="bulk-label"><b>{i.name}</b><span className="faint tiny">{itemNote(i)}</span></span>
                </label>
              </li>
            ))}
            {!shownItems.length && <li className="faint small">Nothing matches.</li>}
          </ul>
        </section>
      </div>
      <div className="bulk-bar">
        {error && <span className="small" style={{ color: "var(--warn)" }}>{error}</span>}
        {done && <span className="small" style={{ color: "var(--good)" }}>{done}</span>}
        <span style={{ marginLeft: "auto" }} />
        {confirm ? (
          <>
            <span className="small">Give <b>{what.size}</b> item{what.size === 1 ? "" : "s"} to <b>{who.size}</b> {who.size === 1 ? "person" : "people"}? Items they already have are left alone.</span>
            <button className="btn" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
            <button className="btn primary" disabled={busy} onClick={give}>{busy ? "Giving…" : "Yes, give them"}</button>
          </>
        ) : (
          <button className="btn primary" disabled={!who.size || !what.size} onClick={() => { setConfirm(true); setDone(null); }}>
            <Icon name="gift" size={14} />Give {what.size || ""} item{what.size === 1 ? "" : "s"} to {who.size || ""} {who.size === 1 ? "person" : "people"}
          </button>
        )}
      </div>
    </div>
  );
}
