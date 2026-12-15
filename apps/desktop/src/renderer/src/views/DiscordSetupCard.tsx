import { useState } from "react";
import { normalizeDiscordInvite } from "@sid/validation";
import { Card } from "../components/ui";
import { clean } from "../lib/errors";
import { publish, useDiscordInvite } from "./CommunityViews";

/** Settings, owner only: paste or clear the invite link. */
export function DiscordSetupCard() {
  const invite = useDiscordInvite();
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = value ?? invite ?? "";
  const save = () => {
    const link = normalizeDiscordInvite(shown);
    setMsg(null); setError(null);
    if (link === null) { setError("That isn't a Discord invite link. It should look like https://discord.gg/AbC123."); return; }
    setBusy(true);
    void window.desktop.admin.setDiscordInvite(link)
      .then((l) => { publish(l); setValue(l?.discordInvite ?? ""); setMsg(l?.discordInvite ? "Saved. Everyone now sees the Discord card." : "Saved. The Discord card and note are hidden."); })
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  return (
    <Card span={7} i={5} title="Discord invite" icon="feedback"
      sub="Shows a small Join Discord card on everyone's Overview and a Discord note when someone reports a Problem."
      right={invite ? <span className="badge" style={{ color: "var(--good)" }}>Live</span> : <span className="badge">Not set: hidden</span>}>
      <div className="setting" style={{ borderBottom: 0, gap: 10 }}>
        <input style={{ flex: 1 }} value={shown} onChange={(e) => setValue(e.target.value)} placeholder="https://discord.gg/..." aria-label="Discord invite link"
          onKeyDown={(e) => { if (e.key === "Enter" && !busy) save(); }} />
        <button className="btn primary" disabled={busy} onClick={save}>Save</button>
      </div>
      <div className="faint tiny">Use an invite that never expires (Discord: Invite People, Edit invite link, Expire After: Never). Leave empty and save to hide it.</div>
      {error && <div className="small" style={{ color: "var(--warn)", marginTop: 6 }}>{error}</div>}
      {msg && <div className="small" style={{ color: "var(--good)", marginTop: 6 }}>{msg}</div>}
    </Card>
  );
}
