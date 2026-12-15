import { useState } from "react";
import type { FeedbackKind, FeedbackResult } from "@sid/validation";

import { Card } from "../components/ui";
import { Icon } from "../components/Icons";
import { play } from "../lib/sound";
import { DiscordProblemNote } from "./CommunityViews";
import { Paused } from "../lib/downtime";

const FEEDBACK_KINDS: FeedbackKind[] = ["idea", "bug", "other"];

const KIND: Record<FeedbackKind, { label: string; hint: string; icon: string }> = {
  idea: { label: "Idea", hint: "Something new the app could do, or do better.", icon: "ai" },
  bug: { label: "Problem", hint: "Something broken, wrong or confusing. Say what you clicked and what happened.", icon: "bolt" },
  other: { label: "Other", hint: "Anything else.", icon: "feedback" },
};

/** Electron wraps IPC errors; show only the readable part. */
function clean(e: Error): string {
  const m = e.message.replace(/^Error invoking remote method '[^']+': /, "").replace(/^Error: /, "").trim();
  return m || "Something went wrong. Try again.";
}

export function FeedbackView() {
  const [kind, setKind] = useState<FeedbackKind>("idea");
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<FeedbackResult[]>([]);
  const valid = message.trim().length >= 5 && message.length <= 4000;

  const send = () => {
    setBusy(true); setError(null);
    void window.desktop.sendFeedback(kind, message.trim(), name.trim() || undefined)
      .then((r) => { setSent((s) => [r, ...s]); setMessage(""); play("success"); })
      .catch((e: Error) => { setError(clean(e)); play("error"); })
      .finally(() => setBusy(false));
  };

  return (
    <div className="bento">
      <Paused feature="feedback.send" compact span={7}>
      <Card span={7} i={0} title="Send feedback" icon="feedback" sub="Goes straight to the owner's email. Each message is reviewed before anything is changed.">
        <div className="seg" role="radiogroup" aria-label="Feedback type" style={{ marginBottom: 12 }}>
          {FEEDBACK_KINDS.map((k) => (
            <button key={k} className={kind === k ? "on" : ""} role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>
              <Icon name={KIND[k].icon} size={14} />{KIND[k].label}
            </button>
          ))}
        </div>
        {kind === "bug" && <Paused feature="overview.discord" compact><DiscordProblemNote /></Paused>}
        <div className="faint small" style={{ marginBottom: 8 }}>{KIND[kind].hint}</div>
        <textarea className="feedback-text" aria-label="Your message" placeholder="Write your message here…" value={message} maxLength={4000}
          onChange={(e) => setMessage(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && e.ctrlKey && valid && !busy) send(); }} />
        <div className="setting" style={{ borderBottom: 0, paddingBottom: 0 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <input style={{ width: 220 }} aria-label="Your name (optional)" placeholder="Your name (optional)" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            <span className="faint tiny">{message.length.toLocaleString()} / 4,000 · Ctrl+Enter to send</span>
          </div>
          <button className="btn primary" data-sound="off" disabled={!valid || busy} onClick={send}>{busy ? "Sending…" : "Send"}</button>
        </div>
        {error && <div className="small" style={{ color: "var(--warn)", marginTop: 10 }}>{error}</div>}
      </Card>
      </Paused>
      <Card span={5} i={1} title="Sent this session" icon="clock" sub="Kept in the app's database too, so nothing is lost.">
        {sent.length === 0 && <div className="faint small">Nothing sent yet.</div>}
        {sent.map((r) => (
          <div key={r.id} className="setting">
            <div><div>Feedback #{r.id}</div><div className="faint small">{r.subject}</div></div>
            <span className="badge" style={{ color: r.status === "emailed" ? "var(--good)" : "var(--warn)" }}>{r.status === "emailed" ? "Emailed" : "Saved (email not set up yet)"}</span>
          </div>
        ))}
      </Card>
    </div>
  );
}
