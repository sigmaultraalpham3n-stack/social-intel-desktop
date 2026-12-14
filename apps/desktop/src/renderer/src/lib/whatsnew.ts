/** Shown once after updating to each version ("What's new" pop-up). Newest first. Keep entries short and plain. */
export const WHATS_NEW: { version: string; items: { title: string; text: string }[] }[] = [
  {
    version: "0.1.8",
    items: [
      { title: "Lifetime", text: "A new page under Settings: your all-time profile with level, streaks, achievements, a year heatmap and your channels' lifetime stats." },
      { title: "More shared logins", text: "The owner can now create up to 10 view-only logins, and click any of them to see their time in the app, last use, favourite pages and saved items." },
      { title: "Usage in the cloud", text: "Your app time now also counts across PCs and is kept for good (it used to stay on this PC for 60 days)." },
    ],
  },
  {
    version: "0.1.7",
    items: [
      { title: "Sounds", text: "Soft clicks and chimes. Set the volume (or turn them off) in Settings." },
      { title: "Full screen", text: "Press F11 for true full screen. Esc or F11 again to leave. Also in Settings." },
      { title: "Speed slider", text: "Settings › Display: from Smooth (all animations) to Instant (none). Pages now also open from memory while fresh data loads." },
      { title: "App usage graph", text: "Settings shows how long the app was open and in use each day, plus its memory and CPU use right now." },
      { title: "Feedback tab", text: "Send ideas or bug reports straight to the owner's email." },
      { title: "Morning digest", text: "A Windows pop-up each morning with the top 5 breakouts. Pick the hour in Settings." },
      { title: "Live alerts", text: "A pop-up when one of your tracked accounts goes live." },
      { title: "Since you were last here", text: "A strip on Overview with what's new since you last looked." },
      { title: "Export CSV", text: "Save any trend list as a spreadsheet file for Excel or Google Sheets." },
      { title: "Weekly Recap", text: "A new page with charts of what grew most this week, plus a pop-up every Monday." },
      { title: "Tray mini-view", text: "Right-click the tray icon to see the top 3 trends without opening the app." },
      { title: "Shortcuts", text: "Press ? to see every keyboard shortcut. Compact mode fits more on screen." },
    ],
  },
];

const KEY = "ui.whatsNewSeen";

/** The notes to show for this version, or null if already seen (or none written). */
export function pendingWhatsNew(version: string | null): (typeof WHATS_NEW)[number] | null {
  if (!version) return null;
  if (localStorage.getItem(KEY) === version) return null;
  return WHATS_NEW.find((w) => w.version === version) ?? null;
}

export function markWhatsNewSeen(version: string): void {
  localStorage.setItem(KEY, version);
}
