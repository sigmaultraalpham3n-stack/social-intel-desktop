/** Seconds spent on each page while the window is visible, kept on this PC for the Settings usage card. */
const KEY = "ui.tabSeconds";
let current: string | null = null;
let since = 0;

export function tabSeconds(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => typeof e[1] === "number" && Number.isFinite(e[1])));
  } catch {
    return {};
  }
}

function flush(): void {
  if (!current || !since) return;
  const add = Math.round((performance.now() - since) / 1000);
  since = document.hidden ? 0 : performance.now();
  if (add <= 0) return;
  const all = tabSeconds();
  all[current] = (all[current] ?? 0) + add;
  localStorage.setItem(KEY, JSON.stringify(all));
}

export function enterTab(id: string): void {
  flush();
  current = id;
  since = document.hidden ? 0 : performance.now();
}

export function installTabTiming(): void {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
    else since = performance.now();
  });
  window.addEventListener("beforeunload", flush);
  setInterval(flush, 60_000);
}
