import { useEffect, useRef, useState } from "react";
import { BANNER_CROP, CropModal, checkImageFile } from "../components/Cropper";
import { Paused } from "../lib/downtime";
import { BANNERS, BANNER_BY_ID, DROP_DAYS, DROP_SIZE, type BannerDef } from "@sid/shared";
import { BannerArt } from "../components/Banner";
import { useProfile } from "../lib/profile";
import { play } from "../lib/sound";

const RARITY_LABEL: Record<BannerDef["rarity"], string> = { common: "Common", rare: "Rare", epic: "Epic", legendary: "Legendary", special: "Special" };

/** "2 d 5 h", "3 h 12 min", "4 min". */
export function untilText(iso: string, now = Date.now()): string {
  const ms = Math.max(0, new Date(iso).getTime() - now);
  const m = Math.floor(ms / 60_000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d) return `${d} d ${h % 24} h`;
  if (h) return `${h} h ${m % 60} min`;
  return `${Math.max(1, m)} min`;
}

/** Banner tab of "Edit profile": this period's free drop, the banners you own (click to wear) and the ones still to find. */
export function BannerPicker() {
  const { profile, act } = useProfile();
  const [msg, setMsg] = useState<string | null>(null);
  const [showLocked, setShowLocked] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60_000); return () => clearInterval(t); }, []);
  if (!profile) return null;
  const owned = new Set(profile.inventory.filter((i) => i.kind === "banner").map((i) => i.itemId));
  const mine = BANNERS.filter((b) => owned.has(b.id));
  const locked = BANNERS.filter((b) => !owned.has(b.id));
  const drop = profile.drop.bannerIds.map((id) => BANNER_BY_ID.get(id)).filter((b): b is BannerDef => Boolean(b));
  const wear = async (id: string | null) => {
    setMsg(null);
    const err = await act({ action: "banner", id });
    if (err) setMsg(err);
    play(err ? "error" : "toggle");
  };
  return (
    <div className="banner-picker">
      <Paused feature="profile.photo-banner" compact><PhotoBanner /></Paused>
      <section className="banner-drop">
        <div className="banner-drop-head">
          <b>This drop: {DROP_SIZE} free banners</b>
          <span className="faint tiny">{profile.drop.nextAt ? `Next drop in ${untilText(profile.drop.nextAt)}` : ""} · every {DROP_DAYS} days, random for each person, never the same as last time</span>
        </div>
        <div className="banner-row">
          {drop.map((b) => <Tile key={b.id} b={b} on={profile.bannerId === b.id} onPick={() => void wear(b.id)} fresh />)}
          {!drop.length && <span className="faint small">Your drop shows here after the backend update.</span>}
        </div>
      </section>
      {msg && <div className="profile-msg bad">{msg}</div>}
      <div className="banner-section-head"><b>Your banners</b><span className="faint tiny">{mine.length} of {BANNERS.length} · click one to wear it</span></div>
      <div className="banner-grid">
        <button className={`banner-tile none${profile.bannerId || profile.customBannerOn ? "" : " on"}`} onClick={() => void wear(null)}><span>No banner</span></button>
        {mine.map((b) => <Tile key={b.id} b={b} on={profile.bannerId === b.id} onPick={() => void wear(b.id)} />)}
      </div>
      <button className="btn" style={{ marginTop: 12 }} onClick={() => setShowLocked((v) => !v)}>{showLocked ? "Hide" : "Show"} banners still to find ({locked.length})</button>
      {showLocked && (
        <div className="banner-grid" style={{ marginTop: 10 }}>
          {locked.map((b) => <Tile key={b.id} b={b} locked />)}
        </div>
      )}
    </div>
  );
}

function Tile({ b, on = false, locked = false, fresh = false, onPick }: { b: BannerDef; on?: boolean; locked?: boolean; fresh?: boolean; onPick?(): void }) {
  const how = b.source === "drop" ? "Comes in the free drops" : b.note ?? "";
  return (
    <button className={`banner-tile rarity-${b.rarity}${on ? " on" : ""}${locked ? " locked" : ""}`} disabled={locked} onClick={onPick}
      title={`${b.name} · ${RARITY_LABEL[b.rarity]}${locked ? ` · ${how}` : ""}`}>
      <BannerArt banner={b} />
      <span className="banner-tile-label"><b>{b.name}</b><i>{locked ? how : RARITY_LABEL[b.rarity]}</i></span>
      {fresh && <span className="banner-new">NEW</span>}
      {on && <span className="banner-on">Wearing</span>}
    </button>
  );
}

/** VIP: use your own photo as your banner. Pick a photo, then drag and zoom it into the strip, like TikTok. */
function PhotoBanner() {
  const { profile, act } = useProfile();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (!profile) return null;
  const vip = profile.isVip;
  const send = async (mode: "wear" | "off" | "remove") => {
    setMsg(null);
    const err = await act({ action: "custom-banner", mode });
    if (err) setMsg(err);
    play(err ? "error" : "toggle");
  };
  const pick = (f: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!f) return;
    const problem = checkImageFile(f);
    if (problem) { setMsg(problem); play("error"); return; }
    setMsg(null); setFile(f);
  };
  return (
    <section className={`photo-banner${vip ? "" : " locked"}`}>
      <div className="banner-drop-head">
        <b>Your photo as your banner <span className="ptag ptag-vip">VIP</span></b>
        <span className="faint tiny">{vip ? "Pick any photo, then drag and zoom it into place." : "VIP members can use any photo of their own as their banner."}</span>
      </div>
      <div className="photo-banner-row">
        <button className={`photo-banner-preview${profile.customBannerOn ? " on" : ""}`} disabled={!vip || !profile.customBanner}
          onClick={() => void send(profile.customBannerOn ? "off" : "wear")} title={profile.customBannerOn ? "Wearing. Click to take it off." : "Click to wear it"}>
          {profile.customBanner ? <img src={profile.customBanner} alt="" /> : <span className="faint small">{vip ? "No photo yet" : "VIP perk"}</span>}
          {profile.customBannerOn && <span className="banner-on">Wearing</span>}
        </button>
        {vip && (
          <span className="photo-banner-actions">
            <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden onChange={(e) => pick(e.target.files?.[0])} />
            <button className="btn primary" onClick={() => input.current?.click()}>{profile.customBanner ? "Change photo" : "Pick a photo"}</button>
            {profile.customBanner && <button className="btn" onClick={() => void send("remove")}>Remove</button>}
          </span>
        )}
      </div>
      {msg && <div className="profile-msg bad">{msg}</div>}
      {file && (
        <CropModal file={file} spec={BANNER_CROP} onClose={() => setFile(null)}
          onSave={async (data) => { const e = await act({ action: "custom-banner", mode: "upload", data }); play(e ? "error" : "success"); return e; }} />
      )}
    </section>
  );
}
