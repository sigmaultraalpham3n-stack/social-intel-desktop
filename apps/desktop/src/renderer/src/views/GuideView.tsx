import { useMemo, useState, type ReactNode } from "react";
import guideMd from "../../../../../../docs/GETTING_STARTED.md?raw";
import { Card } from "../components/ui";
import { Icon } from "../components/Icons";
import { SECTIONS } from "../sections";
import { inline, parseGuide, type Block } from "../lib/guide";
import { useIsAdmin } from "../lib/role";
import { open } from "./common";

// Page names in bold become "go there" buttons, so the guide doubles as a map of the app.
const PAGE_BY_LABEL = new Map(SECTIONS.map((s) => [s.label.toLowerCase(), s.id]));

/** The beginner guide inside the app. Same text as docs/GETTING_STARTED.md (the Discord and download pages use it too). */
export function GuideView({ go }: { go(id: string): void }) {
  const guide = useMemo(() => parseGuide(guideMd), []);
  const admin = useIsAdmin();
  // Download, install and access steps are for people who haven't got the app yet: start at "Your own clean slate".
  const firstInApp = Math.max(0, guide.sections.findIndex((s) => s.id === "your-own-clean-slate"));
  const [openId, setOpenId] = useState<string>(guide.sections[firstInApp]?.id ?? "");

  const text = (t: string): ReactNode[] => inline(t).map((r, i) => {
    if (r.t === "link") return <button key={i} className="link guide-link" onClick={() => open(r.v.replace(/[.,]$/, ""))}>{r.v}</button>;
    if (r.t === "bold") {
      const page = PAGE_BY_LABEL.get(r.v.toLowerCase());
      return page ? <button key={i} className="guide-page" onClick={() => go(page)} title={`Open ${r.v}`}>{r.v}</button> : <b key={i}>{r.v}</b>;
    }
    return <span key={i}>{r.v}</span>;
  });
  const blocks = (list: Block[]): ReactNode => list.map((b, i) => b.kind === "p"
    ? <p key={i}>{text(b.text)}</p>
    : (() => {
      const Tag = b.ordered ? "ol" : "ul";
      return <Tag key={i}>{b.items.map((it, j) => <li key={j}>{text(it.text)}{it.children.length > 0 && blocks(it.children)}</li>)}</Tag>;
    })());

  const current = guide.sections.find((s) => s.id === openId) ?? guide.sections[0];
  const idx = current ? guide.sections.indexOf(current) : 0;
  return (
    <div className="bento guide">
      <section className="card span-12 guide-hero" style={{ ["--i" as string]: 0 }}>
        <span className="life-aurora" aria-hidden />
        <div>
          <div className="life-kicker">Start here</div>
          <h2>{guide.title}</h2>
          <div className="muted">{guide.intro.map((b) => (b.kind === "p" ? b.text : "")).join(" ")}</div>
          <div className="faint small" style={{ marginTop: 8 }}>Tip: names in <span className="guide-page" aria-hidden>purple</span> open that page. Press <b>?</b> any time for keyboard shortcuts.</div>
        </div>
      </section>
      <Card span={4} i={1} title="Contents" icon="guide">
        <nav className="guide-toc">
          {guide.sections.map((s) => (
            <button key={s.id} className={s.id === current?.id ? "on" : ""} onClick={() => setOpenId(s.id)}>{s.title}</button>
          ))}
        </nav>
        {admin && (
          <p className="faint tiny" style={{ marginTop: 12 }}>
            For the owner and co-owners: new people ask for access from the sign-in screen and wait for you in Settings &gt; People.
          </p>
        )}
      </Card>
      {current && (
        <Card span={8} i={2} title={current.title}
          right={<span className="faint small">{idx + 1} of {guide.sections.length}</span>}>
          <div className="guide-body">{blocks(current.blocks)}</div>
          <div className="guide-nav">
            <button className="btn" disabled={idx === 0} onClick={() => setOpenId(guide.sections[idx - 1]!.id)}>Back</button>
            <button className="btn primary" disabled={idx >= guide.sections.length - 1} onClick={() => setOpenId(guide.sections[idx + 1]!.id)}>
              Next<Icon name="chevronRight" size={14} />
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}
