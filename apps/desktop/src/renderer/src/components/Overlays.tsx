import { useEffect, type ReactNode } from "react";
import { Icon } from "./Icons";
import { SECTIONS } from "../sections";
import type { WHATS_NEW } from "../lib/whatsnew";

export function Modal({ title, icon, onClose, children, wide = false }: { title: string; icon: string; onClose(): void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className={`modal${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="card-head">
          <div className="card-title"><span className="ico"><Icon name={icon} size={15} /></span>{title}</div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={14} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

const GENERAL: [string, string][] = [
  ["?", "Show this list"],
  ["F11", "Full screen on or off"],
  ["Esc", "Leave full screen or close a pop-up"],
  ["Ctrl+B", "Collapse or expand the sidebar"],
  ["Ctrl+K", "Search"],
  ["Ctrl+,", "Settings"],
  ["Ctrl+R", "Refresh this page's data"],
];

export function CheatSheet({ onClose }: { onClose(): void }) {
  const tabs = SECTIONS.filter((s) => s.shortcut && !["Ctrl+K", "Ctrl+,"].includes(s.shortcut));
  return (
    <Modal title="Keyboard shortcuts" icon="keyboard" onClose={onClose} wide>
      <div className="keys-grid">
        <div>
          <div className="section-title" style={{ marginTop: 0 }}>Anywhere</div>
          {GENERAL.map(([k, d]) => <div className="key-row" key={k}><kbd>{k}</kbd><span>{d}</span></div>)}
        </div>
        <div>
          <div className="section-title" style={{ marginTop: 0 }}>Jump to a page</div>
          {tabs.map((s) => <div className="key-row" key={s.id}><kbd>{s.shortcut}</kbd><span>{s.label}</span></div>)}
        </div>
      </div>
    </Modal>
  );
}

export function WhatsNew({ notes, onClose }: { notes: (typeof WHATS_NEW)[number]; onClose(): void }) {
  return (
    <Modal title={`What's new in v${notes.version}`} icon="gift" onClose={onClose} wide>
      <div className="whatsnew">
        {notes.items.map((it, i) => (
          <div key={it.title} className="wn-item" style={{ ["--i" as string]: i }}>
            <b>{it.title}</b>
            <span className="muted small">{it.text}</span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
        <button className="btn primary" onClick={onClose}>Got it</button>
      </div>
    </Modal>
  );
}
