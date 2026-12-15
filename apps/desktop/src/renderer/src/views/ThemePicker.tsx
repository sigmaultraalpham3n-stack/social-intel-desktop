import { useEffect, useState } from "react";
import { FREE_THEME_UNLOCKS, THEMES, THEME_BY_ID, type ThemeDef } from "@sid/shared";
import { Icon } from "../components/Icons";
import { paintTheme, setThemeId, useThemeId } from "../lib/theme";
import { themeOpen, useProfile } from "../lib/profile";
import { play } from "../lib/sound";

/**
 * Settings > Appearance > Theme: compact (the current theme and a button) until you open it, then a grid of
 * every theme as a little rectangle in its own colours. Hover to preview. Free accounts unlock 10 themes of
 * their choice for good; VIP has every theme.
 */
export function ThemePicker() {
  const id = useThemeId();
  const { profile, act } = useProfile();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<ThemeDef | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "dark" | "light" | "mine">("all");
  const cur = THEME_BY_ID.get(id) ?? THEMES[0]!;
  const vip = Boolean(profile?.isVip);
  const left = profile?.themeUnlocksLeft ?? null;
  const owned = THEMES.filter((t) => themeOpen(profile, t.id)).length;

  // Leaving the grid (or closing it) ends any hover preview.
  useEffect(() => () => paintTheme(id), [id, open]);

  const choose = async (t: ThemeDef) => {
    setMsg(null);
    if (themeOpen(profile, t.id)) { setThemeId(t.id); play("toggle"); return; }
    if (!profile) { setMsg("More themes arrive with the latest backend update. Until then you can use Trendscope Dark and Light."); return; }
    setConfirm(t);
    paintTheme(t.id); // keep showing the theme being unlocked while the question is open
  };
  const unlock = async (t: ThemeDef) => {
    const err = await act({ action: "unlock-theme", id: t.id });
    setConfirm(null);
    if (err) { setMsg(err); play("error"); return; }
    setThemeId(t.id);
    play("success");
  };
  const list = THEMES.filter((t) => filter === "all" || (filter === "mine" ? themeOpen(profile, t.id) : t.mode === filter));

  return (
    <div className={`theme-picker${open ? " open" : ""}`}>
      <div className="theme-compact">
        <ThemeTile t={cur} on />
        <div className="theme-compact-text">
          <div>Theme</div>
          <div className="faint small">
            {THEMES.length} themes · {vip ? "VIP: every theme is yours" : profile ? `${owned} yours · ${left ?? 0} of ${FREE_THEME_UNLOCKS} free unlocks left` : "Dark and Light for now"}
          </div>
        </div>
        <button className="btn" onClick={() => { setOpen((v) => !v); setConfirm(null); setMsg(null); }} aria-expanded={open}>
          {open ? "Done" : "Browse themes"}<Icon name={open ? "close" : "layers"} size={14} />
        </button>
      </div>
      {open && (
        <div className="theme-panel">
          <div className="theme-panel-head">
            <div className="seg" role="radiogroup" aria-label="Show">
              {(["all", "dark", "light", "mine"] as const).map((k) => (
                <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{k === "all" ? "All" : k === "dark" ? "Dark" : k === "light" ? "Light" : "Yours"}</button>
              ))}
            </div>
            <span className="faint tiny">{vip ? "VIP unlocks every theme." : `Pick up to ${FREE_THEME_UNLOCKS} to unlock for good. VIP unlocks all of them.`} Hover a theme to preview it.</span>
          </div>
          {confirm && (
            <div className="theme-confirm">
              <span>Unlock <b>{confirm.name}</b>? It uses 1 of your {FREE_THEME_UNLOCKS} free unlocks ({left ?? 0} left) and stays yours.</span>
              <button className="btn primary" disabled={!left} onClick={() => void unlock(confirm)}>Unlock</button>
              <button className="btn" onClick={() => { setConfirm(null); paintTheme(id); }}>Cancel</button>
            </div>
          )}
          {msg && <div className="profile-msg bad">{msg}</div>}
          <div className="theme-grid" onMouseLeave={() => paintTheme(confirm?.id ?? id)}>
            {list.map((t) => (
              <ThemeTile key={t.id} t={t} on={t.id === id} locked={!themeOpen(profile, t.id)}
                onHover={() => { if (!confirm) paintTheme(t.id); }} onPick={() => void choose(t)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ThemeTile({ t, on = false, locked = false, onPick, onHover }: { t: ThemeDef; on?: boolean; locked?: boolean; onPick?(): void; onHover?(): void }) {
  return (
    <button className={`theme-tile${on ? " on" : ""}${locked ? " locked" : ""}`} style={{ background: t.bg, color: t.text, borderColor: on ? t.accent : undefined }}
      onClick={onPick} onMouseEnter={onHover} disabled={!onPick && !on} title={locked ? `${t.name} · locked` : t.name} aria-pressed={on}>
      <span className="theme-tile-name">{t.name}</span>
      <span className="theme-dots">
        <i style={{ background: t.accent }} /><i style={{ background: t.accent2 }} /><i style={{ background: t.sub }} />
      </span>
      {locked && <span className="theme-lock" style={{ color: t.sub }} aria-label="locked">🔒</span>}
    </button>
  );
}
