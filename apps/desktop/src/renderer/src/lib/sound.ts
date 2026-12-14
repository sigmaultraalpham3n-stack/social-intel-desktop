import { getPrefs } from "./prefs";

/**
 * Small UI sounds synthesised with the Web Audio API: no audio files, nothing downloaded.
 * Volume comes from Settings (0 = off). Each sound is a few short sine/triangle notes with a soft envelope.
 */
export type Sound = "tap" | "nav" | "toggle" | "success" | "error" | "alert" | "open";

type Note = { f: number; at: number; len: number; type?: OscillatorType; gain?: number };
const SOUNDS: Record<Sound, Note[]> = {
  tap: [{ f: 880, at: 0, len: 0.04, gain: 0.25 }],
  nav: [{ f: 660, at: 0, len: 0.05, type: "triangle", gain: 0.3 }],
  toggle: [{ f: 520, at: 0, len: 0.05, type: "triangle", gain: 0.35 }, { f: 780, at: 0.045, len: 0.06, type: "triangle", gain: 0.3 }],
  success: [{ f: 523.25, at: 0, len: 0.12 }, { f: 659.25, at: 0.09, len: 0.12 }, { f: 783.99, at: 0.18, len: 0.22 }],
  error: [{ f: 330, at: 0, len: 0.12, type: "triangle" }, { f: 247, at: 0.11, len: 0.2, type: "triangle" }],
  alert: [{ f: 987.77, at: 0, len: 0.1 }, { f: 1318.5, at: 0.1, len: 0.18 }],
  open: [{ f: 392, at: 0, len: 0.14, gain: 0.5 }, { f: 587.33, at: 0.1, len: 0.14, gain: 0.5 }, { f: 783.99, at: 0.2, len: 0.3, gain: 0.5 }],
};

let ctx: AudioContext | null = null;
let lastAt = 0;

export function play(name: Sound, volumeOverride?: number): void {
  const volume = (volumeOverride ?? getPrefs().volume) / 100;
  if (volume <= 0) return;
  const now = performance.now();
  if (name === "tap" && now - lastAt < 40) return; // don't machine-gun on fast clicks
  lastAt = now;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime + 0.005;
    const master = ctx.createGain();
    master.gain.value = 0.18 * volume * volume + 0.02 * volume; // gentle curve: low settings stay quiet
    master.connect(ctx.destination);
    for (const n of SOUNDS[name]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = n.type ?? "sine";
      osc.frequency.value = n.f;
      const start = t0 + n.at;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(n.gain ?? 0.6, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, start + n.len);
      osc.connect(g).connect(master);
      osc.start(start);
      osc.stop(start + n.len + 0.02);
    }
  } catch {
    // Audio unavailable (no output device): stay silent.
  }
}

/**
 * One listener for the whole app: a soft tick on buttons and chips, a different one for sidebar navigation and switches.
 * Elements can opt out with data-sound="off" or pick a sound with data-sound="success" etc.
 */
export function installClickSounds(): () => void {
  const onClick = (e: MouseEvent) => {
    const el = (e.target as HTMLElement | null)?.closest<HTMLElement>("button, a, [role=button], select");
    if (!el || (el as HTMLButtonElement).disabled) return;
    const want = el.dataset["sound"];
    if (want === "off") return;
    if (want && want in SOUNDS) return play(want as Sound);
    if (el.classList.contains("nav-item")) return play("nav");
    if (el.getAttribute("role") === "switch") return play("toggle");
    play("tap");
  };
  document.addEventListener("click", onClick, true);
  return () => document.removeEventListener("click", onClick, true);
}
