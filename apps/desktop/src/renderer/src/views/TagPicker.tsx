import { useState } from "react";
import { MAX_TAGS, TAGS } from "@sid/shared";
import { useProfile } from "../lib/profile";
import { play } from "../lib/sound";
import { Tag } from "../components/Tags";

/** Edit profile > Tags: every achievement tag, earned ones clickable, up to 3 shown next to the name. */
export function TagPicker() {
  const { profile, act } = useProfile();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!profile) return null;
  const owned = new Set(profile.inventory.filter((i) => i.kind === "tag").map((i) => i.itemId));
  const shown = profile.tags ?? [];
  const toggle = async (id: string) => {
    const next = shown.includes(id) ? shown.filter((x) => x !== id) : [...shown, id];
    if (next.length > MAX_TAGS) { setMsg({ ok: false, text: `You can show up to ${MAX_TAGS} tags. Take one off first.` }); play("error"); return; }
    setBusy(true); setMsg(null);
    const err = await act({ action: "tags", ids: next });
    setBusy(false);
    if (err) { setMsg({ ok: false, text: err }); play("error"); } else play("success");
  };
  return (
    <div className="profile-form">
      <p className="muted small" style={{ marginTop: 0 }}>
        Tags sit next to your name on your profile. VIP, Beta and staff tags show by themselves; earn the rest from achievements and pick up to {MAX_TAGS} to show. {owned.size} of {TAGS.length} earned.
      </p>
      <div className="tag-grid">
        {TAGS.map((t) => {
          const have = owned.has(t.id);
          const on = shown.includes(t.id);
          return (
            <button key={t.id} className={`tag-pick${on ? " on" : ""}${have ? "" : " locked"}`} disabled={!have || busy} onClick={() => void toggle(t.id)}
              title={have ? (on ? "Showing. Click to hide." : "Click to show it next to your name.") : `Locked: ${t.note}`} aria-pressed={on}>
              <Tag id={t.id} label={t.name} color={t.color} />
              <span className="faint tiny">{have ? (on ? `Showing #${shown.indexOf(t.id) + 1}` : t.rarity) : t.note}</span>
            </button>
          );
        })}
      </div>
      {msg && <div className={`profile-msg ${msg.ok ? "good" : "bad"}`}>{msg.text}</div>}
    </div>
  );
}
