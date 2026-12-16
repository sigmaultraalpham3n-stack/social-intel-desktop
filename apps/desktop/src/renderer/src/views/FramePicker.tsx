import { useState } from "react";
import { FRAMES, type FrameDef } from "@sid/shared";
import { Avatar, AvatarFrame } from "../components/Avatar";
import { displayName, useProfile } from "../lib/profile";
import { play } from "../lib/sound";

const RARITY_LABEL: Record<FrameDef["rarity"], string> = { common: "Common", rare: "Rare", epic: "Epic", legendary: "Legendary", special: "Exclusive" };
const STYLE_LABEL: Record<FrameDef["style"], string> = {
  halo: "Glowing halo", orbit: "Orbiting lights", flame: "Flames", sparkle: "Sparkles", ripple: "Ripples", gear: "Turning gear",
  glitch: "Glitch", aurora: "Aurora", crown: "Crown", circuit: "Circuit",
};

/** "Picture frame" tab of Edit profile: frames you own (click to wear), VIP / Beta exclusives, and the ones still to earn. */
export function FramePicker() {
  const { profile, act } = useProfile();
  const [msg, setMsg] = useState<string | null>(null);
  const [showLocked, setShowLocked] = useState(false);
  if (!profile) return null;
  const owned = new Set(profile.inventory.filter((i) => i.kind === "frame").map((i) => i.itemId));
  const mine = FRAMES.filter((f) => owned.has(f.id));
  const locked = FRAMES.filter((f) => !owned.has(f.id));
  const name = displayName(profile, null);
  const wear = async (id: string | null) => {
    setMsg(null);
    const err = await act({ action: "frame", id });
    if (err) setMsg(err);
    play(err ? "error" : "toggle");
  };
  return (
    <div className="banner-picker">
      <p className="muted small" style={{ marginTop: 0 }}>
        Animated frames go around your profile picture. Earn them with achievements; VIPs and Beta testers get their own exclusive ones.
      </p>
      {msg && <div className="profile-msg bad">{msg}</div>}
      <div className="banner-section-head"><b>Your frames</b><span className="faint tiny">{mine.length} of {FRAMES.length} · click one to wear it</span></div>
      <div className="frame-grid">
        <button className={`frame-tile${profile.frameId ? "" : " on"}`} onClick={() => void wear(null)}>
          <Avatar src={profile.avatar} name={name} size={56} />
          <span className="frame-label"><b>No frame</b></span>
        </button>
        {mine.map((f) => <Tile key={f.id} f={f} on={profile.frameId === f.id} onPick={() => void wear(f.id)} avatar={profile.avatar} name={name} />)}
      </div>
      <button className="btn" style={{ marginTop: 12 }} onClick={() => setShowLocked((v) => !v)}>{showLocked ? "Hide" : "Show"} frames still to earn ({locked.length})</button>
      {showLocked && <div className="frame-grid" style={{ marginTop: 10 }}>{locked.map((f) => <Tile key={f.id} f={f} locked avatar={profile.avatar} name={name} />)}</div>}
    </div>
  );
}

function Tile({ f, on = false, locked = false, onPick, avatar, name }: { f: FrameDef; on?: boolean; locked?: boolean; onPick?(): void; avatar: string | null; name: string }) {
  return (
    <button className={`frame-tile rarity-${f.rarity}${on ? " on" : ""}${locked ? " locked" : ""}`} disabled={locked} onClick={onPick}
      title={`${f.name} · ${RARITY_LABEL[f.rarity]} · ${STYLE_LABEL[f.style]}${locked ? ` · ${f.note}` : ""}`}>
      <AvatarFrame style={f.style} colors={f.colors} size={56}><Avatar src={avatar} name={name} size={56} /></AvatarFrame>
      <span className="frame-label"><b>{f.name}</b><i>{locked ? f.note : `${RARITY_LABEL[f.rarity]} · ${STYLE_LABEL[f.style]}`}</i></span>
      {on && <span className="banner-on">Wearing</span>}
      {f.exclusive && <span className={`banner-new frame-ex-${f.exclusive}`}>{f.exclusive === "vip" ? "VIP" : "BETA"}</span>}
    </button>
  );
}
