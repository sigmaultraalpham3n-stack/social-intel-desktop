import { useState } from "react";
import { SOCIALS, normalizeSocial, type SocialDef } from "@sid/shared";
import type { CommunityLinks } from "@sid/validation";
import { Card } from "../components/ui";
import { clean } from "../lib/errors";
import { publish, useCommunityLinks } from "./CommunityViews";

const KEY: Record<SocialDef["id"], keyof CommunityLinks> = { discord: "discordInvite", tiktok: "tiktok", youtube: "youtube", instagram: "instagram" };

/**
 * Settings, owner only: the Discord invite plus TikTok, YouTube and Instagram pages. Each set link shows as a round
 * button on the sign-in screen; Discord also shows the Join Discord card and the note on Feedback > Problem.
 */
export function DiscordSetupCard() {
  const links = useCommunityLinks();
  const live = SOCIALS.filter((s) => links?.[KEY[s.id]]).length;
  return (
    <Card span={7} i={5} title="Community links" icon="feedback"
      sub="Round buttons under the sign-in box, only for the links you set. Discord also shows the Join Discord card in the app."
      right={live ? <span className="badge" style={{ color: "var(--good)" }}>{live} live</span> : <span className="badge">None set: hidden</span>}>
      {SOCIALS.map((s) => <LinkRow key={s.id} def={s} current={links?.[KEY[s.id]] ?? null} />)}
      <div className="faint tiny">For Discord, use an invite that never expires (Invite People, Edit invite link, Expire After: Never). Empty a box and save to hide that button.</div>
    </Card>
  );
}

function LinkRow({ def, current }: { def: SocialDef; current: string | null }) {
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const shown = value ?? current ?? "";
  const save = () => {
    const link = normalizeSocial(def.id, shown);
    setMsg(null);
    if (link === null) { setMsg({ ok: false, text: `That isn't a ${def.label} link. It should look like ${def.example}.` }); return; }
    setBusy(true);
    const call = def.id === "discord" ? window.desktop.admin.setDiscordInvite(link) : window.desktop.admin.setSocialLink(def.id, link);
    void call
      .then((l) => { publish(l); setValue(null); setMsg({ ok: true, text: link ? "Saved. It's live." : "Removed." }); })
      .catch((e: Error) => setMsg({ ok: false, text: clean(e) })).finally(() => setBusy(false));
  };
  return (
    <div className="setting" style={{ gap: 10, flexWrap: "wrap" }}>
      <span style={{ width: 80, fontWeight: 600, color: def.color }}>{def.label}</span>
      <input style={{ flex: 1, minWidth: 200 }} value={shown} onChange={(e) => { setValue(e.target.value); setMsg(null); }} placeholder={def.example} aria-label={`${def.label} link`}
        onKeyDown={(e) => { if (e.key === "Enter" && !busy) save(); }} />
      <button className="btn primary" disabled={busy || shown === (current ?? "")} onClick={save}>Save</button>
      {msg && <div className="small" style={{ width: "100%", color: msg.ok ? "var(--good)" : "var(--warn)" }}>{msg.text}</div>}
    </div>
  );
}
