import { useState, type ReactNode } from "react";
import type { Row } from "@sid/validation";
import { Card, PlatformTag } from "../components/ui";
import { Icon } from "../components/Icons";
import { Donut } from "../components/charts/Charts";
import { CountUp } from "../components/charts/base";
import { useData } from "../lib/useData";
import { ROLE_LABEL, useRole } from "../lib/role";
import { platformColor, seriesColor } from "../lib/colors";
import { NA, fmtNum, num, timeAgo } from "../lib/format";
import { useProgression } from "../lib/useProgression";
import { displayName, useProfile } from "../lib/profile";
import { Avatar } from "../components/Avatar";
import { ProfileTags } from "../components/Tags";
import { TagPicker } from "./TagPicker";
import { BorderPicker } from "./BorderPicker";
import { BorderFrame } from "../components/BorderFrame";
import { FramePicker } from "./FramePicker";
import { PictureButton, ProfileEditor, type EditorTab } from "./ProfileEditor";
import { BannerPicker } from "./BannerPicker";
import { BannerArt } from "../components/Banner";
import { BANNER_BY_ID, THEME_BY_ID, TAG_BY_ID, BORDER_BY_ID } from "@sid/shared";
import { SECTIONS } from "../sections";
import { favoriteWeekday, fmtDuration, heatmap, TIER_LABEL, type Achievement, type AchievementGroup } from "../lib/lifetime";
import { open } from "./common";
import { Paused } from "../lib/downtime";

type OwnData = { view: "own"; accounts: Row[]; history: Row[]; content: Row[]; link: { youtubeHandle: string | null; youtubeError: string | null } };
const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const int = (n: number) => Math.round(n).toLocaleString();

/** The banner at the top of Settings that opens the Lifetime page. */
export function LifetimeTeaser({ go }: { go(id: string): void }) {
  const p = useProgression({ pollMs: 15000 });
  const lv = p.level;
  return (
    <button className="card span-12 life-teaser" style={{ ["--i" as string]: 0 }} onClick={() => go("lifetime")}>
      <span className="life-aurora" aria-hidden />
      <span className="life-teaser-badge">LV {lv.level}</span>
      <span className="life-teaser-text">
        <b>Your Lifetime profile</b>
        <span>{p.local ? `${fmtDuration(p.activeMinutes)} in the app · ${lv.title} · achievements, streaks and your channels' all-time stats` : "Achievements, streaks and your channels' all-time stats"}</span>
      </span>
      <span className="life-teaser-go">Open <Icon name="lifetime" size={14} /></span>
    </button>
  );
}

/** "Lifetime": a stats profile of everything counted since the first launch, plus your linked channels' all-time numbers. */
export function LifetimeView({ email, go }: { email: string | null; go(id: string): void }) {
  const role = useRole();
  const s = useProgression({ syncFirst: true });
  const cloud = s.cloud;
  const lv = s.level;
  const ach = s.achievements;
  const st = s.streak;
  const best = s.days.filter((d) => d.activeMinutes > 0).reduce<(typeof s.days)[number] | null>((b, d) => (!b || d.activeMinutes > b.activeMinutes ? d : b), null);
  const unlocked = ach.filter((a) => a.done).length;
  const { profile } = useProfile();
  const name = displayName(profile, email);
  const [editing, setEditing] = useState<EditorTab | null>(null);
  const frame = profile?.borderId ? BORDER_BY_ID.get(profile.borderId) : undefined;
  const photo = profile?.customBannerOn ? profile.customBanner : null;
  const worn = !photo && profile?.bannerId ? BANNER_BY_ID.get(profile.bannerId) : undefined;
  const fav = favoriteWeekday(s.days);
  const topPages = Object.entries(s.pages).sort((a, b) => b[1] - a[1]).filter(([, v]) => v >= 30);
  const slices = topPages.slice(0, 6).map(([id, sec], i) => ({ label: SECTIONS.find((x) => x.id === id)?.label ?? id, value: Math.round(sec / 60), color: seriesColor(i) }));
  const rest = topPages.slice(6).reduce((a, [, v]) => a + v, 0);
  if (rest >= 60) slices.push({ label: "Other pages", value: Math.round(rest / 60), color: "var(--text-3)" });

  return (
    <div className="bento life">
      <section className={`card span-12 life-hero${worn || photo ? " has-banner" : ""}`} style={{ ["--i" as string]: 0 }}>
        {photo ? <span className="life-hero-banner photo"><img src={photo} alt="" /></span> : worn && <span className="life-hero-banner"><BannerArt banner={worn} /></span>}
        {profile && <button className="btn life-banner-edit" onClick={() => setEditing("banner")} title="Pick a banner">{photo ? "Your photo" : worn ? worn.name : "Add a banner"}</button>}
        {frame && <BorderFrame border={frame} />}
        <span className="life-aurora" aria-hidden />
        <span className="life-grid" aria-hidden />
        <div className="life-hero-main">
          <LevelRing level={lv.level} progress={lv.progress} />
          <div className="life-who">
            <div className="life-kicker">Lifetime profile</div>
            <div className="life-who-top">
              {profile ? <PictureButton email={email} size={52} /> : <Avatar src={null} name={name} size={52} />}
              <div className="life-name-col"><div className="life-name">{name}<ProfileTags profile={profile} role={role} /></div>
              {profile?.handle && <button className="life-handle" title="Change your @ handle" onClick={() => setEditing("handle")}>@{profile.handle}</button>}</div>
              <button className="btn life-edit" onClick={() => setEditing("name")}><Icon name="settings" size={14} />Edit profile</button>
            </div>
            <div className="life-title"><span className="life-rank">{lv.title}</span>{ROLE_LABEL[role]} · {s.since ? `counting since ${new Date(`${s.since}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}` : "counting from today"}</div>
            <div className="life-xp"><i style={{ width: `${Math.round(lv.progress * 100)}%` }} /></div>
            <div className="faint tiny">{fmtShort(lv.minutesToNext)} more in the app to reach level {lv.level + 1}{lv.bonus ? ` · +${fmtLevels(lv.bonus)} from achievements` : ""}</div>
          </div>
        </div>
        <div className="life-hero-stats">
          <HeroStat label="Total time in app" value={<CountUp value={s.activeMinutes} format={(n) => fmtDuration(n)} />} sub={`open ${fmtDuration(s.openMinutes)} incl. tray`} />
          <HeroStat label="Current streak" value={<><CountUp value={st.current} format={int} /><small> days</small></>} sub={`best ${st.longest} day${st.longest === 1 ? "" : "s"}`} flame={st.current >= 2} />
          <HeroStat label="Achievements" value={<><CountUp value={unlocked} format={int} /><small> / {ach.length}</small></>} sub="unlocked" />
        </div>
      </section>

      <div className="span-12 life-tiles">
        <Tile i={1} icon="clock" label="Days active" value={s.daysUsed} />
        <Tile i={2} icon="bolt" label="App opens" value={s.launches} />
        <Tile i={3} icon="saved" label="Things saved" value={cloud?.saved ?? null} />
        <Tile i={4} icon="notifications" label="Alerts received" value={cloud?.alerts ?? null} />
        <Tile i={5} icon="videos" label="Trends collected" value={cloud?.itemsCollected ?? null} hint="videos, streams and clips, all time" />
        <Tile i={6} icon="creators" label="Creators seen" value={cloud?.creatorsSeen ?? null} />
      </div>

      <Card span={8} i={7} title="Your year in the app" icon="recap" sub="Each square is a day; brighter means more time with the window in use.">
        <Heatmap days={s.days} />
      </Card>
      <Card span={4} i={8} title="Your rhythm" icon="gauge">
        <div className="life-facts">
          <Fact label="Favourite day" value={fav === null ? NA : DOW[fav]!} />
          <Fact label="Average on a day you use it" value={s.daysUsed ? fmtDuration(s.activeMinutes / s.daysUsed) : NA} />
          <Fact label="Biggest day" value={best ? `${fmtDuration(best.activeMinutes)}` : NA} sub={best ? new Date(`${best.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) : undefined} />
          <Fact label="Most-used page" value={slices[0]?.label ?? NA} />
          <Fact label="Feedback sent" value={cloud?.feedback == null ? NA : int(cloud.feedback)} />
        </div>
      </Card>

      <Channels go={go} />

      <Achievements list={ach} unlocked={unlocked} />
      <Card span={4} i={11} title="Where your time goes" icon="platforms" collapseKey="lifetime.time" sub="Minutes per page, all time.">
        {slices.length ? (
          <div className="life-donut">
            <Donut slices={slices} size={190} thickness={20} center={<div><div className="life-donut-big">{fmtDuration(slices.reduce((a, x) => a + x.value, 0))}</div><div className="faint tiny">on pages</div></div>} />
            <div className="legend" style={{ flexDirection: "column", alignItems: "flex-start" }}>{slices.map((x) => <span key={x.label}><i style={{ background: x.color }} />{x.label} · {x.value} min</span>)}</div>
          </div>
        ) : <div className="faint small">Not available yet. Use the app for a while.</div>}
      </Card>
      <Paused feature="lifetime.inventory" compact span={12}><Inventory /></Paused>
      {editing && <ProfileEditor email={email} start={editing} onClose={() => setEditing(null)} extraTabs={[{ id: "banner", label: "Banner", render: () => <Paused feature="profile.banner" compact><BannerPicker /></Paused> }, { id: "border", label: "Border", render: () => <Paused feature="profile.border" compact><BorderPicker /></Paused> }, { id: "frame", label: "Picture frame", render: () => <Paused feature="profile.frame" compact><FramePicker /></Paused> }, { id: "tags", label: "Tags", render: () => <Paused feature="profile.tags" compact><TagPicker /></Paused> }]} />}
      {cloud === null && (
        <div className="span-12 faint small life-note">Showing numbers counted on this PC. Cloud totals (saves, alerts, collected trends, and time from other PCs) appear after the latest backend update is deployed.</div>
      )}
    </div>
  );
}

/** "1 min 30 s", "12 min", "1 h 5 min". */
export function fmtShort(minutes: number): string {
  const sec = Math.max(0, Math.ceil(minutes * 60));
  if (sec < 60) return `${sec} s`;
  if (sec < 600 && sec % 60) return `${Math.floor(sec / 60)} min ${sec % 60} s`;
  return fmtDuration(Math.ceil(sec / 60));
}
/** 1.5 -> "1½ levels", 0.5 -> "½ level", 2 -> "2 levels". */
export function fmtLevels(n: number): string {
  const whole = Math.floor(n), half = n - whole >= 0.5;
  const txt = `${whole || !half ? whole : ""}${half ? "½" : ""}`;
  return `${txt} level${n === 1 || n === 0.5 ? "" : "s"}`;
}

/** Everything this login owns: banners (drops, rewards, specials) and unlocked themes. */
function Inventory() {
  const { profile } = useProfile();
  if (!profile) return null;
  const banners = profile.inventory.filter((i) => i.kind === "banner");
  const themes = profile.inventory.filter((i) => i.kind === "theme");
  const tags = profile.inventory.filter((i) => i.kind === "tag");
  const label = (id: string) => BANNER_BY_ID.get(id)?.name ?? THEME_BY_ID.get(id)?.name ?? TAG_BY_ID.get(id)?.name ?? BORDER_BY_ID.get(id)?.name ?? id;
  const kindLabel: Record<string, string> = { banner: "Banner", theme: "Theme", tag: "Tag", border: "Border" };
  const how: Record<string, string> = { drop: "Free drop", reward: "Achievement reward", special: "Special", unlock: "Unlocked", admin: "Given by staff" };
  return (
    <Card span={12} i={12} title="Inventory" icon="gift" collapseKey="lifetime.inventory" sub={`${banners.length} banner${banners.length === 1 ? "" : "s"} · ${tags.length} tag${tags.length === 1 ? "" : "s"} · ${profile.isVip ? "every theme (VIP)" : `${themes.length} theme${themes.length === 1 ? "" : "s"} unlocked, ${profile.themeUnlocksLeft ?? 0} unlock${profile.themeUnlocksLeft === 1 ? "" : "s"} left`}`}>
      {profile.inventory.length ? (
        <div className="inv-grid">
          {profile.inventory.map((i) => (
            <div key={i.itemId} className="inv-item"><b>{label(i.itemId)}</b><span className="faint tiny">{kindLabel[i.kind] ?? i.kind} · {how[i.source] ?? i.source}</span></div>
          ))}
        </div>
      ) : <div className="faint small">Nothing yet. Your first free banners arrive the next time the app checks.</div>}
    </Card>
  );
}

const GROUPS: AchievementGroup[] = ["Time", "Streaks", "Explorer", "Collector", "Your channels", "Community"];

/** All achievements, filterable by group and by unlocked / still to do, with the closest ones to unlock first. */
function Achievements({ list, unlocked }: { list: Achievement[]; unlocked: number }) {
  const [group, setGroup] = useState<AchievementGroup | "all">("all");
  const [show, setShow] = useState<"all" | "done" | "todo">("all");
  const rows = list
    .filter((a) => (group === "all" || a.group === group) && (show === "all" || (show === "done") === a.done))
    .sort((a, b) => Number(b.done) - Number(a.done) || b.progress - a.progress);
  const next = list.filter((a) => !a.done).sort((a, b) => b.progress - a.progress)[0];
  return (
    <Card span={8} i={10} title="Achievements" icon="creators" collapseKey="lifetime.achievements"
      sub={`${unlocked} of ${list.length} unlocked${next ? ` · closest next: ${next.label} (${Math.round(next.progress * 100)}%)` : " · all done!"}. Every one comes from your own real counts, and each adds half a level (big milestones a whole one).`}>
      <div className="life-ach-filters">
        <div className="seg" role="radiogroup" aria-label="Group">
          <button className={group === "all" ? "on" : ""} onClick={() => setGroup("all")}>All</button>
          {GROUPS.map((g) => <button key={g} className={group === g ? "on" : ""} onClick={() => setGroup(g)}>{g}</button>)}
        </div>
        <div className="seg" role="radiogroup" aria-label="Show">
          {(["all", "done", "todo"] as const).map((k) => <button key={k} className={show === k ? "on" : ""} onClick={() => setShow(k)}>{k === "all" ? "Everything" : k === "done" ? "Unlocked" : "To do"}</button>)}
        </div>
      </div>
      <div className="life-badges">
        {rows.map((a, i) => (
          <div key={a.id} className={`life-badge tier-${a.tier}${a.done ? " done" : ""}`} style={{ ["--i" as string]: i }} title={`${a.detail} · ${TIER_LABEL[a.tier]}`}>
            <BadgeRing progress={a.progress} done={a.done} />
            <div className="life-badge-label">{a.label}</div>
            <div className="faint tiny">{a.done ? `Unlocked · ${TIER_LABEL[a.tier]}` : `${a.detail} · ${Math.round(a.progress * 100)}%`}</div>
            {a.boost > 0 && <div className={`life-boost${a.done ? " got" : ""}`}>+{fmtLevels(a.boost)}</div>}
          </div>
        ))}
        {!rows.length && <div className="faint small">Nothing here yet.</div>}
      </div>
    </Card>
  );
}

/** Your own linked channels with their all-time numbers (YouTube's are lifetime totals from the channel itself). */
function Channels({ go }: { go(id: string): void }) {
  const q = useData<OwnData>({ view: "own" });
  const accounts = q.data?.accounts ?? [];
  const content = q.data?.content ?? [];
  const yt = accounts.find((a) => a["platform_id"] === "youtube");
  const tt = accounts.find((a) => a["platform_id"] === "tiktok");
  const [note, setNote] = useState<string | null>(null);
  const top = (p: string) => content.filter((c) => c["platform_id"] === p).sort((a, b) => (num(b["views"]) ?? 0) - (num(a["views"]) ?? 0))[0];
  const growth = (a: Row | undefined) => {
    if (!a) return null;
    const f = (q.data?.history ?? []).filter((h) => h["account_id"] === a["account_id"]).map((h) => num(h["followers"])).filter((v): v is number => v !== null);
    return f.length > 1 ? f[f.length - 1]! - f[0]! : null;
  };
  return (
    <div className="span-12 life-channels">
      <ChannelCard i={9} platform="youtube" title="YouTube" account={yt} top={top("youtube")} growth={growth(yt)} followersLabel="subscribers"
        empty={q.loading ? "Loading…" : <>
          <span>Not linked yet. Link your channel in Performance to add its all-time stats here.</span>
          <button className="btn primary" style={{ marginTop: 10 }} onClick={() => go("performance")}>Link YouTube</button>
        </>} />
      <ChannelCard i={10} platform="tiktok" title="TikTok" account={tt} top={top("tiktok")} growth={growth(tt)} followersLabel="followers"
        empty={<>
          <span>Not linked yet. Link it read-only to add your all-time TikTok stats here.</span>
          <Paused feature="link.tiktok" label="Linking TikTok" inline><button className="btn primary" style={{ marginTop: 10 }} onClick={() => { setNote("Opening TikTok in your browser…"); window.desktop.connectTikTok().catch(() => setNote("Couldn't start the TikTok sign-in. Try again.")); }}>Link TikTok</button></Paused>
          {note && <span className="faint tiny">{note}</span>}
        </>} />
      <SoonCard i={11} platform="twitch" title="Twitch" />
      <SoonCard i={12} platform="kick" title="Kick" />
    </div>
  );
}

function ChannelCard({ i, platform, title, account, top, growth, followersLabel, empty }: {
  i: number; platform: string; title: string; account: Row | undefined; top: Row | undefined; growth: number | null; followersLabel: string; empty: ReactNode;
}) {
  const extra = (account?.["extra"] ?? {}) as Record<string, unknown>;
  const followers = num(account?.["followers"]);
  const views = num(account?.["views"]);
  const likes = num(account?.["likes"]);
  const videos = num(extra["video_count"]);
  return (
    <section className={`card life-channel${account ? "" : " off"}`} style={{ ["--i" as string]: i, ["--pc" as string]: platformColor(platform) }}>
      <div className="life-channel-head"><PlatformTag id={platform} /><span className="faint tiny">{account ? `${String(account["handle"] ?? "")} · synced ${timeAgo(account["last_sync_at"])}` : ""}</span></div>
      {account ? (
        <>
          <div className="life-channel-big">{followers === null ? NA : <CountUp value={followers} format={int} />}<span>{followersLabel}</span></div>
          <div className="life-channel-row">
            <div><b>{platform === "youtube" ? fmtNum(views) : fmtNum(likes)}</b><span>{platform === "youtube" ? "lifetime views" : "lifetime likes"}</span></div>
            <div><b>{fmtNum(videos)}</b><span>videos</span></div>
            <div><b>{views !== null && videos ? fmtNum(views / videos) : NA}</b><span>avg views / video</span></div>
            <div><b className={growth !== null && growth > 0 ? "up" : ""}>{growth === null ? NA : `${growth >= 0 ? "+" : ""}${growth.toLocaleString()}`}</b><span>last 30 days</span></div>
          </div>
          {top && (
            <a href="#" className="life-top" onClick={(e) => { e.preventDefault(); open(top["url"]); }}>
              <span className="faint tiny">Most-viewed {title} upload</span>
              <span className="life-top-title">{String(top["title"] ?? "(untitled)")}</span>
              <span className="faint tiny">{fmtNum(top["views"])} views · {fmtNum(top["likes"])} likes</span>
            </a>
          )}
        </>
      ) : <div className="life-channel-empty faint small">{empty}</div>}
    </section>
  );
}

function SoonCard({ i, platform, title }: { i: number; platform: string; title: string }) {
  return (
    <section className="card life-channel off life-soon" style={{ ["--i" as string]: i, ["--pc" as string]: platformColor(platform) }}>
      <div className="life-channel-head"><PlatformTag id={platform} /></div>
      <div className="life-channel-empty faint small">Your own {title} channel's lifetime stats can be added here later.</div>
    </section>
  );
}

function LevelRing({ level: lv, progress }: { level: number; progress: number }) {
  const r = 54, C = 2 * Math.PI * r;
  return (
    <div className="life-ring">
      <svg viewBox="0 0 128 128" width="128" height="128">
        <defs>
          <linearGradient id="life-ring-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8b7bff" /><stop offset="0.5" stopColor="#22d3ee" /><stop offset="1" stopColor="#f472b6" /></linearGradient>
        </defs>
        <circle cx="64" cy="64" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="9" />
        <circle className="life-ring-arc" cx="64" cy="64" r={r} fill="none" stroke="url(#life-ring-g)" strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${Math.max(0.02, progress) * C} ${C}`} transform="rotate(-90 64 64)" />
      </svg>
      <div className="life-ring-inner"><span>LEVEL</span><b>{lv}</b></div>
    </div>
  );
}

function BadgeRing({ progress, done }: { progress: number; done: boolean }) {
  const r = 22, C = 2 * Math.PI * r;
  return (
    <svg className="life-badge-ring" viewBox="0 0 56 56" width="56" height="56">
      <circle cx="28" cy="28" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="5" />
      <circle cx="28" cy="28" r={r} fill="none" stroke={done ? "url(#life-ring-g)" : "var(--text-3)"} strokeWidth="5" strokeLinecap="round"
        strokeDasharray={`${progress * C} ${C}`} transform="rotate(-90 28 28)" />
      <text x="28" y="33" textAnchor="middle" fontSize="15" fill={done ? "var(--text)" : "var(--text-3)"}>{done ? "★" : `${Math.round(progress * 100)}%`.replace("100%", "★")}</text>
    </svg>
  );
}

function HeroStat({ label, value, sub, flame }: { label: string; value: ReactNode; sub: string; flame?: boolean }) {
  return (
    <div className="life-hero-stat">
      <div className="life-hero-label">{label}{flame && <span className="life-flame" aria-label="streak">●</span>}</div>
      <div className="life-hero-value">{value}</div>
      <div className="faint tiny">{sub}</div>
    </div>
  );
}

function Tile({ i, icon, label, value, hint }: { i: number; icon: string; label: string; value: number | null; hint?: string }) {
  return (
    <section className="card life-tile" style={{ ["--i" as string]: i, ["--tc" as string]: seriesColor(i - 1) }}>
      <span className="life-tile-ico"><Icon name={icon} size={16} /></span>
      <div className="faint tiny">{label}</div>
      <div className="life-tile-value">{value === null ? <span className="na">{NA}</span> : <CountUp value={value} format={int} />}</div>
      {hint && <div className="faint tiny">{hint}</div>}
    </section>
  );
}

function Fact({ label, value, sub }: { label: string; value: string; sub?: string | undefined }) {
  return <div className="life-fact"><span className="faint small">{label}</span><span className="life-fact-value">{value}{sub && <span className="faint tiny"> · {sub}</span>}</span></div>;
}

function Heatmap({ days }: { days: { date: string; activeMinutes: number }[] }) {
  const cols = heatmap(days.map((d) => ({ date: d.date, activeMinutes: d.activeMinutes, openMinutes: 0, launches: 0 })), new Date());
  const max = Math.max(30, ...days.map((d) => d.activeMinutes));
  const cell = 13, gap = 3;
  const months: { x: number; label: string }[] = [];
  cols.forEach((c, w) => {
    const first = c.find((d) => d.date.endsWith("-01"));
    if (first && w <= cols.length - 3) months.push({ x: w * (cell + gap), label: new Date(`${first.date}T12:00:00`).toLocaleDateString(undefined, { month: "short" }) });
  });
  const W = cols.length * (cell + gap), H = 7 * (cell + gap) + 18;
  return (
    <div className="life-heat">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Days the app was in use over the last year">
        {months.map((m) => <text key={`${m.x}-${m.label}`} x={m.x} y={10} className="life-heat-month">{m.label}</text>)}
        {cols.map((c, w) => c.map((d, i) => {
          const t = d.minutes / max;
          const fill = d.future ? "transparent" : d.minutes === 0 ? "var(--surface-2)" : `color-mix(in srgb, var(--accent) ${Math.round(25 + 75 * Math.min(1, t))}%, var(--accent-2))`;
          return (
            <rect key={d.date} className="life-heat-cell" x={w * (cell + gap)} y={18 + i * (cell + gap)} width={cell} height={cell} rx={3} fill={fill}
              style={{ ["--d" as string]: `${w * 12}ms`, opacity: d.minutes ? 0.35 + 0.65 * Math.min(1, t) : 1 }}>
              <title>{`${new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}: ${d.minutes ? fmtDuration(d.minutes) : "not used"}`}</title>
            </rect>
          );
        }))}
      </svg>
      <div className="legend life-heat-legend"><span>Less</span>{[0, 0.25, 0.5, 0.75, 1].map((t) => <i key={t} style={{ background: t === 0 ? "var(--surface-2)" : `color-mix(in srgb, var(--accent) ${Math.round(25 + 75 * t)}%, var(--accent-2))`, opacity: t ? 0.35 + 0.65 * t : 1 }} />)}<span>More</span></div>
    </div>
  );
}
