# Changelog

## 2026-12-14
- US / English focus: YouTube collects the US region only and keeps English-language videos with English titles from channels that are US-based or don't say (one extra free channels.list call per chart for channel country). Twitch asks for English streams (`language=en`), keeps English clips, and drops non-English titles. How many items were left out is logged per collection.
- Tracked Accounts (migration 000022, Edge Function collect-tracked, every 3 h at :31): add any public YouTube channel (`@handle`, link or UC… id) or Twitch channel (login or link) in the new Tracked Accounts tab. Latest uploads / VODs / clips / live stream are stored as normal items; YouTube subscriber history; live badge; up to 25 accounts (enforced in the database). The first lookup runs straight away when you add one. Owner-only writes; the viewer can read.
- Highlights (migration 000022, Edge Function collect-highlights, every 6 h at :50): timestamps of the most popular moments, from Twitch clip offsets (grouped, ranked by clip views) and timestamps quoted in the top 100 YouTube comments (grouped, weighted by likes). New Highlights tab with a timeline per video and click-to-open-at-that-time links; tracked accounts show their highlights inline. 30-day retention.
- Data-quality checks also watch collect-tracked and collect-highlights.
- Desktop app 0.1.4.

## 2026-12-13
- Share with one person (migration 000021, app 0.1.3): one view-only "viewer" login. The viewer reads all collected data and Performance stats and keeps their own saved items, alert switches and alerts (copied from the owner's alerts); they cannot see or change budgets, schedules, the pause switch, connected accounts or any shared data. Enforced by RLS; the app hides owner-only controls and shows "View only". Owner creates/removes the login in Settings > Share with one person (Edge Function manage-viewer). Deploy now pushes with `--include-all` so migrations from two machines can land out of order.
- Each page is wrapped in an error boundary: a broken page shows "Try again" instead of blanking the window.
- In-app updates: `pnpm.cmd release:win` builds the installer for the committed version (bumps are committed in the repo, so `git pull` stays clean); the installed app finds a newer installer in the PC's release folder and offers "Install now" (local only, nothing downloaded).
- Settings: editable refresh schedule (fixed list of safe, free intervals per collector) and monthly budget caps (total ≤ $20, provider ≤ total; enforced in the database). Migration 000018. Data-quality checks follow the chosen schedule.
- App: Rising Creators ranks by creator score and shows subscribers and daily growth (falls back to item scores until 000015 is deployed). Platform Analytics has a Data quality card; Overview System card shows open flags.
- Migration 000017: fix alerts generator (wrong column name made it fail, which also rolled back hourly trend scores because both ran in one cron command). Alerts now run in their own cron job at :42.
- docs/USER_GUIDE.md: beginner guide to using the app (sign-in, data freshness, what the numbers mean, updating, troubleshooting).
- Data-quality checks (migration 000016, renumbered from 000014, hourly at :50): flags collectors with no good run in 2.5x their schedule or 3 failures in a row (auto-resolves), failed SQL jobs, view jumps over 50x within 6h, and likes above views. Open flags in `v_data_quality`. Flags never change or delete data.
- Creator stats (migration 000015, renumbered from 000013): collect-youtube now records subscriber counts and avatars for creators seen in the last day (free channels.list, max 250/run, hidden counts stay "Not available"); hourly creator score from subscriber growth, item scores and size. `v_rising_creators` gains creator_score, followers, followers_per_day, follower_growth_rate, avatar_url.
- Background mode, saved items, trend history (migration 000013): tray icon with pause/resume of cloud collection, close-to-tray, start with Windows, Windows pop-ups for new alerts (checked every 5 min). Alerts are generated in SQL after every trend run (new emerging, rapid growth, saved things rising; daily dedupe; per-kind switches). Star button on items, videos, topics and creators; Saved tab; 14-day item and 30-day topic history charts. Notifications tab with unread badge.
- Performance tab: your own YouTube channel stats (public) and TikTok account (read-only sign-in).
- UI redesign: new dark design system with a light theme toggle (Settings and sidebar), SVG icon set, animated cards and charts (stream graph, momentum rings, donuts, gauge, bubble scatter, packed bubbles, heatmap, radar, histograms). Every tab has its own layout; Overview is a rich dashboard. Item lists fixed (rows no longer collapse), Twitch thumbnail templates filled in. Tabs without data sources show a styled "coming soon" card.
- Desktop app shows real data: sign-in, Overview, Trending Now, Emerging, Videos, Topics, Rising Creators, Genre Explorer, Platform Analytics.
- Trend engine v1: hourly item scores (velocity z-score, size, engagement), stages, confidence, hashtag topics, rule-based genres and genre popularity.
- Twitch collector: live streams hourly and top-game clips every 3 hours (free Helix API); new content type `clip`.
- First real YouTube collection (537 items). HTTP 404 now maps to `not_available`; YouTube category charts that don't exist in a region are skipped instead of marking the run partial.
- Migration 000008: settling a free (zero-cost) API call no longer fails the collection job.
- Migration 000007: explicit table grants for service_role/authenticated (hosted Supabase no longer grants them by default); CI mimics hosted default privileges. Deploy script confirms `secrets set` non-interactively.
- YouTube adapter and collect-youtube Edge Function, Supabase stores, schedules, 30-day YouTube retention, deploy script.
- Database schema, RLS, owner claim, budget enforcement in SQL with integration tests; adapter SDK and job runner with unit tests; Supabase CLI.
- Switched to pnpm 12 (lockfile regenerated, allowBuilds); first NSIS installer built on Windows.
- Monorepo scaffold, secure Electron shell (sidebar with 14 sections, window-state persistence), shared logger, IPC validation, CI, secret scanning.
- Phase 1 planning documents drafted: integration matrix, architecture, database schema, roadmap, user actions, known limitations, progress tracking.
