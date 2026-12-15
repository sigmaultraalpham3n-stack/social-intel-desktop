import { useRef, useState, type ReactNode } from "react";
import { USERNAME_CHANGE_DAYS, USERNAME_MAX, usernameProblem } from "@sid/shared";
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
        Your username shows on your Lifetime profile. Up to {USERNAME_MAX} characters: letters, numbers and . - _ only. Each name can only be used by one person.{" "}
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
