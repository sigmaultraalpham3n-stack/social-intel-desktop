import { useEffect, useState } from "react";
import { BORDERS, BORDER_BY_ID, BORDER_DROP_DAYS, BORDER_DROP_SIZE, type BorderDef } from "@sid/shared";
import { BorderFrame } from "../components/BorderFrame";
import { useProfile } from "../lib/profile";
import { play } from "../lib/sound";
import { untilText } from "./BannerPicker";

const RARITY_LABEL: Record<BorderDef["rarity"], string> = { common: "Common", rare: "Rare", epic: "Epic", legendary: "Legendary", special: "Special" };
const STYLE_LABEL: Record<BorderDef["style"], string> = { spin: "Spinning", pulse: "Pulsing glow", shimmer: "Shimmer", dash: "Marching", neon: "Neon flicker", rainbow: "Colour shift", breathe: "Breathing", comet: "Comet" };

/** Border tab of "Edit profile": this week's 4 free borders, the ones you own (click to wear) and the ones still to find. */
export function BorderPicker() {
  const { profile, act } = useProfile();
  const [msg, setMsg] = useState<string | null>(null);
  const [showLocked, setShowLocked] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60_000); return () => clearInterval(t); }, []);
  if (!profile) return null;
  const owned = new Set(profile.inventory.filter((i) => i.kind === "border").map((i) => i.itemId));
  const mine = BORDERS.filter((b) => owned.has(b.id));
  const locked = BORDERS.filter((b) => !owned.has(b.id));
  const drop = (profile.borderDrop?.borderIds ?? []).map((id) => BORDER_BY_ID.get(id)).filter((b): b is BorderDef => Boolean(b));
  const wear = async (id: string | null) => {
    setMsg(null);
    const err = await act({ action: "border", id });
    if (err) setMsg(err);
    play(err ? "error" : "toggle");
  };
  return (
    <div className="banner-picker">
      <section className="banner-drop">
        <div className="banner-drop-head">
          <b>This week: {BORDER_DROP_SIZE} free borders</b>
          <span className="faint tiny">{profile.borderDrop?.nextAt ? `Next drop in ${untilText(profile.borderDrop.nextAt)}` : ""} · every {BORDER_DROP_DAYS} days (Mondays), random for each person, never last week's</span>
        </div>
        <div className="border-row">
          {drop.map((b) => <Tile key={b.id} b={b} on={profile.borderId === b.id} onPick={() => void wear(b.id)} fresh />)}
          {!drop.length && <span className="faint small">Your border drop shows here after the backend update.</span>}
        </div>
      </section>
      {msg && <div className="profile-msg bad">{msg}</div>}
      <div className="banner-section-head"><b>Your borders</b><span className="faint tiny">{mine.length} of {BORDERS.length} · click one to wear it</span></div>
      <div className="border-grid">
        <button className={`border-tile none${profile.borderId ? "" : " on"}`} onClick={() => void wear(null)}><span>No border</span></button>
        {mine.map((b) => <Tile key={b.id} b={b} on={profile.borderId === b.id} onPick={() => void wear(b.id)} />)}
      </div>
      <button className="btn" style={{ marginTop: 12 }} onClick={() => setShowLocked((v) => !v)}>{showLocked ? "Hide" : "Show"} borders still to find ({locked.length})</button>
      {showLocked && <div className="border-grid" style={{ marginTop: 10 }}>{locked.map((b) => <Tile key={b.id} b={b} locked />)}</div>}
    </div>
  );
}

function Tile({ b, on = false, locked = false, fresh = false, onPick }: { b: BorderDef; on?: boolean; locked?: boolean; fresh?: boolean; onPick?(): void }) {
  return (
    <button className={`border-tile rarity-${b.rarity}${on ? " on" : ""}${locked ? " locked" : ""}`} disabled={locked} onClick={onPick}
      title={`${b.name} · ${RARITY_LABEL[b.rarity]} · ${STYLE_LABEL[b.style]}${locked ? ` · ${b.source === "reward" ? b.note : "comes in the weekly drops"}` : ""}`}>
      <BorderFrame border={b} />
      <span className="banner-tile-label"><b>{b.name}</b><i>{locked ? (b.source === "reward" ? b.note : "Weekly drop") : `${RARITY_LABEL[b.rarity]} · ${STYLE_LABEL[b.style]}`}</i></span>
      {fresh && <span className="banner-new">NEW</span>}
      {on && <span className="banner-on">Wearing</span>}
    </button>
  );
}
