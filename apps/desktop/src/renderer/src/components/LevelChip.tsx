import { useEffect, useRef, useState } from "react";
import { useProgression } from "../lib/useProgression";
import { play } from "../lib/sound";
import { useProfile } from "../lib/profile";
import { earnedRewards } from "../lib/rewards";
import { BANNER_BY_ID, FRAME_BY_ID, TAG_BY_ID } from "@sid/shared";

/**
 * Small "LV 3" chip in the header with a progress bar. Re-reads the usage counters every 5 seconds, so a short
 * session visibly levels up; when the level goes up it plays a sound and shows a "Level up!" toast for a few seconds.
 */
export function LevelChip({ onOpen }: { onOpen(): void }) {
  const p = useProgression({ pollMs: 5000 });
  const lv = p.level;
  const seen = useRef<number | null>(null);
  const [toast, setToast] = useState<{ level: number; title: string } | null>(null);
  const [reward, setReward] = useState<string | null>(null);
  const { profile, act } = useProfile();

  // Reward banners: claim any whose achievement is done and that this login doesn't have yet (the server ignores
  // ones staff took away). Announce new ones once.
  const earned = earnedRewards(p.achievements).join(",");
  useEffect(() => {
    if (!profile || !earned) return;
    const owned = new Set(profile.inventory.map((i) => i.itemId));
    const missing = earned.split(",").filter((id) => !owned.has(id));
    if (!missing.length) return;
    const key = `rewards.claimed:${missing.join(",")}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    void act({ action: "claim", ids: missing }).then((err) => {
      if (err) return;
      const first = missing[0]!;
      setReward(first.startsWith("tag.") ? `tag:${TAG_BY_ID.get(first)?.name ?? "A tag"}` : first.startsWith("border.") ? "border:A new border" : first.startsWith("frame.") ? `frame:${FRAME_BY_ID.get(first)?.name ?? "A new frame"}` : BANNER_BY_ID.get(first)?.name ?? null);
      play("success");
    });
  }, [earned, profile, act]);
  useEffect(() => {
    if (!reward) return;
    const t = setTimeout(() => setReward(null), 6000);
    return () => clearTimeout(t);
  }, [reward]);

  useEffect(() => {
    if (!p.local) return;
    if (seen.current !== null && lv.level > seen.current) {
      setToast({ level: lv.level, title: lv.title });
      play("success");
    }
    seen.current = lv.level;
  }, [lv.level, lv.title, p.local]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!p.local) return null;
  return (
    <>
      <button className="level-chip" onClick={onOpen} title={`Level ${lv.level} · ${lv.title}. Open your Lifetime profile.`}>
        <b>LV {lv.level}</b>
        <span className="level-chip-bar"><i style={{ width: `${Math.round(lv.progress * 100)}%` }} /></span>
      </button>
      {reward && !toast && (
        <div className="level-toast" role="status" onClick={() => { setReward(null); onOpen(); }}>
          <span className="level-toast-badge">★</span>
          <span><b>{reward.startsWith("tag:") ? "New tag unlocked!" : reward.startsWith("border:") ? "New border unlocked!" : reward.startsWith("frame:") ? "New picture frame unlocked!" : "New banner unlocked!"}</b><span className="faint small">{reward.replace(/^(tag|border|frame):/, "")} is in your inventory. Show it from Lifetime &gt; Edit profile.</span></span>
        </div>
      )}
      {toast && (
        <div className="level-toast" role="status" onClick={() => { setToast(null); onOpen(); }}>
          <span className="level-toast-badge">{toast.level}</span>
          <span><b>Level up!</b><span className="faint small">You're now level {toast.level} · {toast.title}</span></span>
        </div>
      )}
    </>
  );
}
