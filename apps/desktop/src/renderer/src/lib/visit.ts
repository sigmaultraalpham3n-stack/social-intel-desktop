/**
 * "Since you were last here": remembers when the window was last put away (hidden, minimised to the tray, or closed).
 * previousVisit() is the moment before the current look at the app, or null on the very first run.
 */
const KEY = "ui.lastAwayAt";
let previous: number | null = read();

function read(): number | null {
  const v = Number(localStorage.getItem(KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function previousVisit(): number | null {
  return previous;
}

export function installVisitTracking(): void {
  const away = () => localStorage.setItem(KEY, String(Date.now()));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) away();
    else previous = read();
  });
  window.addEventListener("beforeunload", away);
}
