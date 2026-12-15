import { useRef, useState, type ReactNode } from "react";
import { HANDLE_CHANGE_DAYS, HANDLE_MAX, USERNAME_CHANGE_DAYS, USERNAME_MAX, handleProblem, usernameProblem } from "@sid/shared";
import { Modal } from "../components/Overlays";
import { Avatar } from "../components/Avatar";
import { Icon } from "../components/Icons";
import { displayName, shrinkPicture, useProfile } from "../lib/profile";
import { play } from "../lib/sound";
import { Paused } from "../lib/downtime";

export type EditorTab = "name" | "picture" | "banner";
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "long", day: "numeric" });

/**
 * "Edit profile" on the Lifetime page: username, profile picture and (with the banner system) banner.
 * `extraTabs` lets the banner picker plug in without this file knowing about banners.
 */
export function ProfileEditor({ email, onClose, start = "name", extraTabs = [] }: {
  email: string | null; onClose(): void; start?: EditorTab; extraTabs?: { id: EditorTab; label: string; render(): ReactNode }[];
}) {
  const { profile } = useProfile();
  const [tab, setTab] = useState<EditorTab>(start);
  const tabs: { id: EditorTab; label: string }[] = [{ id: "name", label: "Username" }, { id: "picture", label: "Picture" }, ...extraTabs.map(({ id, label }) => ({ id, label }))];
  return (
    <Modal title="Edit profile" icon="lifetime" onClose={onClose} wide>
      {profile === null ? (
        <p className="muted small">Profiles need the latest backend update. Once it's deployed you can pick a username, a picture and a banner here.</p>
      ) : profile === undefined ? <p className="muted small">Loading…</p> : (
        <>
          <div className="seg profile-tabs" role="tablist">
            {tabs.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>{t.label}</button>)}
          </div>
          {tab === "name" && <Paused feature="profile.username" compact><UsernameForm email={email} /></Paused>}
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
    setMsg(err ? { ok: false, text: err } : { ok: true, text: "Saved. That's your username now." });
    play(err ? "error" : "success");
  };
  return (
    <div className="profile-form">
      <p className="muted small" style={{ marginTop: 0 }}>
        Your username shows on your Lifetime profile. Up to {USERNAME_MAX} characters: letters, numbers and . - _ only. It doesn't have to be unique: your @ (changed in Settings) is what makes your account yours.{" "}
        {profile.isVip ? "As a VIP you can change it any time." : `After your first pick you can change it once every ${USERNAME_CHANGE_DAYS} days (VIP: any time).`}
      </p>
      <div className="profile-row">
        <input value={name} maxLength={USERNAME_MAX} placeholder={displayName(null, email)} onChange={(e) => { setName(e.target.value.replace(/\s/g, "")); setMsg(null); }}
          onKeyDown={(e) => { if (e.key === "Enter" && !problem && !unchanged && !waitUntil) void save(); }} aria-label="Username" style={{ width: 220 }} />
        <span className="faint tiny">{name.length}/{USERNAME_MAX}</span>
        <button className="btn primary" disabled={busy || !name.trim() || Boolean(problem) || unchanged || Boolean(waitUntil)} onClick={() => void save()}>
          {busy ? "Saving…" : profile.username ? "Change username" : "Save username"}
        </button>
      </div>
      {problem && <div className="profile-msg bad">{problem}</div>}
      {waitUntil && <div className="profile-msg">You can change your username again on {fmtDate(waitUntil)}.</div>}
      {msg && <div className={`profile-msg ${msg.ok ? "good" : "bad"}`}>{msg.text}</div>}
    </div>
  );
}

function PictureForm({ email }: { email: string | null }) {
  const { profile, act } = useProfile();
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!profile) return null;
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setMsg(null);
    try {
      const data = await shrinkPicture(file);
      const err = await act({ action: "avatar", data });
      setMsg(err ? { ok: false, text: err } : { ok: true, text: "Saved. Looking good!" });
      play(err ? "error" : "success");
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't use that picture." });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="profile-form profile-picture">
      <Avatar src={profile.avatar} name={displayName(profile, email)} size={112} />
      <div>
        <p className="muted small" style={{ marginTop: 0 }}>Pick any picture on your PC. It's cropped to a square and shrunk to 160 x 160 before it's saved.</p>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden onChange={(e) => void pick(e.target.files?.[0])} />
        <span className="profile-row">
          <button className="btn primary" disabled={busy} onClick={() => input.current?.click()}><Icon name="download" size={14} />{busy ? "Saving…" : "Choose a picture"}</button>
          {profile.avatar && <button className="btn" disabled={busy} onClick={() => void act({ action: "avatar", data: null }).then((err) => setMsg(err ? { ok: false, text: err } : { ok: true, text: "Picture removed." }))}>Remove</button>}
        </span>
        {msg && <div className={`profile-msg ${msg.ok ? "good" : "bad"}`}>{msg.text}</div>}
      </div>
    </div>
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
        <div>Your @</div>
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
