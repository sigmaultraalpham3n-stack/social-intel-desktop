import { useEffect, useState } from "react";
import type { LocalSettings, UsageInfo } from "@sid/validation";
import { Card } from "../components/ui";
import { Icon } from "../components/Icons";
import { Switch } from "../components/ui";
import { useFullscreen } from "../lib/fullscreen";
import { BarList } from "../components/charts/Charts";
import { SPEED_LABEL, SPEED_NOTE, setPrefs, usePrefs, type Prefs } from "../lib/prefs";
import { play } from "../lib/sound";
import { tabSeconds } from "../lib/tabtime";
import { SECTIONS } from "../sections";
import { seriesColor } from "../lib/colors";

function useLocalSettings() {
  const [local, setLocal] = useState<LocalSettings | null>(null);
  useEffect(() => {
    void window.desktop.settings.get().then(setLocal).catch(() => undefined);
    return window.desktop.on("settings-changed", () => { void window.desktop.settings.get().then(setLocal); });
  }, []);
  const patch = (p: Partial<LocalSettings>) => void window.desktop.settings.set(p).then(setLocal);
  return [local, patch] as const;
}


export function DisplayCard() {
  const prefs = usePrefs();
  const [full, setFull] = useFullscreen();
  return (
    <Card span={7} i={1} title="Display, sound and speed" icon="gauge" sub="Remembered on this PC.">
      <div className="setting">
        <div><div>Full screen</div><div className="faint small">Covers the whole screen, taskbar included. Press F11 any time to switch; Esc leaves it.</div></div>
        <Switch label="Full screen" on={full} onChange={setFull} />
      </div>
      <div className="setting">
        <div><div>Compact mode</div><div className="faint small">Tighter rows and cards so more fits on screen.</div></div>
        <Switch label="Compact mode" on={prefs.compact} onChange={(v) => setPrefs({ compact: v })} />
      </div>
      <div className="setting">
        <div style={{ flex: 1 }}>
          <div>Speed <span className="badge" style={{ marginLeft: 6 }}>{SPEED_LABEL[prefs.speed]}</span></div>
          <div className="faint small">{SPEED_NOTE[prefs.speed]}</div>
        </div>
        <div className="slider-wrap">
          <input type="range" className="slider" min={1} max={4} step={1} value={prefs.speed} aria-label="Speed"
            onChange={(e) => setPrefs({ speed: Number(e.target.value) as Prefs["speed"] })} />
          <div className="slider-ends faint tiny"><span>Flashy</span><span>Instant</span></div>
        </div>
      </div>
      <div className="setting" style={{ borderBottom: 0 }}>
        <div style={{ flex: 1 }}>
          <div><Icon name="volume" size={14} /> Sound volume <span className="badge" style={{ marginLeft: 6 }}>{prefs.volume === 0 ? "Off" : `${prefs.volume}%`}</span></div>
          <div className="faint small">Soft clicks, chimes for alerts and a sound when something is sent. 0 turns them off.</div>
        </div>
        <div className="slider-wrap">
          <input type="range" className="slider" min={0} max={100} step={5} value={prefs.volume} aria-label="Sound volume"
            onChange={(e) => setPrefs({ volume: Number(e.target.value) })} onPointerUp={() => play("success")} onKeyUp={() => play("tap")} />
          <div className="slider-ends faint tiny"><span>Off</span><span>Loud</span></div>
        </div>
      </div>
    </Card>
  );
}

const hourLabel = (h: number) => new Date(2026, 0, 1, h).toLocaleTimeString([], { hour: "numeric" });

export function DigestCard() {
  const [local, patch] = useLocalSettings();
  const [note, setNote] = useState<string | null>(null);
  return (
    <Card span={5} i={2} title="Pop-ups" icon="notifications" sub="Windows notifications, even when the app is in the tray.">
      <div className="setting">
        <div><div>Morning digest</div><div className="faint small">Top 5 breakouts, once a day at the hour you pick (or when the app next runs, up to 6 hours later).</div></div>
        <Switch label="Morning digest" on={local?.dailyDigest ?? true} disabled={!local} onChange={(v) => patch({ dailyDigest: v })} />
      </div>
      <div className="setting">
        <div><div>Digest time</div><div className="faint small">{note ?? "Your PC's local time."}</div></div>
        <span style={{ display: "flex", gap: 6 }}>
          <select aria-label="Digest time" value={local?.digestHour ?? 9} disabled={!local} onChange={(e) => patch({ digestHour: Number(e.target.value) })}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
          </select>
          <button className="btn" onClick={() => void window.desktop.digestNow().then((r) => setNote(r.shown ? "Sent a preview pop-up." : "No trend data to show yet.")).catch(() => setNote("Couldn't load trends. Try again."))}>Preview</button>
        </span>
      </div>
      <div className="setting">
        <div><div>Weekly recap</div><div className="faint small">Every Monday at the digest time: what grew most over the week. Opens the Weekly Recap page.</div></div>
        <Switch label="Weekly recap" on={local?.weeklyRecap ?? true} disabled={!local} onChange={(v) => patch({ weeklyRecap: v })} />
      </div>
      <div className="setting" style={{ borderBottom: 0 }}>
        <div><div>Tracked account goes live</div><div className="faint small">Checked every 5 minutes against the latest tracked-account data (refreshed by the cloud every 3 hours, or when you press Refresh on Tracked Accounts).</div></div>
        <Switch label="Live alerts" on={local?.liveAlerts ?? true} disabled={!local} onChange={(v) => patch({ liveAlerts: v })} />
      </div>
    </Card>
  );
}

const fmtMin = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim());
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** App usage on this PC: daily open vs in-use minutes (last 14 days), time per page, and live memory / CPU. */
export function UsageCard() {
  const [u, setU] = useState<UsageInfo | null>(null);
  const [tabs] = useState(tabSeconds);
  useEffect(() => {
    const load = () => void window.desktop.usage().then(setU).catch(() => undefined);
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, []);
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (13 - i));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const row = u?.days.find((x) => x.date === key);
    return { key, label: DOW[d.getDay()]!, day: d.getDate(), open: row?.openMinutes ?? 0, active: row?.activeMinutes ?? 0 };
  });
  const max = Math.max(30, ...days.map((d) => d.open));
  const today = days[days.length - 1]!;
  const week = days.slice(-7).reduce((s, d) => s + d.active, 0);
  const tabRows = Object.entries(tabs).sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([id, sec], i) => ({ key: id, label: SECTIONS.find((s) => s.id === id)?.label ?? id, value: Math.round(sec / 60), color: seriesColor(i) }));
  const W = 560, H = 150, bw = W / days.length;
  return (
    <Card span={12} i={3} title="App usage on this PC" icon="platforms" sub="Counted on this computer only; nothing is sent anywhere.">
      <div className="usage">
        <div className="usage-stats">
          <div><div className="faint tiny">In use today</div><div className="usage-big">{fmtMin(today.active)}</div><div className="faint tiny">open {fmtMin(today.open)}</div></div>
          <div><div className="faint tiny">In use, last 7 days</div><div className="usage-big">{fmtMin(week)}</div></div>
          <div><div className="faint tiny">Memory now</div><div className="usage-big">{u?.memoryMb == null ? "Not available" : `${u.memoryMb} MB`}</div><div className="faint tiny">{u ? `${u.processes} processes` : ""}</div></div>
          <div><div className="faint tiny">CPU now</div><div className="usage-big">{u?.cpuPercent == null ? "Not available" : `${u.cpuPercent}%`}</div><div className="faint tiny">{u ? `running ${fmtMin(u.uptimeMinutes)}` : ""}</div></div>
        </div>
        <div className="usage-chart">
          <svg className="chart" viewBox={`0 0 ${W} ${H + 30}`} width="100%" role="img" aria-label="Minutes the app was open and in use per day, last 14 days">
            {[0.5, 1].map((f) => <line key={f} x1={0} x2={W} y1={H - f * H} y2={H - f * H} stroke="var(--grid)" />)}
            <text x={2} y={10}>{fmtMin(max)}</text>
            {days.map((d, i) => {
              const x = i * bw + bw * 0.18, w = bw * 0.64;
              const ho = (d.open / max) * H, ha = (d.active / max) * H;
              return (
                <g key={d.key} style={{ ["--i" as string]: i }}>
                  <title>{`${d.label} ${d.day}: open ${fmtMin(d.open)}, in use ${fmtMin(d.active)}`}</title>
                  <rect className="grow-y" x={x} y={H - ho} width={w} height={ho} rx={4} fill="var(--accent-soft)" stroke="color-mix(in srgb, var(--accent) 40%, transparent)" />
                  <rect className="grow-y" x={x} y={H - ha} width={w} height={ha} rx={4} fill="var(--accent)" />
                  <text x={x + w / 2} y={H + 14} textAnchor="middle">{d.label}</text>
                  <text x={x + w / 2} y={H + 26} textAnchor="middle">{d.day}</text>
                </g>
              );
            })}
          </svg>
          <div className="legend"><span><i style={{ background: "var(--accent)" }} />In use (window focused)</span><span><i style={{ background: "var(--accent-soft)" }} />Open (including tray)</span></div>
        </div>
        <div className="usage-tabs">
          <div className="faint tiny" style={{ marginBottom: 6 }}>Most-used pages (minutes)</div>
          {tabRows.length ? <BarList rows={tabRows} format={(v) => `${v} min`} /> : <div className="faint small">Not available yet. Use the app for a while.</div>}
        </div>
      </div>
    </Card>
  );
}
