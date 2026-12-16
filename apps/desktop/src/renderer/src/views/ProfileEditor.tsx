import { useRef, useState, type ReactNode } from "react";
import { HANDLE_CHANGE_DAYS, HANDLE_MAX, USERNAME_CHANGE_DAYS, USERNAME_MAX, handleProblem, usernameProblem } from "@sid/shared";
import { Modal } from "../components/Overlays";
import { Avatar } from "../components/Avatar";
import { Icon } from "../components/Icons";
import { displayName, useProfile } from "../lib/profile";
import { AVATAR_CROP, CropModal, checkImageFile } from "../components/Cropper";
import { play } from "../lib/sound";
import { Paused, useDowntime } from "../lib/downtime";

export type EditorTab = "name" | "handle" | "frame" | "picture" | "banner" | "border" | "tags";
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "long", day: "numeric" });

/**
 * "Edit profile" on the Lifetime page: display name, @ handle, profile picture and (with the banner system) banner.
 * `extraTabs` lets the banner picker plug in without this file knowing about banners.
 */
export function ProfileEditor({ email, onClose, start = "name", extraTabs = [] }: {
  email: string | null; onClose(): void; start?: EditorTab; extraTabs?: { id: EditorTab; label: string; render(): ReactNode }[];
}) {
  const { profile } = useProfile();
  const [tab, setTab] = useState<EditorTab>(start);
  const tabs: { id: EditorTab; label: string }[] = [{ id: "name", label: "Display name" }, { id: "handle", label: "@ handle" }, { id: "picture", label: "Picture" }, ...extraTabs.map(({ id, label }) => ({ id, label }))];
  return (
    <Modal title="Edit profile" icon="lifetime" onClose={onClose} wide>
      {profile === null ? (
        <p className="muted small">Profiles need the latest backend update. Once it's deployed you can pick a display name, a picture and a banner here.</p>
      ) : profile === undefined ? <p className="muted small">Loading…</p> : (
        <>
          <div className="seg profile-tabs" role="tablist">
            {tabs.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>{t.label}</button>)}
          </div>
          {tab === "name" && <Paused feature="profile.username" compact><UsernameForm email={email} /></Paused>}
          {tab === "handle" && <HandleForm />}
          {tab === "picture" && <Paused feature="profile.picture" compact><PictureForm email={email} /></Paused>}
          {extraTabs.find((t) => t.id === tab)?.render()}
        </>
      )}
    </Modal>
  );
}

function UsernameForm({ email }: { email: string | null }) {
  const { profile, act } = useProfile();
  const [name, setName] = useState(profile?.username ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!profile) return null;
  const problem = name.trim() ? usernameProblem(name) : null;
  const waitUntil = profile.nextUsernameChangeAt && new Date(profile.nextUsernameChangeAt) > new Date() ? profile.nextUsernameChangeAt : null;
  const unchanged = name.trim() === (profile.username ?? "");
  const save = async () => {
    setBusy(true); setMsg(null);
    const err = await act({ action: "username", name: name.trim() });
    setBusy(false);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: "Saved. That's your display name now." });
    play(err ? "error" : "success");
  };
  return (
    <div className="profile-form">
      <p className="muted small" style={{ marginTop: 0 }}>
        Your display name is the big name on your Lifetime profile. Up to {USERNAME_MAX} characters: letters, numbers and . - _ only. Anyone can share a display name. Your @ handle (Settings, Account, or the @ handle tab here) is the one that's only yours.{" "}
        {profile.isVip ? "As a VIP you can change it any time." : `After your first pick you can change it once every ${USERNAME_CHANGE_DAYS} days (VIP: any time).`}
      </p>
      <div className="profile-row">
        <input value={name} maxLength={USERNAME_MAX} placeholder={displayName(null, email)} onChange={(e) => { setName(e.target.value.replace(/\s/g, "")); setMsg(null); }}
          onKeyDown={(e) => { if (e.key === "Enter" && !problem && !unchanged && !waitUntil) void save(); }} aria-label="Display name" style={{ width: 220 }} />
        <span className="faint tiny">{name.length}/{USERNAME_MAX}</span>
        <button className="btn primary" disabled={busy || !name.trim() || Boolean(problem) || unchanged || Boolean(waitUntil)} onClick={() => void save()}>
          {busy ? "Saving…" : profile.username ? "Change display name" : "Save display name"}
        </button>
      </div>
      {problem && <div className="profile-msg bad">{problem}</div>}
      {waitUntil && <div className="profile-msg">You can change your display name again on {fmtDate(waitUntil)}.</div>}
      {msg && <div className={`profile-msg ${msg.ok ? "good" : "bad"}`}>{msg.text}</div>}
    </div>
  );
}

function PictureForm({ email }: { email: string | null }) {
  const { profile, act } = useProfile();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!profile) return null;
  return (
    <div className="profile-form profile-picture">
      <PictureButton email={email} size={112} onDone={(t) => setMsg({ ok: true, text: t })} />
      <div>
        <p className="muted small" style={{ marginTop: 0 }}>Click your picture or Change photo, pick any photo on your PC, then drag and zoom it into the circle.</p>
        <span className="profile-row">
          <PictureButton email={email} label="Change photo" onDone={(t) => setMsg({ ok: true, text: t })} />
          {profile.avatar && <button className="btn" onClick={() => void act({ action: "avatar", data: null }).then((err) => setMsg(err ? { ok: false, text: err } : { ok: true, text: "Picture removed." }))}>Remove</button>}
        </span>
        {msg && <div className={`profile-msg ${msg.ok ? "good" : "bad"}`}>{msg.text}</div>}
      </div>
    </div>
  );
}

/**
 * TikTok-style picture change: the avatar itself (or a "Change photo" button) opens the file picker, then the crop
 * circle. Used on Lifetime, in Edit profile and in Settings.
 */
export function PictureButton({ email, size, label, onDone }: { email: string | null; size?: number; label?: string; onDone?(text: string): void }) {
  const { profile, act } = useProfile();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { paused } = useDowntime();
  if (!profile) return null;
  const off = paused.has("profile.picture") || paused.has("all");
  const pick = (f: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!f) return;
    const problem = checkImageFile(f);
    if (problem) { setErr(problem); play("error"); return; }
    setErr(null); setFile(f);
  };
  return (
    <>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {label
        ? <button className="btn primary" disabled={off} title={off ? "Being fixed: back soon" : undefined} onClick={() => input.current?.click()}><Icon name="download" size={14} />{label}</button>
        : <button className="avatar-btn avatar-change" disabled={off} onClick={() => input.current?.click()} title={off ? "Being fixed: back soon" : "Change your picture"}>
            <Avatar src={profile.avatar} name={displayName(profile, email)} size={size ?? 52} frame={profile.frameId} />
            {!off && <span className="avatar-cam" aria-hidden><Icon name="plus" size={Math.max(10, Math.round((size ?? 52) / 5))} /></span>}
          </button>}
      {err && <span className="profile-msg bad">{err}</span>}
      {file && (
        <CropModal file={file} spec={AVATAR_CROP} onClose={() => setFile(null)}
          onSave={async (data) => {
            const e = await act({ action: "avatar", data });
            play(e ? "error" : "success");
            if (!e) onDone?.("Saved. Looking good!");
            return e;
          }} />
      )}
    </>
  );
}

/** Settings > Account: the person's unique @ handle. Changed once every 30 days (the automatic one can be changed once straight away). */
export function HandleForm() {
  const { profile, act } = useProfile();
  const [name, setName] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!profile) return null;
  if (!profile.handle) return <div className="setting"><div><div>Your @</div><div className="faint small">Not available yet. It appears after the latest backend update.</div></div></div>;
  const value = name ?? profile.handle;
  const problem = value.trim() ? handleProblem(value) : null;
  const waitUntil = profile.nextHandleChangeAt && new Date(profile.nextHandleChangeAt) > new Date() ? profile.nextHandleChangeAt : null;
  const unchanged = value.trim() === profile.handle;
  const save = async () => {
    setBusy(true); setMsg(null);
    const err = await act({ action: "handle", name: value.trim() });
    setBusy(false);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: `Saved. You're @${value.trim()} now.` });
    if (!err) setName(null);
    play(err ? "error" : "success");
  };
  return (
    <div className="setting handle-setting">
      <div style={{ flex: 1, minWidth: 0 }}>
        <div><b>Your @ handle</b></div>
        <div className="faint small">Your account's own handle: nobody else can have it. Up to {HANDLE_MAX} characters, letters, numbers and . - _ only. You can change it once every {HANDLE_CHANGE_DAYS} days.</div>
        <div className="profile-row" style={{ marginTop: 8 }}>
          <span className="handle-input"><span aria-hidden>@</span>
            <input value={value} maxLength={HANDLE_MAX} disabled={Boolean(waitUntil)} onChange={(e) => { setName(e.target.value.replace(/[\s@]/g, "")); setMsg(null); }}
              onKeyDown={(e) => { if (e.key === "Enter" && !problem && !unchanged && !waitUntil) void save(); }} aria-label="Your @ handle" />
          </span>
          <span className="faint tiny">{value.length}/{HANDLE_MAX}</span>
          <Paused feature="profile.handle" inline>
            <button className="btn primary" disabled={busy || !value.trim() || Boolean(problem) || unchanged || Boolean(waitUntil)} onClick={() => void save()}>{busy ? "Saving…" : "Change @"}</button>
          </Paused>
        </div>
        {problem && !unchanged && <div className="profile-msg bad">{problem}</div>}
        {waitUntil && <div className="profile-msg">You can change your @ again on {fmtDate(waitUntil)}.</div>}
        {msg && <div className={`profile-msg ${msg.ok ? "good" : "bad"}`}>{msg.text}</div>}
      </div>
    </div>
  );
}
