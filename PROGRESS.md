# Progress

<<<<<<< HEAD
## Handles, inventory, social links, frames (2026-12-16, same thread, app 0.3.8)
- PR #40 display name wording; HandleForm under the email in Settings, @ handle tab in Edit profile, Lifetime @ opens it.
- PR #41 migration 20261216000010: get_records returns handle, public.admin_set_handle (logged set_handle), admin_rename message wording; HandleAdminForm in Records/People; @handle replaces email in admin rows. Downtime admin.handle.
- PR #42 slower .bframe-* animations.
- PR #43 InventoryEditor rewrite (kind chips, search, multi-give via bulkGive), BULK_ITEMS by kind incl. tags/borders/frames, itemId regex widened. Downtime admin.inventory.
- PR #44 migration 20261216000020: community_config tiktok/youtube/instagram_url, public.public_links (anon), admin_set_social_link; shared/social.ts (SOCIALS, normalizeSocial); CommunityViews SocialRow on Login; DiscordSetupCard is now "Community links". Downtime login.socials.
- PR #45 migration 20261216000030: frame kind, 22 frames (shared FRAMES), profiles.frame_id, equip_frame, app.sync_exclusive_frames, my_profile frameId; components/Avatar.tsx AvatarFrame (.aframe-* CSS), views/FramePicker.tsx. Downtime profile.frame.
- Screens: /mnt/project-files/pc-app/screens/signin-socials/ and picture-frames/ (mock-patch-socials.js, mock-patch-frames.js + shoot-socials.cjs, shoot-frames.cjs).
=======
## Desktop and taskbar (2026-12-16, thread "Make desktop and taskbar pinning easier", branch claude/project-thread-ot0v6c)
- Done: installer Shortcuts page (desktop icon checkbox, remembered for updates; Start menu always), Settings > Desktop and taskbar card, home screen nudge, picture pin guide that detects the pin (reads %APPDATA%\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar), main/shortcuts.ts + IPC shortcuts:status / shortcuts:add-desktop, Downtime "shortcuts" and "home.pin".
- Version not bumped here: it ships in the next release (0.3.8 is being prepared in parallel). Screens: /mnt/project-files/pc-app/screens/shortcuts/.
- Installer test-built in the cloud (fake wine, see memory) and the new page compiles; not yet clicked through on a real PC.
>>>>>>> claude/avatar-frames

## Profile upgrades (2026-12-15, thread "Build profile, handle and achievement upgrades", apps 0.3.6 and 0.3.7)
- PR #32 collapsible: Card `collapseKey` (components/ui.tsx useFolded, localStorage ui.folded) on Lifetime Achievements / Where your time goes / Inventory; Sidebar NavGroup folds Analyze and System (open page stays visible).
- PR #33 home screen: components/HomeScreen.tsx shown once per launch (sessionStorage ui.homeSeen) over the loading app; update check + install, Join Discord (owner-set invite, hidden if overview.discord paused), Start app. Downtime "home".
- PR #34 @ handles: migration 20261215150000_handles (profiles.handle unique lower(), app.name_problem/handle_problem/pick_handle/set_handle, backfill, public.set_my_handle 30-day rule, username unique index dropped). Settings > Account HandleForm; Lifetime shows @ under the name. Downtime profile.handle.
- PR #35 picture crop: components/Cropper.tsx (CropModal, portalled to body, reads files as data: URLs because CSP blocks blob:), ProfileEditor PictureButton on Lifetime / Edit profile / Settings.
- PR #36 tags: migration 20261215160000_tags (cosmetic kinds tag + border, 15 reward tags, profiles.tags max 3, public.set_my_tags); shared TAGS catalog; components/Tags.tsx, views/TagPicker.tsx; LevelChip claims tags. Downtime profile.tags.
- PR #37 VIP photo banners: migration 20261215170000 (profiles.custom_banner/custom_banner_on, set_my_custom_banner, equip_banner takes it off); BannerPicker PhotoBanner + BANNER_CROP 1440x400. Downtime profile.photo-banner.
- PR #38 borders: migration 20261215180000 (20 drop borders, border_drops, app.border_week Monday weeks, app.border_drop 4/week never last week's, equip_border); shared DROP_BORDERS; components/BorderFrame.tsx (.bframe-* CSS), views/BorderPicker.tsx. Downtime profile.border.
- PR #39 follower achievements (app 0.3.7): lib/lifetime.ts FOLLOWER_STEPS (yt/tt 1..100K), useProgression reads view "own" followers late; migration 20261215190000 seeds 8 banners, 11 tags, 9 reward borders; earnedRewards covers borders.
- Screens: /mnt/project-files/pc-app/screens/profile-upgrades/ (mock-patch-profile-upgrades.js + shoot-profile-upgrades.cjs <out> <scale> <test image>, shoot-photo-banner.cjs, shoot-borders.cjs).

## Downtime (2026-12-15, branch claude/project-thread-pvdxwq, app 0.3.5)
- Migration 20261215140000_downtime: app.downtime (feature id pk, note <= 500, started_at/by); public.downtime_status() (anon + authenticated; `by` email only for admins), public.admin_set_downtime(feature, on, note, label) (owner/co-owner; logs downtime_on / downtime_note / downtime_off with label, note, minutes paused), public.admin_downtime_history(limit). Feature ids are free-form (regex), so new features need no migration.
- packages/shared/src/downtime.ts: DOWNTIME_FEATURES registry (whole app, every page, parts of pages, account linking, profile, admin), pauseFor() (feature, its page, or "all"), CHANNEL_FEATURES / PROFILE_ACTION_FEATURES (IPC actions refused while paused).
- Desktop main: main/downtime.ts (status with 10 s cache, guardDowntime() before every IPC handler, admins never blocked), IPC downtime:status, admin:set-downtime, admin:downtime-history. Renderer: lib/downtime.tsx (DowntimeProvider polls every 20 s while visible + on focus + page change, remembers last answer in localStorage ui.downtime; <Paused> cover, compact and inline variants; admins get "Open anyway"), views/DowntimeView.tsx (sidebar "Downtime", adminOnly), Records > Downtime tab, Activity log lines, sidebar wrench on paused pages.
- Edge: runtime.downtimePause(); google-oauth (POST and callback), tiktok-oauth, send-feedback, request-access refuse paused flows (also for older app copies).
- Tests: packages/shared/src/downtime.test.ts, main/downtime.test.ts, packages/database/src/downtime.integration.test.ts. Screens: /mnt/project-files/pc-app/screens/downtime/ (mock-patch-downtime.js + shoot-downtime.cjs).

## Scan more content, stay under 500 MB (2026-12-15, branch claude/project-thread-bm29jw, app 0.3.4)
- Migration 20261215120000_scale_scanning: public.youtube_channel_pool (service role only) + svc_scan_guard / svc_pool_seed / svc_pool_add / svc_pool_unknown / svc_pool_set_countries / svc_pool_expand_batch / svc_pool_feed_batch / svc_pool_feed_results / svc_pool_countries; app.prune_storage() (cron prune-storage 03/09/15/21 :20 UTC); public.storage_report(); schedule options/cron/get_collection_schedules gain collect-youtube-feeds (30 min, minute 2/32); collect-youtube default 120; check_data_quality watches the new job and prune-storage.
- Edge: collect-youtube-feeds.ts (+ scan-plan.ts brakes), collect-youtube pages + knownCountries, collect-twitch TWITCH_SCAN. Integrations: youtube/feeds.ts (feed parser, featured channels, mapLimited), YoutubeAdapter kinds charts(pages) and videos(ids).
- Desktop: Settings schedule card lists "YouTube wide scan"; 0.3.4 What's new.
- DB size before the change (2026-12-15 15:15 UTC): 147 MB; item_scores 71 MB (135k rows), creator_scores 32 MB (88k rows), everything else under 7 MB each. Follow-up migration 20261215130000 prunes creator_scores to 2 days, hourly item scores to 12 h, and runs prune-storage hourly.

## Owner lock, admin perks, bulk give, owner recovery (2026-12-15, branch claude/project-thread-jxvd85, app 0.3.3)
- Migration 20261215000080: app.perks_by_role(uuid) (owner/co-owner); app.is_vip / app.is_beta now true for them; app.owns_item(uuid, item) and app.owned_items(uuid) (inventory rows + every non-free cosmetic with source 'role' for admins); my_profile (adds perksByRole, inventory from owned_items), equip_banner / set_my_theme use owns_item; my_status adds byRole; get_records wraps the old function (renamed get_records_base, not callable by people) and adds perksByRole + locked; admin_inventory adds perksByRole + catalogSize; trigger app.guard_owner_row on account_status, profiles, inventory, username_history, banner_drops, update_rollout_people; public.admin_bulk_give(uuid[], text[]) -> {people, given, alreadyHad, skipped[]} logging inventory_add_bulk per person + bulk_give summary (target null).
- Desktop: IPC admin:bulk-give; views/BulkGive.tsx (Records > Give items); owner row in Settings > People (ViewersCard OwnerRow); Records lock badge/notice and "comes with their role"; InventoryEditor says "Has everything" for admins; VipCard byRole.
- scripts/owner-recovery.mjs (+ test): `supabase db query --remote --file` with dollar-quoted values; targets app.owner, so it works whatever the email is. Tested against the Supabase Postgres image with GoTrue tables simulated.
- Tests: packages/database/src/owner-perks.integration.test.ts (4), views/bulkgive.test.ts, scripts/owner-recovery.test.mjs. Screens: /mnt/project-files/pc-app/screens/owner-lock/.

**Current phase:** 2026-12-15 (later): every open PR merged into main via claude/project-thread-q1s8aq; app 0.3.0; waiting for Jackson to deploy (USER_ACTIONS A48) and release 0.3.0 to everyone (A49). Before that: 2026-12-15: profiles, banners, themes and faster levels built (4 PRs), waiting for merge + deploy. Earlier: YouTube + Twitch collecting in production. 2026-12-14: US/English focus, Tracked Accounts and Highlights built (branch claude/project-thread-5lsx6t, migration 000022, app 0.1.4), waiting for deploy. Updated 2026-12-15.

## Faster loading (2026-12-15, thread "Speed up app loading", app 0.3.2)
- Renderer: electron.vite.config.ts renderer build.minify; lib/errors.ts holds clean() (ViewersCard re-exports it); views/DiscordSetupCard.tsx split out of CommunityViews so the main chunk has no zod. Main chunk 1,035 kB -> 329 kB. Keep first-screen imports (App, Overview, Messages, Sidebar, LevelChip, CommunityViews) free of admin views and of value imports from @sid/validation.
- App.tsx: remembered auth (localStorage ui.lastAuth, only owner/co_owner/viewer), warmUp waits for pageLoadsInFlight()==0 then 2 workers. lib/useData.ts: IndexedDB "trendscope-cache" store "queries", hydrateDataCache() before render in main.tsx (800 ms cap), old cache.v1: localStorage keys removed.
- Main: tray menu built without backend calls at start, full one after 12 s; status query fully parallel.
- Migration 20261215090000_faster_loading.sql: indexes only + analyze. Needs Jackson's deploy (A48) and a release.

## Discord invite (2026-12-15, branch claude/project-thread-ctyhtz, app 0.3.1)
- Migration 20261215000070_community_links.sql: app.community_config (one row, discord_invite with a discord.gg / discord.com/invite check), public.community_links() (owner + approved viewers), public.admin_set_discord_invite(text) (owner only, logs set_discord_invite).
- IPC community:links, community:open-discord (main opens only a checked invite), admin:discord-invite. Validation: DISCORD_INVITE_RE, normalizeDiscordInvite.
- Renderer views/CommunityViews.tsx: DiscordStrip (Overview bottom, hide 30 days via localStorage sid.discordStripHiddenAt), DiscordProblemNote (Feedback > Problem), DiscordSetupCard (Settings, owner only). Styles in styles/admin.css (.discord-*).
- Screenshots: /mnt/project-files/pc-app/screens/discord/ (mock-patch-discord.js + shoot-discord.cjs). Waiting on Jackson: merge, A48/A49, A50.

## Merge-all (2026-12-15)
- Combined branch merged PRs 9, 16-23 (levels, profiles, banners, themes, Records 11, messages 15, usernames/inventory 20, VIP 21, rollout 22, Google steps 23). Conflicts were mostly import lists, IPC channel lists, Edge Function lists (build.mjs, deploy-backend.mjs now include vip-webhook AND sync-releases) and docs. Release notes link https://trendscopeapp.github.io/. Rollout USER_ACTIONS renumbered A46/A47.

## Profiles, banners, themes and levels (2026-12-15)
- Branch per feature, each PR against main and containing the previous one: claude/levels-boosts -> claude/profiles-inventory -> claude/banners -> claude/themes. Not deployed yet (USER_ACTIONS A38-A39).
- Levels (renderer lib/lifetime.ts): gaps 1.5, 2, 5, 8, 12, 15, 20 … 55, 60 min, then +3 min per level, capped at 180; `level(minutes, bonus)`, `progression(stats)` (boosts: common/rare 0.5, epic/legendary 1, level achievements 0). Main usage.ts samples focus every 5 s (`tick`) and reports `pendingActiveSeconds`. lib/useProgression.ts merges local + cloud usage; components/LevelChip.tsx (header chip, level-up toast, reward-banner claims).
- Profiles (migration 20261215000040): public.profiles, username_history, cosmetics (catalog seeded from packages/shared/src/cosmetics.ts), inventory (revoked rows kept), banner_drops (5-day periods since epoch). RPCs my_profile, set_my_username, set_my_avatar, equip_banner, unlock_theme, set_my_theme, claim_rewards. Admin helpers (service role / definer callers that check app.is_admin): app.set_username, app.grant_item, app.revoke_item, app.username_problem/ok. VIP/beta only via app.is_vip/app.is_beta (stubs here; real ones in 20261215000050 from the "Add VIP payments and admin records" thread). Username rules in packages/shared/src/profile.ts (a test keeps the SQL lists in step). IPC profile:get / profile:act; renderer lib/profile.tsx (ProfileProvider, theme sync), views/ProfileEditor.tsx, components/Avatar.tsx.
- Banners: components/Banner.tsx draws each BannerDef as SVG (8 patterns); views/BannerPicker.tsx (drop + countdown, owned, still to find); lib/rewards.ts earnedRewards().
- Themes: lib/theme.ts (ui.colorTheme, paintTheme sets 15 CSS tokens on <html> for non-default themes, data-theme = mode); views/ThemePicker.tsx in Settings > Appearance.
- Screenshots (sample data): /mnt/project-files/pc-app/screens/profiles/; mock patch + scripts in /mnt/project-files/pc-app/showcase/scripts/ (mock-patch-profiles.js, shoot.cjs, steps-banners.cjs, steps-themes.cjs).

## Per-video analytics 2026-12-15 (branch claude/performance-video-analytics)
- Migration 20261215000101: own_video_analytics (latest lifetime analytics + retention curve per person and video, personal RLS), v_own_content gains analytics columns (shares fall back to YouTube Analytics), v_own_accounts.analytics_linked, v_own_video_history, trigger deleting Vault tokens when a connected account is removed.
- backend/integrations own/youtube-analytics.ts (Google OAuth, reports API: per-video for up to 200 videos in one call, channel 28 days, retention curve). Edge Function google-oauth (same state flow as tiktok-oauth; links the channel and sets performance_links to the channel id). collect-own: OAuth-linked channels keep scopes/status; analytics pass in youtube-analytics-sync.ts (curves for the 10 newest, max daily).
- Desktop: IPC own:connect-youtube, data view own_video (history + curve). Performance: Connect YouTube Analytics, Audience row, expandable rows (views/VideoDetail.tsx), lib/videoStats.ts (tests). No app version bump in this branch (other feature branches run in parallel; bump at release).
- Waiting on Jackson: USER_ACTIONS A41 (Google client + secrets), merge, deploy.

## Cut foreign content (2026-12-15, branch claude/project-thread-up0hg0-north-america)
- Why foreign content still came through after the 2026-12-14 focus: YouTube channels that don't say their country were kept on the benefit of the doubt (most foreign channels in the US chart), titles mixing English with a few non-Latin letters passed the 85% Latin rule, Hinglish / Indonesian / Turkish titles had no word list, descriptions were never checked, and Twitch streams set to "English" but tagged Español/Brasil passed.
- Now: `packages/shared/src/language.ts` (englishVerdict english|foreign|unsure, looksEnglish, tagLooksEnglish) + `backend/integrations/src/focus/language.ts` (northAmericaFocus: language code, title, tags, description, country in US/CA, strict mode = English evidence required when the country is unknown). collect-youtube reads US + CA (YOUTUBE_REGIONS), focus "na-en" ("us-en" still accepted). collect-twitch 3 pages. Foreign hashtags/tags not stored.
- English only filter (branch claude/project-thread-up0hg0-english-filter, stacked on the North America branch): renderer `lib/english.ts` (localStorage `filter.language` = {englishOnly, hidden[] of item:<id>/topic:<id>}, useSyncExternalStore), `components/LanguageFilter.tsx` (tick box + counts + HideButton). Used in ItemsView (Trending Now, Emerging, Videos), TopicsView, HighlightsView. Search and Overview are not filtered.
- Discover reset (branch claude/project-thread-up0hg0-reset, stacked on the filter branch; app 0.2.2): migration 20261215031000_discover_reset.sql (public.reset_discover admin-checked, 10-minute cooldown, app_state discover_reset {at,by,items,topics}; app.invoke_function_with(name, body); one-off cron job discover-reset-followup runs app.discover_reset_followup every minute until 4 min after the reset, then compute_trends + collect-highlights and unschedules itself, gives up after 30 min; public.discover_reset_info). Desktop: IPC discover:reset (payload {confirm:"RESET"}) / discover:reset-info, views/ResetCard.tsx in Settings (admins), clears the local data cache after a reset. Migration file uses a time-based number to avoid clashing with migrations from parallel threads.

## Update rollout (2026-12-15, branch claude/project-thread-84invi, stacked on claude/admin-records)
- Migration 000060: app.update_rollouts (version, beta_at, everyone_at, paused, note, github_* sync state), app.update_rollout_people (hand-picked), app.client_versions (version each app last reported). app.rollout_allows: not paused and (everyone_at passed, or beta_at passed and is_beta / owner / co-owner, or hand-picked). RPCs my_update_check(current) -> {allowed, blocked, beta} (records the version; approved people only), admin_get_rollouts, admin_set_rollout (logged "rollout"), admin_rollout_person (logged), svc_rollouts / svc_rollout_synced. Cron sync-releases every 10 minutes.
- Edge Function sync-releases (backend/edge/src/sync-releases.ts + pure planSync in release-sync.ts): with secret GITHUB_RELEASES_TOKEN, makes versions out for everyone normal releases and the newest of them "latest"; others with a rollout row stay pre-releases; versions without a row untouched. Callers: cron secret or owner / co-owner. scripts/set-release-token.mjs stores the token (hidden input).
- Updater (main/updater.ts): candidates = download page latest (unless blocked) + allowed versions, newest first; held versions fetched via releases/tags/v<version> with allowPrerelease; UpdateInfo.early. main/rollout.ts: IPC rollout:get/set/person/sync; lists releases from the public GitHub API.
- Renderer: Updates section (adminOnly, System group) views/UpdatesView.tsx; UpdateBanner shows "Early access". Release workflow input send_to: held (default, --prerelease --latest=false) | everyone-now.
- Tests: rollout.integration.test.ts (4), release-sync.test.ts, updater and validation tests, updates.test.ts. Screens (sample data): /mnt/project-files/pc-app/screens/updates/; mock-patch-updates.js + shoot-updates.cjs in showcase/scripts.

## VIP payments (2026-12-15, branch claude/vip-payments on top of claude/admin-usernames-inventory)
- Jackson chose (card) "Build it, no payments yet": no provider account. Buy button appears only when the owner saves a payment link (app.vip_config via admin_set_vip_links, owner only).
- Migration 000053: app.vip_config, account_status.vip_customer_id / vip_subscription_id, public.vip_payments (event_id unique), svc_record_vip_event (matches by user id, then customer id, then email; sets vip_paid_at and the "+" unless already VIP; alerts rule_kind 'vip_payment' to owner + co-owners; logs vip_paid / vip_cancelled), vip_offer, admin_vip_payments.
- Edge Function vip-webhook (backend/edge/src/vip-webhook.ts + stripe.ts: manual Stripe signature check, events checkout.session.completed, invoice.paid subscription_cycle, customer.subscription.deleted, charge.refunded). Needs secret STRIPE_WEBHOOK_SECRET; refuses everything without it.
- App: views/VipViews.tsx (VipCard in Settings for everyone, PaymentsAdmin in Records > Payments); main opens the link with client_reference_id + prefilled_email.

## Admin usernames and inventory (2026-12-15, branch claude/admin-usernames-inventory = admin-messages + profiles-inventory)
- Migration 000052: admin_rename(user, name, message) (app.set_username, required note sent as a 'rename' message, logged), admin_inventory(user), admin_give_item / admin_take_item (app.grant_item / app.revoke_item, logged); app.set_flags now also grants / revokes banner.vip and banner.beta (grant_item brings back a revoked one).
- App: views/AdminProfileTools.tsx (RenameForm, InventoryEditor) in Records and Settings > People.

## Admin messages (2026-12-15, branch claude/admin-messages on top of claude/admin-records)
- Migration 000051: public.admin_messages (broadcast | direct | rename, ended_at), public.message_reads (seen / dismissed); app.send_message(actor, target, title, body, kind) for other features (username change uses kind 'rename'); RPCs admin_send_message, admin_end_message, admin_list_messages, my_messages (marks seen), dismiss_message. Max 5 live broadcasts.
- App: components/Messages.tsx (MessagesBoard above the Overview in App.tsx, MessagesAdmin + Compose in Records).

## Admin records (2026-12-15, branch claude/admin-records)
- Migration 000050: app.account_status (VIP, vip_pending "+", paid / granted / cancelled dates, beta, strikes, note), app.is_vip(uuid) / app.is_beta(uuid) (the only way other features read them; the profiles migration 000040 stubs them), app.role_of / app.may_manage (owner: anyone, co-owner: members and requests), public.admin_log (+ app.log_admin, svc_admin_log for Edge Functions), RPCs get_records, get_admin_log, admin_set_flags, admin_strike, admin_set_note, my_status, svc_set_flags. get_records reads usernames from public.profiles / username_history with dynamic SQL, so it works before and after that migration.
- manage-viewer: create takes beta / vip; every action is logged (remove is logged before the delete so the email is kept).
- App: Records tab (System group, adminOnly sections hidden from members), validation/admin.ts + main/admin.ts + preload `admin.*` and `myStatus()`; People rows show marks and Grant VIP. Styles in renderer/styles/admin.css.
- Tests: admin.integration.test.ts (4), validation, records helpers. Screens (sample data): /mnt/project-files/pc-app/screens/admin/; mock-patch-admin.js + shoot-admin.cjs in showcase/scripts.

## Trendscope rename + website 0.2.1 (2026-12-14, branch claude/project-thread-ed9ivz)
- App renamed "Social Intel" -> "Trendscope" everywhere people see it (window, tray, sign-in, sidebar, Guide, installer Trendscope-Setup-<v>.exe, Trendscope.exe, desktop/Start shortcuts, uninstall entry). Kept on purpose: appId app.socialintel.desktop, data folder %APPDATA%\Social Intel (index.ts sets userData), Supabase names, feedback/access email subject tags, repo name social-intel-desktop.
- Installer: build/installer.nsh deletes leftover "Social Intel.lnk" (desktop + Start) and rewrites the Start link; electron-builder renames a kept old desktop link. Test-built in the cloud (fake wine) OK.
- Updates: releases carry Trendscope-Setup-<v>.exe, Trendscope-Setup.exe, SocialIntel-Setup-<v>.exe, SocialIntel-Setup.exe (identical) + latest.json (file = SocialIntel name, so 0.2.0 accepts it). Updater looks up sigmaultraalpham3n-stack/trendscope then social-intel-download and trusts both download prefixes.
- Website: social-intel-download repo (to be renamed trendscope), docs/ folder, GitHub Pages; static HTML/CSS/JS, fresh sample-data screenshots. URL moved to https://trendscopeapp.github.io (org trendscopeapp, repo trendscopeapp.github.io; Jackson's choice 2026-12-14). The old Pages address in the download repo becomes a redirect.
- Discord setup (PR #6 merged into this branch): server name and posts say Trendscope, download post links the website.
- Trailer not re-rendered (Jackson, 2026-12-14); existing trailer files still say Social Intel.

## Public release 0.2.0 (2026-12-14, branch claude/project-thread-u9wtpd on top of 0.1.8)
- Migration 000026: app.viewer.role (member | co_owner), max 100 people; app.is_co_owner / app.is_admin; app.access_requests (pending logins read nothing, 200 waiting cap); my_role() returns owner | co_owner | viewer | pending. Clean slate: tracked_accounts, connected_accounts, own_* and new performance_links are personal (each person sees only their own); saved-item / saved-topic alerts generated per person. Limits: 25 tracked accounts for owner and co-owners, 10 for members, 150 distinct YouTube channels overall. Co-owners get all owner settings (schedules, budget caps, pause, feedback, usage panels) through admin-checked RPCs.
- Edge Functions: manage-viewer (create with role, approve, deny, set-role owner-only, remove, set-password; rules in backend/edge/src/people.ts), new public request-access (rate limited, never reveals whether an email exists), collect-own per person, tiktok-oauth per person, collect-tracked per person.
- App 0.2.0: Login with Request access; waiting screen; People panel (requests, roles, filter); Performance "Your accounts" (link YouTube by handle, TikTok connect, Check now); 44 achievements in groups and tiers; in-app Guide (docs/GETTING_STARTED.md is the single source); online updater from the public repo sigmaultraalpham3n-stack/social-intel-download (GitHub Releases + latest.json with SHA-512). The build no longer embeds the PC's release folder path.
- .github/workflows/release.yml: Actions > Release > Run workflow builds the installer on windows-latest and publishes it to the download repo (needs secrets RELEASES_TOKEN and SUPABASE_PUBLISHABLE_KEY).
- Screenshots: /mnt/project-files/pc-app/screens/0.2.0/; mock-patch-0.2.0.js + shoot-0.2.0.cjs in showcase/scripts.

## Shared logins and Lifetime 0.1.8 (2026-12-14, branch claude/project-thread-40z2il on top of 0.1.7)
- Migration 000025: app.viewer loses the singleton (max 10 in svc_set_viewer, optional name); svc_is_viewer; usage_days / usage_pages (RLS: own rows or owner; writes only via report_usage, greatest() merge, 400-day window); get_viewers, viewer_details(uuid), my_lifetime() (all security definer, owner checks inside).
- manage-viewer: create {email,password,name}, remove {userId} (legacy no-id remove still works with one viewer), set-password {userId,password}.
- Main: usage.json gains `lifetime` totals (seedLifetime), `syncUsage(pages)` -> reportUsage (rate-limited to 1/min); IPC viewer:list/create/remove/set-password/details, usage:sync, lifetime:get (viewer:get removed).
- Renderer: views/ViewersCard.tsx (Settings > Shared logins), views/LifetimeView.tsx (+ LifetimeTeaser in Settings), lib/lifetime.ts (merge, streaks, level, achievements, heatmap; unit tests). App syncs usage 20 s after sign-in, then every 5 min.
- Screenshots (sample data): /mnt/project-files/pc-app/screens/0.1.8/; mock patch + Playwright script in /mnt/project-files/pc-app/showcase/scripts/ (mock-patch-0.1.8.js, shoot-0.1.8.cjs).

## App polish 0.1.7 (2026-12-14, branch claude/project-thread-jvbd35 on top of 0.1.6)
- Renderer: `lib/prefs.ts` (volume, speed 1-4, compact; `data-speed` / `data-compact` on <html>), `lib/sound.ts` (Web Audio, one capture-phase click listener), `lib/useData.ts` (memory + localStorage cache `cache.v1:*`, `refreshing` flag, `prefetch`, cleared on sign-out), pages lazy-loaded in App.tsx with `warmUp()` prefetch, `lib/csv.ts` + `components/Export.tsx`, `lib/visit.ts` + `components/SinceLastVisit.tsx`, `lib/whatsnew.ts` + `components/Overlays.tsx` (what's new, `?` cheat sheet), `lib/tabtime.ts`, `views/SettingsExtras.tsx`, `views/FeedbackView.tsx`.
- Main: `window-mode.ts` (F11/Esc via before-input-event, `settings.fullscreen`), `usage.ts` (usage.json, 60 days, app.getAppMetrics), background.ts digest (`digest.json`, due from digestHour for 6 h) and live pop-ups (`v_tracked_accounts.live_now`, first check only records).
- Backend: migration 000024 `public.feedback` (service-role writes, owner reads); Edge Function send-feedback (owner or viewer, 20/day, Resend if RESEND_API_KEY + FEEDBACK_TO set). Subject built by `feedbackSubject` in packages/shared.
- Weekly Recap: `views/RecapView.tsx` (`weekly()` over the top-500 items by first_seen_at), Monday pop-up `maybeWeekly` (weekly.json, `settings.weeklyRecap`). Tray mini-view: `trayTop()` in background.ts, top 3 in the context menu + tooltip.
- Screenshots (sample data): /mnt/project-files/pc-app/screens/0.1.7/.

## App icon and desktop shortcut (2026-12-14, app 0.1.6, branch claude/project-thread-6ztapg on top of 0.1.5)
- Icon sources: `apps/desktop/build/icon-src/` (icon.svg for 48 px+, icon-small.svg for 16-40 px, tray.svg). `node scripts/render-icons.mjs` (needs Playwright Chromium, present in cloud sessions) writes build/icon.png, icon.ico, tray.ico and icon-preview.png. Outputs are committed.
- electron-builder: win.icon + installer/uninstaller/header icons = build/icon.ico; `createDesktopShortcut: always`; `include: build/installer.nsh` (customInstall rewrites "$DESKTOP\Social Intel.lnk" with AUMI and runs `ie4uinit -show`). Window icon = icon.ico, tray = tray.ico.
- updater.ts starts the installer with `--updated` (falls back to shell.openPath). With `--updated` electron-builder skips the directory page and passes `--keep-shortcuts` to the old uninstaller. The first update from 0.1.5 still goes the old way (0.1.5's updater has no flag); the shortcut is then deleted by the old uninstaller and recreated by customInstall.
- Verified here: installer compiles with installer.nsh (Linux makensis); tests check the config and .ico sizes. Not verified on Windows yet.

## US focus, tracked accounts, highlights (2026-12-14)
- Focus: `backend/integrations/src/focus/language.ts` (language code + title heuristic + channel country). YouTube charts jobs take `focus: "us-en"` (+1 free channels.list per chart for country); Twitch streams use `language=en`, clips filtered by language; titles checked for both. collect-youtube now always uses region US.
- Tracked accounts: `packages/shared/src/accounts.ts` parses handles/links/ids; `backend/integrations/src/tracked/tracked.ts` (YouTube via fetchYoutubeChannel, Twitch users/streams/videos/clips); Edge Function collect-tracked (cron :31 every 3 h; POST {id} for an immediate lookup from the app). Not focus-filtered.
- Highlights: `backend/integrations/src/highlights/highlights.ts` (clip grouping by vod_offset, comment timestamp parsing/grouping); collect-highlights (cron :50 every 6 h): YouTube top trending + tracked long videos (≤60/run, 20 h re-check), Twitch top 25 trending live streams. Tracked Twitch VOD/live highlights come from collect-tracked.
- Migration 000022: tracked_accounts (max 25, trigger), highlights, highlight_checks, v_tracked_accounts / v_tracked_items / v_highlights, cron jobs, highlight-retention (30 days), DQ check watches the new jobs.
- Kick (000023, app 0.1.5): `backend/integrations/src/kick/kick.ts` (client-credentials token from id.kick.com, GET api.kick.com/public/v1/channels?slug=). Live broadcasts stored as livestream items (id = broadcaster id + start time). No VOD/clip endpoints in Kick's public API (KickDevDocs issue #464), so no Kick highlights. Needs secrets KICK_CLIENT_ID/SECRET. tracked_accounts.is_live set by collect-tracked for every platform.
- Desktop: Highlights tab (Discover), Tracked Accounts tab (Personal), IPC tracked:add/remove/refresh, data queries tracked/highlights. Missing views (before deploy) show empty pages, not errors.

**2026-12-14 Discord:** `scripts/discord-setup` builds the community server (roles Owner/Co-owner/Mod/Helper/Beta Tester/Giveaway Winner, read-only START HERE channels, community, beta and staff areas). Download link points at the public `social-intel-download` repo (releases/latest). Waiting on Jackson to run it (USER_ACTIONS A30).

## Completed
- Read and confirmed the full spec.
- Environment check (read-only): Windows 11 Home 64-bit build 26300, i5-13400F, 32 GB RAM, 302 GB free on C:. Node, npm, pnpm, Git, Docker, VS C++ Build Tools NOT installed. Python 3.11.9 present. No existing project folder.
- Researched API access, pricing and terms for all nine platforms (live sources).
- Drafted PLATFORM_INTEGRATION_MATRIX.md, ARCHITECTURE.md, DATABASE_SCHEMA.md, DEVELOPMENT_ROADMAP.md, USER_ACTIONS.md, KNOWN_LIMITATIONS.md.

## Step 4 progress
- Migrations 000001–000003 (supabase/migrations): all tables from DATABASE_SCHEMA.md, owner claim (first auth user becomes owner, default budgets seeded), RLS forced on every table, budget_reserve/budget_settle (atomic, $20 total ceiling enforced by a CHECK constraint), budget_status view function, reference seed (9 platforms, 12 content types, 26 genres, capability matrix). Content observations are not partitioned (BRIN index + retention job instead) to keep the free tier simple.
- DB integration tests (packages/database): 11 pass against supabase/postgres 17.6 (RLS isolation, owner defaults, caps, release on failure, total ceiling, paid switch).
- Adapter SDK (backend/integrations): token-bucket rate limiter, JSON HTTP client with timeout/retry/Retry-After, AdapterError kinds, PlatformAdapter interface, runCollection (reserve → call → settle → normalize → store). 9 unit tests.
- Job runner (backend/jobs): pause switch, job_runs bookkeeping, never throws. 3 unit tests.
- Supabase CLI added as dev dependency; `supabase/config.jsonc` initialised.

## Remaining (next)
- Installed Node.js 26.15.0, npm 11.21.3, Git 2.56.1, pnpm 12.29.0 (corepack not bundled with this Node).
- Monorepo scaffolded: pnpm workspaces, strict TypeScript, ESLint, Vitest, secretlint pre-commit hook, CI (GitHub Actions, Linux). Packages: shared (logger with secret redaction, platform/content-type constants), types, validation (IPC schemas, safe-URL check). Secure Electron shell with 14-section collapsible sidebar, window-state persistence, NSIS config.
- On Jackson's PC (2026-12-13): clone OK, pnpm 12 install OK (lockfile regenerated), typecheck/lint/12 tests/secretlint pass, `pnpm dev` opens the dark 14-section window, `pnpm dist:win` produced SocialIntel-Setup-0.1.0.exe (116.6 MB, unsigned, default icon).
- **Step 1 complete.**
- Jackson reviews matrix, architecture and budget split.

## Blockers
- Deploy migration 000025 + manage-viewer, install app 0.1.8 (branch claude/project-thread-40z2il).
- Kick: Jackson creates a Kick developer app and adds KICK_CLIENT_ID / KICK_CLIENT_SECRET secrets; deploy 000023 + app 0.1.5.
- Deploy migration 000022 + collect-tracked + collect-highlights + updated collect-youtube/collect-twitch, then install app 0.1.4 (branch claude/project-thread-5lsx6t).
- Deploy migration 000021 (viewer role) + Edge Function manage-viewer, then install app 0.1.3 (branch claude/project-thread-b6ebqp).
- Deploy migrations 000018–000019 (editable schedules/budget caps; schedule-aware data-quality check). 000015–000017 were deployed 2026-12-13 ~5:30 PM CT.
- Migrations 000015 (creator scores), 000016 (data quality) (renumbered: 000013 is saved/alerts, already live) + new collect-youtube bundle need Jackson to run `git pull` + `node scripts/deploy-backend.mjs` on the PC.
- Migration 000007 (table grants) must be deployed before YouTube collection works.

## Latest successful tests
- 2026-12-14 (container, 0.1.8): typecheck, lint, secretlint; 139 tests incl. 30 DB integration against supabase/postgres 17.6.1.054.
- 2026-12-14 (container, 0.1.7): typecheck, lint, secretlint, desktop build; 97 unit tests pass (DB integration tests skipped here, no Docker; CI runs them).
- 2026-12-14 later (container): Kick added; 110 tests incl. 29 DB integration pass; typecheck, lint, secretlint pass.
- 2026-12-14 (container): typecheck, lint, secretlint, desktop build; 104 tests incl. 28 DB integration (3 new: tracked accounts RLS/limit, highlights writes/views) against supabase/postgres 17.6.1.054. Highlights and Tracked Accounts tabs screenshotted with sample data.
- 2026-12-13 ~18:00 CT (container): typecheck, lint, secretlint, desktop build; 77 tests incl. 25 DB integration (5 new viewer-role tests) against supabase/postgres 17.6 with hosted default privileges.
- 2026-12-13 evening (container): typecheck, lint, secretlint; 48 unit + 18 DB integration tests pass (000015 creator scores, 000016 data quality).
- 2026-12-13 ~17:45 CT (Jackson's PC): saved items, alerts, history, tray. Typecheck, lint, 48 tests (17 DB integration incl. new alerts test skipped locally, run in CI), secretlint, build pass. Migration 000013 is live (Jackson's deploy pushed it); save/unsave, item and topic history checked against live data.
- 2026-12-13 ~11:15 CT (Jackson's PC, UI redesign): typecheck, lint, 40 tests (15 DB integration skipped locally), secretlint and desktop build pass; every tab screenshotted against live data in dark and light.
- 2026-12-13 09:30 CT: 13/13 DB integration tests pass against hosted-style default privileges with migration 000007.
- 2026-12-13 15:05 CT: 44/44 tests (12 DB integration incl. retention) pass; typecheck, lint, secretlint pass.
- 2026-12-13 afternoon: 35/35 tests (incl. 11 DB integration) pass; typecheck, lint, secretlint pass.
- 2026-12-13 (Linux container): typecheck pass, lint pass, 12/12 unit tests pass, secretlint pass, desktop production build pass.

## Next action
- DONE 2026-12-13: Supabase project linked (ref ikcovmwyijzkafqzouqb, us-east-2, Free plan, name still the default) and migrations 000001–000003 pushed; 40 tables, seed rows present.
- DONE: owner login created (verified: 1 owner, 5 budget rows); Jackson reports sign-ups disabled.
- Migrations 000004–000006 (service RPC wrappers, owner check, pg_cron schedules: YouTube every 3h at :07, nightly roll-up/retention 08:30 UTC) pushed 2026-12-13; collect-youtube deployed; YOUTUBE_API_KEY and CRON_SECRET set.
- Supabase-backed BudgetGuard / CollectionStore / JobStore (backend/store-supabase).
- YouTube adapter (backend/integrations/src/youtube): mostPopular charts overall + 14 categories per region (default US), videos/shorts (≤3 min heuristic)/livestreams, hashtags, null for unprovided metrics. 8 tests on labelled TEST fixtures.
- Edge Function collect-youtube (backend/edge, bundled with esbuild); authorizes scheduler secret or owner token.
- `node scripts/deploy-backend.mjs`: builds bundles, pushes migrations, rotates scheduler secret (never printed), deploys functions.
- First run 2026-12-13 failed: `permission denied for table app_state`. Hosted Supabase default privileges give API roles no table DML. Migration 000007 adds explicit grants (service_role DML, authenticated DML under RLS, reference tables read-only, anon nothing); CI and local tests now mimic hosted defaults (reproduced: 5 failures before, 13/13 pass after).
- Second run: 000007 worked, YouTube reached, but job failed at budget settle ('Usage is not an open reservation') because free calls are logged as 'free' and settle only accepted 'reserved'. Migration 000008 makes settle accept free rows (14/14 DB tests).
- **First real collection 2026-12-13 15:24 UTC: partial, 622 items in, 537 new (148 video / 339 short mid-run), 622 observations, 15 free api_usage rows, $0.** One category chart returned 404; now mapped to not_available and skipped quietly (needs the next function deploy).
- Step 5b Twitch built: TwitchAdapter (app token, top live streams 2×100 hourly, top 10 games × 20 clips from the last 24 h every 3rd hour), collect-twitch Edge Function, migration 000009 (content type 'clip', cron at :15). Store no longer lets partial creator records (clips lack login) overwrite fuller ones. 6 adapter tests.
- **First Twitch run 2026-12-13 ~15:50 UTC: succeeded, 385 items (198 live streams, 187 clips), $0.** YouTube re-run succeeded with no 404 warning. Total 922 items.
- Step 6 v1 trend engine: migration 000010 (app.compute_trends hourly at :40; item scores with robust z velocity, stages, confidence, regression flags; hashtag topics; rule-based genres; genre popularity view). Spec in docs/architecture/TREND_SCORING.md. 15/15 DB tests.
- 000010 deployed 2026-12-13: first compute_trends scored 922 items, 63 topics (18 emerging, 175 established).
- Migration 000011: rule genres refreshed each run (fix: first run gave every item the platform default) + read views for the app (v_trending_items, v_rising_creators, v_topics_latest, v_job_status, v_platform_counts), owner-only via RLS (tested).
- Step 8 (first pass): desktop sign-in (Supabase in main process only, session encrypted with safeStorage/DPAPI), allow-listed `data:query` IPC (zod), screens: Overview, Trending Now, Emerging, Trending Videos, Topics, Rising Creators, Genre Explorer, Platform Analytics, Settings (sign out). Values missing from sources show "Not available". Smoke-tested in Linux Electron (login screen, failed sign-in handled).
- scripts/setup-desktop-env.mjs writes apps/desktop/.env.local (URL + publishable key) via the Supabase CLI.
- NEXT: Jackson pulls, installs, deploys 000011, runs setup-desktop-env, `pnpm.cmd dev`, signs in; fix what he sees.

## Own accounts (Step 5d, 2026-12-13)
- Migration 000012: Vault helpers (svc_vault_put/get, service_role only), oauth_states, own views, own retention (YouTube public stats 30 days), cron collect-own every 6 h at :23, seeds own_youtube_handle.
- Edge Functions: collect-own (YouTube channel by handle via API key; TikTok via Display API tokens in Vault with refresh) and tiktok-oauth (owner-started, state-checked callback).
- Desktop: Performance tab (account cards with follower sparkline, most-viewed bars, video table, Connect TikTok button via IPC own:connect-tiktok).
- NEXT: Jackson (phone): TikTok developer app + secrets TIKTOK_CLIENT_KEY/SECRET. When PC is back: git pull, deploy-backend, dist:win, install, Connect TikTok.
