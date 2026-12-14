import { useEffect, useState } from "react";

/** True full screen state, kept in step with F11 / Esc presses handled by the main process. */
export function useFullscreen(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void window.desktop.settings.get().then((s) => setOn(s.fullscreen)).catch(() => undefined);
    return window.desktop.on("fullscreen-changed", (v) => setOn(v === "1"));
  }, []);
  return [on, (v) => void window.desktop.window.fullscreen(v).then((r) => setOn(r.on))];
}
