import { useEffect, useState } from "react";
import type { DiscoverResetInfo, DiscoverResetResult } from "@sid/validation";
import { Card } from "../components/ui";
import { Icon } from "../components/Icons";
import { clearDataCache } from "../lib/useData";
import { timeAgo } from "../lib/format";

/**
 * Owner / co-owner only (Jackson, 2026-12-15): wipe every Discover tab and start fresh, for when the content dries up
 * or too much foreign content has piled up. The database checks the role again (public.reset_discover).
 */
export function ResetCard() {
  const [info, setInfo] = useState<DiscoverResetInfo | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<DiscoverResetResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void window.desktop.discover.resetInfo().then(setInfo).catch(() => undefined); }, [done]);

  const reset = () => {
    setBusy(true); setError(null);
    void window.desktop.discover.reset()
      .then((r) => { clearDataCache(); setDone(r); setConfirming(false); })
      .catch((e: Error) => setError(e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "")))
      .finally(() => setBusy(false));
  };

  return (
    <Card span={5} i={5} title="Start Discover fresh" icon="refresh"
      sub="Owner and co-owners only. Use it when the content is drying up or too much of it isn't in English.">
      <p className="faint small" style={{ marginTop: 0 }}>
        Wipes Overview, Trending Now, Emerging Trends, Trending Videos, Trending Topics, Rising Creators and Highlights for
        everyone, then collects brand-new data straight away. The tabs fill up again in about 5 minutes. Saved items and
        topics, tracked accounts, your channels, alerts and settings are kept.
      </p>
      {info && <div className="faint tiny" style={{ marginBottom: 10 }}>Last reset {timeAgo(info.at)}{info.by ? ` by ${info.by}` : ""}{info.items !== null ? ` · ${info.items.toLocaleString()} items cleared` : ""}</div>}
      {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
      {done && (
        <div className="small" style={{ marginBottom: 10 }}>
          Done. Cleared {done.items.toLocaleString()} items and {done.topics.toLocaleString()} topics.{" "}
          {done.collecting ? "Fresh data is being collected now; check the Discover tabs in about 5 minutes." : "Cloud collection is paused (Background card), so nothing new arrives until you turn it back on."}
        </div>
      )}
      {!confirming ? (
        <button className="btn" onClick={() => { setConfirming(true); setDone(null); }} disabled={busy}><Icon name="refresh" size={14} />Reset Discover…</button>
      ) : (
        <div className="setting" style={{ borderBottom: 0, paddingBottom: 0 }}>
          <div className="small"><b>Wipe all Discover tabs for everyone?</b><div className="faint tiny">This can't be undone. It can be used once every 10 minutes.</div></div>
          <span style={{ display: "flex", gap: 8 }}>
            <button className="btn" onClick={() => setConfirming(false)} disabled={busy}>Cancel</button>
            <button className="btn danger" style={{ whiteSpace: "nowrap" }} onClick={reset} disabled={busy}>{busy ? "Resetting…" : "Yes, start fresh"}</button>
          </span>
        </div>
      )}
    </Card>
  );
}
