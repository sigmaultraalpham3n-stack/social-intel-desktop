import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ShortcutStatus } from "@sid/validation";
import { Card } from "../components/ui";
import { Icon } from "../components/Icons";
import { Modal } from "../components/Overlays";
import { Paused } from "../lib/downtime";

/**
 * Desktop and taskbar (2026-12-16): put Trendscope on the desktop in one click, and a picture guide for pinning it to
 * the taskbar. Windows 10 and 11 don't let apps pin themselves, so the guide shows the one right-click it takes and
 * ticks itself off once Windows reports the pin. Downtime: "shortcuts" (Settings card) and "home.pin" (home screen).
 * Nothing here runs before the first screen is drawn: the status is a few small file checks, read after render.
 */

const NUDGE_KEY = "ui.pinNudgeDismissed";

export function useShortcutStatus(poll = false): [ShortcutStatus | null, () => void, (s: ShortcutStatus) => void] {
  const [status, setStatus] = useState<ShortcutStatus | null>(null);
  const load = useCallback(() => { void window.desktop.shortcuts.status().then(setStatus).catch(() => undefined); }, []);
  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    // While the guide is open, notice the pin within a couple of seconds.
    const t = poll ? setInterval(load, 2500) : undefined;
    return () => { window.removeEventListener("focus", load); if (t) clearInterval(t); };
  }, [load, poll]);
  return [status, load, setStatus];
}

function useAddDesktop(onDone: (s: ShortcutStatus) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    setBusy(true);
    setError(null);
    void window.desktop.shortcuts.addDesktop().then(onDone).catch((e: unknown) => setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "Couldn't add it.")).finally(() => setBusy(false));
  };
  return { busy, error, add };
}

function StatusLine({ ok, label, children }: { ok: boolean | null | undefined; label: string; children?: ReactNode }) {
  return (
    <div className="pin-row">
      <span className={`pin-dot${ok ? " on" : ok === false ? " off" : ""}`} aria-hidden>{ok ? "✓" : ""}</span>
      <span style={{ flex: 1 }}>{label}<span className="faint small">{ok ? " · done" : ok === false ? " · not yet" : ""}</span></span>
      {children}
    </div>
  );
}

/** Settings card. */
export function ShortcutsCard() {
  const [status, , setStatus] = useShortcutStatus();
  const [guide, setGuide] = useState(false);
  const desk = useAddDesktop(setStatus);
  return (
    <Card span={5} i={3} title="Desktop and taskbar" icon="bolt" sub="Open Trendscope in one click from your desktop or taskbar. Updates keep both.">
      <StatusLine ok={status?.desktop} label="Icon on your desktop">
        {status?.desktop !== true && <button className="btn primary" disabled={desk.busy} onClick={desk.add}>{desk.busy ? "Adding…" : "Add to desktop"}</button>}
        {status?.desktop === true && <button className="btn" disabled={desk.busy} onClick={desk.add} title="Writes the icon again, in case it stopped working">Repair</button>}
      </StatusLine>
      <StatusLine ok={status?.pinned} label="Pinned to your taskbar">
        <button className={`btn${status?.pinned ? "" : " primary"}`} onClick={() => setGuide(true)}>{status?.pinned ? "How it works" : "Pin to taskbar"}</button>
      </StatusLine>
      {desk.error && <div className="small" style={{ color: "var(--warn)", marginTop: 6 }}>{desk.error}</div>}
      {guide && <PinGuide onClose={() => setGuide(false)} />}
    </Card>
  );
}

/** The picture guide. Rendered above everything (the home screen too). */
export function PinGuide({ onClose }: { onClose(): void }) {
  const [status] = useShortcutStatus(true);
  return createPortal(
    <div className="pin-guide-layer">
      <Modal title="Pin Trendscope to your taskbar" icon="bolt" onClose={onClose} wide>
        {status?.pinned ? (
          <div className="pin-done" role="status">
            <span className="pin-dot on big" aria-hidden>✓</span>
            <div>
              <b>Pinned!</b>
              <div className="small muted">Trendscope now stays on your taskbar, even after you close it and after updates. Click it any time to open the app.</div>
            </div>
          </div>
        ) : (
          <p className="small muted" style={{ marginTop: 0 }}>
            Windows only lets you do this part yourself, but it's one right-click. This box ticks itself off when it's done.
          </p>
        )}
        <TaskbarPicture />
        <ol className="pin-steps">
          <li>Find the Trendscope icon on your <b>taskbar</b> at the bottom of the screen. It's there now because the app is open.</li>
          <li><b>Right-click</b> it.</li>
          <li>Click <b>Pin to taskbar</b>. That's it.</li>
        </ol>
        <p className="faint small">
          Can't see it? Press the <b>Start</b> button, type <b>Trendscope</b>, right-click it in the results and choose <b>Pin to taskbar</b>.
          To move it, drag the icon along the taskbar. To remove it later, right-click it and choose <b>Unpin from taskbar</b>.
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
          <button className="btn primary" onClick={onClose} autoFocus>{status?.pinned ? "Done" : "Close"}</button>
        </div>
      </Modal>
    </div>,
    document.body,
  );
}

/** A drawing of the taskbar with the right-click menu open on Trendscope (no image file: nothing extra to load). */
export function TaskbarPicture() {
  return (
    <svg className="pin-picture" viewBox="0 0 480 220" role="img" aria-label="The Windows taskbar with Trendscope right-clicked and Pin to taskbar highlighted">
      <defs>
        <linearGradient id="pinbar" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#7a6bff" /><stop offset="1" stopColor="#2ee0f5" /></linearGradient>
        <linearGradient id="pinbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1c1c36" /><stop offset="1" stopColor="#06060a" /></linearGradient>
      </defs>
      {/* desktop */}
      <rect x="0" y="0" width="480" height="220" rx="12" fill="var(--surface-2)" />
      {/* right-click menu */}
      <g>
        <rect x="196" y="40" width="200" height="112" rx="10" fill="var(--surface)" stroke="var(--border-strong)" />
        <rect x="212" y="54" width="14" height="14" rx="3" fill="url(#pinbg)" stroke="var(--border-strong)" />
        <rect x="215" y="62" width="2" height="4" fill="url(#pinbar)" /><rect x="218.5" y="60" width="2" height="6" fill="url(#pinbar)" /><rect x="222" y="58" width="2" height="8" fill="url(#pinbar)" />
        <text x="236" y="66" fontSize="13" fill="var(--text)" fontWeight="600">Trendscope</text>
        <line x1="208" y1="80" x2="384" y2="80" stroke="var(--border)" />
        <rect x="204" y="86" width="184" height="28" rx="6" fill="var(--accent)" opacity="0.9" />
        <path d="M216 93 l6 6 m-3 -3 l-5 5 m8 -8 l3 -3 3 3 -3 3 z" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <text x="236" y="105" fontSize="13" fill="#fff" fontWeight="700">Pin to taskbar</text>
        <text x="236" y="138" fontSize="13" fill="var(--text-2)">Close window</text>
      </g>
      {/* taskbar */}
      <rect x="0" y="172" width="480" height="48" fill="var(--surface)" />
      <line x1="0" y1="172" x2="480" y2="172" stroke="var(--border)" />
      {[150, 186, 222, 294, 330].map((x) => <rect key={x} x={x} y="182" width="28" height="28" rx="6" fill="var(--surface-2)" stroke="var(--border)" />)}
      {/* start button */}
      <g transform="translate(118 184)" fill="#3b82f6">
        <rect width="11" height="11" rx="1.5" /><rect x="13" width="11" height="11" rx="1.5" /><rect y="13" width="11" height="11" rx="1.5" /><rect x="13" y="13" width="11" height="11" rx="1.5" />
      </g>
      {/* Trendscope, highlighted */}
      <rect x="252" y="178" width="36" height="36" rx="8" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="2" />
      <g transform="translate(256 182)">
        <rect width="28" height="28" rx="6.5" fill="url(#pinbg)" />
        <rect x="5" y="16" width="4.4" height="7" rx="1.3" fill="url(#pinbar)" opacity="0.6" />
        <rect x="11.8" y="12" width="4.4" height="11" rx="1.3" fill="url(#pinbar)" opacity="0.8" />
        <rect x="18.4" y="8" width="4.4" height="15" rx="1.3" fill="url(#pinbar)" />
        <circle cx="20.6" cy="4.6" r="2.1" fill="#fff" />
      </g>
      <rect x="262" y="212" width="16" height="3" rx="1.5" fill="var(--accent)" />
      {/* cursor */}
      <path d="M352 104 l0 22 5 -5 4 9 4 -2 -4 -9 7 0 z" fill="#fff" stroke="#000" strokeWidth="1.2" strokeLinejoin="round" />
      {/* labels */}
      <g fontSize="12" fontWeight="700" fill="var(--accent)">
        <circle cx="236" cy="196" r="10" fill="var(--accent)" /><text x="232" y="200" fill="#fff">1</text>
        <text x="300" y="168">2 · right-click</text>
        <circle cx="412" cy="100" r="10" fill="var(--accent)" /><text x="408" y="104" fill="#fff">3</text>
      </g>
    </svg>
  );
}

/**
 * The home screen line: shown until Trendscope is pinned (or the person says "Don't show again").
 * Hidden when Windows can't tell us, so nobody is nagged about something already done.
 */
export function HomePinNudge({ onGuide }: { onGuide(): void }) {
  const [status, , setStatus] = useShortcutStatus();
  const [hidden, setHidden] = useState(() => localStorage.getItem(NUDGE_KEY) === "1");
  const desk = useAddDesktop(setStatus);
  if (hidden || !status || (status.pinned !== false && status.desktop !== false)) return null;
  return (
    <Paused feature="home.pin" inline label="Pin to taskbar">
      <div className="home-update pin-nudge">
        <Icon name="bolt" size={16} />
        <span style={{ flex: 1 }} className="small">
          <b>Keep Trendscope one click away</b>
          <span className="faint"> · {status.pinned === false ? "pin it to your taskbar" : "add it to your desktop"}</span>
          {desk.error && <span style={{ color: "var(--warn)", display: "block" }}>{desk.error}</span>}
        </span>
        {status.desktop === false && <button className="btn" disabled={desk.busy} onClick={desk.add}>{desk.busy ? "Adding…" : "Add to desktop"}</button>}
        {status.pinned === false && <button className="btn primary" onClick={onGuide}>Pin to taskbar</button>}
        <button className="icon-btn" title="Don't show this again (it's in Settings any time)" aria-label="Don't show again"
          onClick={() => { localStorage.setItem(NUDGE_KEY, "1"); setHidden(true); }}>
          <Icon name="close" size={12} />
        </button>
      </div>
    </Paused>
  );
}
