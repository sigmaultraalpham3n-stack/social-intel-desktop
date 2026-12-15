import { useEffect, useRef, useState } from "react";
import { useProgression } from "../lib/useProgression";
import { play } from "../lib/sound";

/**
 * Small "LV 3" chip in the header with a progress bar. Re-reads the usage counters every 5 seconds, so a short
 * session visibly levels up; when the level goes up it plays a sound and shows a "Level up!" toast for a few seconds.
 */
export function LevelChip({ onOpen }: { onOpen(): void }) {
  const p = useProgression({ pollMs: 5000 });
  const lv = p.level;
  const seen = useRef<number | null>(null);
  const [toast, setToast] = useState<{ level: number; title: string } | null>(null);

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
      {toast && (
        <div className="level-toast" role="status" onClick={() => { setToast(null); onOpen(); }}>
          <span className="level-toast-badge">{toast.level}</span>
          <span><b>Level up!</b><span className="faint small">You're now level {toast.level} · {toast.title}</span></span>
        </div>
      )}
    </>
  );
}
