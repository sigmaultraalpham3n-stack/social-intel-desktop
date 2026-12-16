# Tasks

## Desktop and taskbar (2026-12-16, thread "Make desktop and taskbar pinning easier")
- [x] Installer Shortcuts page with a desktop icon checkbox (remembered on updates)
- [x] Settings card: Add to desktop / Repair, Pin to taskbar
- [x] Home screen "Keep Trendscope one click away" until pinned
- [x] Picture guide for pinning that ticks itself off
- [ ] Ship in the next release

## Profile upgrades (2026-12-15, thread "Build profile, handle and achievement upgrades")
- [x] Collapsible Achievements / Where your time goes / Inventory, and Analyze / System sidebar groups
- [x] Start-up home screen with update notice and Join Discord
- [x] Unique @ handles (16 chars, once a month), display names not unique
- [x] TikTok-style profile picture crop
- [x] Tags: Owner/Co-owner, VIP, Beta + 15 achievement tags, up to 3 shown
- [x] VIP custom banners from their own photo (branch claude/vip-photo-banner)
- [x] 20 animated banner borders, 4 free per week, never last week's (branch claude/banner-borders)
- [x] Social media follower achievements (first follower, 10, 100, ...) with varied rewards (branch claude/follower-achievements)
- [x] Display name wording, @ under the name in People/Records, admins change someone's @ (2026-12-16)
- [x] Easier inventory management incl. tags, borders, frames; bulk give too
- [x] Discord + TikTok / YouTube / Instagram buttons on the sign-in screen
- [x] Slower border animations
- [x] Animated profile picture frames (achievements, VIP and Beta exclusives)
- [ ] Jackson: deploy the backend and release 0.3.8 (USER_ACTIONS A59; covers A58, A57)
- [ ] Jackson: add TikTok / YouTube / Instagram links when the pages exist (A60)

## Downtime (2026-12-15, thread "Add owner Downtime controls")
- [x] Downtime menu (owner and co-owners): a switch and note for the whole app, every page, parts of pages and every account-linking flow
- [x] "Being fixed" cover with the note, live for everyone without an update; paused actions refused in the app and in the Edge Functions
- [x] Records > Downtime history (and the Activity log)
- [ ] Jackson: deploy the backend and release 0.3.5 (USER_ACTIONS A55)
- [ ] Standing: every new feature gets a Downtime entry (see CLAUDE.md)

## Scan more content (2026-12-15, thread "Scale up content scanning")
- [x] YouTube wide scan via channel feeds + videos.list batches, charts paginated, Twitch 800 streams
- [x] Automatic pruning + storage report, brakes on quota and database size
- [x] Privacy page on the website and the quota request guide
- [ ] Jackson: deploy the backend and release 0.3.4 (USER_ACTIONS A53)
- [ ] Jackson (optional): send Google's quota form (A54)
- [ ] After a day of running: check storage_report and job_runs for collect-youtube-feeds; tune feeds per run

## Owner lock, admin perks, bulk items, owner recovery (2026-12-15, thread "Protect owner account and expand admin perks")
- [x] Owner in People and Records, locked server-side for everyone but the owner (admin checks + table trigger)
- [x] Owner and co-owners get every cosmetic, VIP and Beta perk from their role, including future items
- [x] Records > Give items: many people x many items, logged
- [x] scripts/owner-recovery.mjs (no in-app backdoor)
- [ ] Jackson: merge, deploy, release 0.3.3 (USER_ACTIONS A51)

## Faster loading (2026-12-15, thread "Speed up app loading")
- [x] Smaller first-screen code, instant start with remembered sign-in, IndexedDB data cache, calmer start-up, database indexes (app 0.3.2, migration 20261215090000)
- [ ] Jackson: deploy the backend (A48) and release (A49) so the indexes and 0.3.2 go live

## Discord invite (2026-12-15, thread "Add Discord invite to the app")
- [x] Owner-set Discord invite (migration 000070), Join Discord strip on the Overview, Discord note on Feedback > Problem, setup card in Settings (app 0.3.1)
- [ ] Jackson: merge, then A48/A49, then paste a never-expiring invite (USER_ACTIONS A50)

## Merge everything (2026-12-15, thread "Merge all open pull requests")
- [x] All open pull requests merged into main in one combined branch (claude/project-thread-q1s8aq), conflicts resolved, app version 0.3.0, What's new entry
- [ ] Deploy backend and release 0.3.0 to everyone (Jackson, USER_ACTIONS A48-A49)


## Update rollout (2026-12-15, thread "Control update rollout and beta channel")
- [x] Rollout tables, rules and admin RPCs (migration 000060), sync-releases Edge Function, Updates page, updater follows the rollout, release workflow publishes held (branch claude/project-thread-84invi, stacked on claude/admin-records)
- [x] Merge (2026-12-15)
- [ ] Jackson: deploy, add the download page token, first release to everyone (USER_ACTIONS A48, A46, A49)

## Admin records and VIP (2026-12-15, thread "Add VIP payments and admin records")
- [x] Records tab, strikes, notes, VIP / Beta flags, admin log, Beta / VIP at account creation (branch claude/admin-records)
- [x] Messages: to everyone (shown on every Overview) and to one person (branch claude/admin-messages)
- [x] Username change by an admin with a message to the person; inventory editor (branch claude/admin-usernames-inventory, includes the profiles branch)
- [x] VIP payments ($2.99/month): built with the Buy button hidden until a payment link is set (branch claude/vip-payments)
- [ ] Stripe account, Payment Link, webhook secret (Jackson, later: USER_ACTIONS A45)
## Per-video analytics in Performance (2026-12-15, branch claude/performance-video-analytics)
- [x] YouTube Analytics client (per-video, channel 28 days, retention curve) + Google sign-in function, tests
- [x] Migration: own_video_analytics, views, tokens removed with the account
- [x] Expandable video rows, Audience row, retention chart, Not available reasons
- [ ] Google Cloud OAuth client + secrets, merge, deploy, connect (Jackson, USER_ACTIONS A41)

## Cut foreign content + reset (2026-12-15)
- [x] North America focus: US + Canada YouTube charts, stricter English rules, Twitch language/region tags (branch claude/project-thread-up0hg0-north-america)
- [x] English only filter + hide button on Trending Now, Emerging, Videos, Topics, Highlights (branch claude/project-thread-up0hg0-english-filter)
- [x] Start Discover fresh button for owner / co-owners, migration 20261215031000 + DB test (branch claude/project-thread-up0hg0-reset), app 0.2.2
- [ ] Deploy the backend (Jackson)
## Profiles, banners, themes and levels (2026-12-15)
- [x] Faster levels (90 s to L2, max 1 h per level), live 5-second counting, achievement boosts (½ / 1 level), level chip and level-up toast (branch claude/levels-boosts)
- [x] Profiles: unique username with filter and 14-day rule, picture, inventory, admin helpers, VIP/beta stubs (branch claude/profiles-inventory, migration 000040, 8 DB tests)
- [x] Banners: 50 generated + 13 special/reward banners, picker, 5-every-5-days drop UI, reward claims (branch claude/banners)
- [x] Themes: 34 themes, compact expandable picker in Settings, 10 free unlocks, VIP all (branch claude/themes)
- [x] Merge PRs (all merged 2026-12-15)
- [ ] Deploy and release 0.3.0 (Jackson, USER_ACTIONS A48-A49)


## Trendscope rename + website (2026-12-14)
- [x] Rename app, installer, shortcuts, Guide; keep appId, data folder and update feed (tests)
- [x] Discord setup + posts renamed; website built (docs/ in the download repo)
- [ ] Rename download repo, merge PRs, enable Pages, run Release 0.2.1 (Jackson, USER_ACTIONS A33-A37)
- [ ] Trailer with the new name (on hold, Jackson said not to render)

## Discord server
- [x] Setup tool, layout and all channel posts (`scripts/discord-setup`, tested against a mock API)
- [ ] Jackson creates the server and runs the tool (USER_ACTIONS A30)
## Public release 0.2.0 (2026-12-14)
- [x] Migration 000026: roles (member / co-owner), 100 people, access requests, clean slate per person, per-person limits (8 new DB tests)
- [x] manage-viewer roles + approve/deny, request-access function, per-person collect-own / tiktok-oauth / collect-tracked
- [x] Login request flow, People panel, Performance linking, 44 achievements, in-app Guide
- [x] Online updater from the public download repo + release workflow
- [x] Audit all 20 pages as owner, member and co-owner (no errors)
- [ ] Merge PRs 2-6, deploy 000026 + functions, make the download repo public, add secrets, run Release (Jackson)

## Shared logins and Lifetime 0.1.8 (2026-12-14)
- [x] Migration 000025: up to 10 viewers, usage_days / usage_pages + report_usage, get_viewers, viewer_details, my_lifetime (2 new DB tests)
- [x] manage-viewer: create with name, remove by id, set-password
- [x] Settings > Shared logins (expandable usage panels), usage sync every 5 min
- [x] Lifetime page + Settings banner (level, streaks, achievements, heatmap, channel lifetime stats)
- [ ] Deploy 000025 + manage-viewer and install 0.1.8 (Jackson, PC); send viewers the 0.1.8 installer

## App polish 0.1.7 (2026-12-14)
- [x] Sounds + volume, F11 full screen, speed slider, compact mode, data cache + lazy pages + prefetch
- [x] Settings usage graph (local), morning digest, live pop-ups for tracked accounts
- [x] Feedback tab, migration 000024, Edge Function send-feedback (Resend free plan)
- [x] What's new pop-up, Since you were last here, Export CSV, ? cheat sheet
- [x] Weekly Recap page + Monday pop-up; tray mini-view (top 3 trends)
- [ ] Deploy 000024 + send-feedback and install 0.1.7 (Jackson, PC)
- [ ] Resend account + RESEND_API_KEY / FEEDBACK_TO secrets (Jackson)

## US focus, tracked accounts, highlights (2026-12-14)
- [x] US / English focus for YouTube and Twitch collection (unit tests)
- [x] Tracked accounts: table, limit, views, collect-tracked, Tracked Accounts tab (unit + 3 DB tests)
- [x] Highlights: Twitch clip offsets, YouTube comment timestamps, collect-highlights, Highlights tab
- [ ] Deploy migration 000022 + collect-tracked + collect-highlights + updated collectors, install 0.1.4 (Jackson, PC)
- [x] Kick in Tracked Accounts (migration 000023, app 0.1.5; live status only, no clips/VODs in Kick's API)
- [ ] Kick developer app + KICK_CLIENT_ID / KICK_CLIENT_SECRET secrets (Jackson)
- [ ] Add the accounts Jackson wants to track (Jackson, in the app)

## Sharing (viewer role)
- [x] Migration 000021: owner/viewer roles in RLS, viewer alert copies, my_role/get_viewer (5 DB tests)
- [x] Edge Function manage-viewer; Settings > Share with one person; View-only UI
- [ ] Deploy 000021 + manage-viewer and install 0.1.3 (Jackson, PC)
- [ ] Create the viewer's login and send them the installer (Jackson)

## Step 1 — Environment
- [x] Inspect Windows version, Node, pnpm, Git, disk space
- [x] Install Node.js LTS + Git + pnpm (+ optional VS C++ Build Tools fallback for native modules)
- [x] Create repo and monorepo scaffold (pnpm workspaces, TS strict, ESLint, Prettier, Vitest)
- [x] Electron + Vite + React shell with secure defaults
- [x] secretlint pre-commit + CI + .gitignore for secrets
- [x] Launch shell on Jackson's PC and build NSIS installer
- [x] App icon (Step 8): new icon + persistent desktop shortcut (app 0.1.6)
- [ ] Install 0.1.6 on the PC and confirm icon + shortcut (Jackson)

## Step 2–3 — Research & architecture
- [x] Platform integration matrix
- [x] Architecture, database schema, roadmap drafts
- [ ] Jackson approval

## Step 4 — Backend
- [x] Migrations, RLS, owner claim (tested locally)
- [x] Apply migrations 1–3 to Jackson's Supabase project; owner user; sign-ups disabled
- [x] Push migrations 4–8 and deploy functions (scripts/deploy-backend.mjs)
- [x] Adapter SDK, rate limiter, budget guard (SQL), usage ledger
- [x] Supabase-backed BudgetGuard/CollectionStore/JobStore + Edge Function wrapper
- [x] Job runner with job_runs logging
- [x] pg_cron schedules + nightly roll-up/retention

## Step 5a — YouTube
- [x] Creator subscriber snapshots + creator score (000013), tested locally
- [x] Data-quality checks (000016), tested locally
- [ ] Deploy 000015–000016 (Jackson, PC)
- [x] Beginner user guide (docs/USER_GUIDE.md)
- [x] In-app updates from locally built installers (release:win)
- [ ] Build 0.1.1 on the PC and install it once by hand (first version that can self-update)
- [x] Editable refresh schedule and budget caps in Settings (000018)
- [x] Show data-quality flags (Platform Analytics + Overview) and creator scores (Rising Creators) in the app
- [x] Adapter + tests
- [x] collect-youtube Edge Function
- [x] Real data verified in production (537 items, 2026-12-13)

## Step 5b — Twitch
- [x] Adapter + tests (streams, clips)
- [x] collect-twitch Edge Function + schedule (migration 000009)
- [x] Jackson: Twitch keys (A7) + redeploy
- [x] Real data verified in production (385 items, 2026-12-13)

## Step 6 — Trend engine
- [x] v1 item scores, stages, confidence, hashtag topics, rule genres, genre popularity (migration 000010)
- [x] Deployed and verified on real data (922 items, 63 topics)
- [ ] Embedding-based cross-platform topics (with Step 7 AI)

## Step 8 — Desktop UI
- [x] Sign-in + encrypted session, data IPC, 9 sections on real data
- [ ] Verified on Jackson's PC
- [x] Saved, Notifications, item/topic history charts, app icon (2026-12-13)
- [x] Step 9 background: tray, close-to-tray, start with Windows, pause/resume collection, desktop pop-ups (2026-12-13)
- [ ] Remaining sections: AI Insights (needs Anthropic key)
