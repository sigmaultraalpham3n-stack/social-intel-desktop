# Known Limitations

## Profile upgrades (2026-12-15)
- Tags, like reward banners, are claimed by the app once the achievement shows as done on that PC; the server checks the tag exists but trusts the achievement.
- The home screen shows once per app launch, not again after waking from the tray.
- Follower achievements use the follower count Trendscope last read for your linked channel (YouTube's public subscriber count is rounded by YouTube above 1,000). TikTok milestones need TikTok linked.
- Picture frames, like tags and reward borders, are claimed by the app once the achievement shows as done on that PC; the server checks the frame exists but trusts the achievement. VIP / Beta frames are server-side only.
- Frames show around your own picture; other people's pictures (Records, People) don't show frames.
- VIP photo banners are stored in the database as small pictures (under 400 KB each).

## Downtime (2026-12-15)
- Copies of the app older than 0.3.5 don't know about Downtime: they show paused pages normally. Their Google and TikTok linking, feedback and access requests are still refused by the server once the backend is updated.
- A pause reaches open apps within about 20 seconds (when the window is in view; straight away when it gets focus or the page changes), not instantly.
- If the app can't reach the server, it keeps the last pauses it knew about; with no internet nothing new is paused or brought back until it reconnects.
- Viewing data that's already loaded (lists, charts) is blocked only in the app; the database doesn't refuse reads for paused pages.

## Wide scan and storage (2026-12-15)
- YouTube discovery without search.list can only find channels that appear in the US/CA charts or are featured by those channels; brand-new channels show up once they chart or get featured.
- Channel feeds list a channel's latest 15 uploads; very busy channels can post more than 15 between reads (busy channels are read every 2 hours).
- View counts of feed-found videos are refreshed only when the channel's feed is read again (every 2-8 hours), so growth rates for them are coarser than for chart videos.
- Pruning keeps the database from growing, but Postgres reuses freed space instead of shrinking the file, so the size shown can stay near its peak.
- Older score history is thinned: after a day only one score per item per day is kept, and only on days it scored 40 or more.


## Update rollout (2026-12-15)
- Copies before the Updates page (0.2.2 and older) only see versions that are out for everyone; the first release with rollout controls has to go to everyone (USER_ACTIONS A43).
- Taking a version back or pausing it stops new installs only; nobody is moved back to an older version (the installer can't downgrade).
- Apps check for updates when they start and every hour (results kept 10 minutes), so a change can take up to an hour to reach everyone; the download page follows within 10 minutes.
- "Who has which version" shows what each app last reported; people still on 0.2.2 or older show "Not available".
- Publishing for everyone on the download page needs the GitHub token from A42 (it expires; GitHub allows at most a year). Without it the Updates page says "Download page not connected yet".

## Records (2026-12-15)
- VIP payments need a payment provider; none is set up yet, so the Buy button is hidden. VIP isn't switched on automatically after a payment: an owner or co-owner presses Grant VIP, as asked. Cancelling doesn't switch VIP off by itself either; the admins get an alert and decide.
- Sales tax isn't handled by the app. Stripe Tax or Stripe Managed Payments can do it later for a higher fee.
- Passwords can't be shown: Supabase stores only a scrambled hash, which is the safe and legal way. Records offers Reset password.
- A removed person keeps only their email and the log of what happened; their usage and saves are deleted with the login.
- Usernames show once the profiles update (banners, themes, levels) is deployed; before that Records shows the nickname or email.
## Per-video analytics (2026-12-15)
- Returning viewers are shown as "Not available": YouTube shows new / returning (now casual / regular) viewers only inside YouTube Studio, with no official API metric, and TikTok's Display API doesn't have it either. The app doesn't estimate it.
- TikTok videos show views, likes, comments and shares only (and interactions / engagement computed from them). TikTok's Display API has no watch time, retention or audience data.
- YouTube Analytics numbers lag about 2 days behind (YouTube's processing). Retention curves need enough views; small or brand-new videos may show none.
- Retention curves are refreshed for the 10 newest videos per check, each at most once a day.
- The Google sign-in is an unverified app: each person sees Google's "hasn't verified this app" screen, and Google caps unverified apps at 100 users. If the app can't be published (stays in "Testing"), Google signs people out every 7 days. Passing Google's free verification removes both.

## North America focus (2026-12-15)
- "North America" means the US and Canada (Mexico left out because the goal is English content). YouTube only says where a channel is based when the creator fills it in; for the rest the video must show English words or an English language code, so some English videos with brand-name-only titles and no description are skipped.
- Twitch has no country data at all: streams must be set to English and not carry another language's or region's tag. An English-speaking streamer from the UK or Australia without such a tag still shows up.
- The language check is a free word-list heuristic, not real language detection; a few foreign items can still get through and a few English ones can be dropped.
- Already collected foreign items drop out of the trend lists within about a day after the backend update, or straight away with the owner's "Start fresh" reset.
## Profiles, levels, banners and themes (2026-12-15)
- Achievements and levels are worked out in the app from your own counted usage. Reward banners are claimed by the app when their achievement is done, so a tampered app could claim them; the server only lets reward banners be claimed this way (never VIP, beta, owner or co-owner ones) and a banner staff took away can't be claimed again.
- The profanity filter blocks blatant words (also written with numbers or dots) but can't catch everything, and blocks a few innocent names that contain a blocked word (for example "Scunthorpe"). Staff can rename anyone from the admin tools.
- Profile pictures are stored in the database as small 160 x 160 images (about 10-30 KB each), so 100 people use about 3 MB. No other storage service is used.
- The banner drop is handed out when the app opens (or every 30 minutes while it's open). Someone who doesn't open the app for 20 days gets one drop when they come back, not four.
- VIP and beta status show once the admin-records update is deployed; until then everyone counts as free.


## Trendscope rename (0.2.1)
- A taskbar pin made before the rename points at the old "Social Intel.exe" and stops working; pin Trendscope again from the Start menu.
- The old name stays where nobody sees it: appId, the data folder %APPDATA%\Social Intel, repository social-intel-desktop, Supabase, and the email subject tags.
- The promo trailer still shows the old name (not re-rendered).
- The website's download button only works once 0.2.1 is published (A36) and the repo is public.

## Public release and free-tier limits (0.2.0)
- Everything stays $0. Limits that matter with many people:
  - YouTube Data API: 10,000 units a day shared by everyone. Tracked channels are capped at 150 distinct channels overall (each costs about 24 units a day), linked own channels about 12 units a day each, plus the trend collectors. Past roughly 150-200 active people, checks would need to slow down.
  - Supabase Free: 500 MB database, 5 GB egress a month, 500,000 Edge Function calls a month, project pauses after 7 days with no activity. The app caches pages and syncs usage every 5 minutes; 100 daily users should fit, but egress is the first limit to watch (Supabase dashboard > Usage).
  - Resend Free: 100 emails a day, 3,000 a month, and the test sender only delivers to the Resend account's own address (fine, since only Jackson receives feedback and access emails).
  - GitHub Actions: 2,000 free minutes a month for private repos and Windows minutes count double, so one release costs about 20 of them. Downloads from the public repo are free.
- Public videos of channels someone tracks join the shared trend pool (without saying who tracked them).
TikTok linking for other people needs TikTok to approve the app, or each person added as a sandbox tester.
- Request access has no captcha: spam is limited to 5 requests per internet connection per hour and 200 waiting requests.
- Manual "Check now" runs show up as job runs in data quality.
- The installer is unsigned, so Windows SmartScreen shows "Windows protected your PC" (the guide explains More info > Run anyway).

Updated 2026-12-13 (Phase 1 research). The app shows each of these in its UI instead of inventing values.

## Platform access
| Platform | Limitation | Effect in app |
|---|---|---|
| Reddit | New public API access closed 2026-10-31; remaining public API ends March 2027 | Reddit discovery **unavailable** (Discussions category relies on other sources) unless you approve a third-party provider |
| TikTok | Research API is for academics/non-profits only; no official trend, hashtag or sound API for individuals | TikTok discovery **unavailable** via official API; own-account stats available |
| Facebook | Public Page content needs business verification + app review; no search/trends API | Facebook discovery **unavailable**; own Pages only |
| Instagram | Hashtag search needs Meta app review; max 30 unique hashtags per 7 days; no Story hashtags | Instagram discovery **pending approval**; limited hashtag rotation if approved |
| Threads | Keyword search returns only your own posts until `threads_keyword_search` is approved; 2,200 queries/24h | Threads discovery **pending approval** |
| Pinterest | Trends endpoint documented for agencies/enterprise/partners; today's data only | Pinterest trends **pending approval** |
| X | Pay-per-use: $0.005 per post read; ~$7/month buys roughly 1,000–1,300 posts | X monitoring is **targeted sampling** of watchlist terms, not broad coverage |
| YouTube | Shares and dislikes not provided; stats of others' channels may be kept only 30 days without a compliance audit; search capped at 100 calls/day | Shares shown as unavailable; YouTube history charts limited to 30 days by default |
| Twitch | No likes/shares; no historical viewer data from the API | History built from our own snapshots from the day collection starts |

## US / English focus (2026-12-14)
- English is detected from the language the platform reports (YouTube audio/metadata language, Twitch broadcast language) and a simple title check (script + common-word lists). It's a free local heuristic: a rare English title full of foreign words may be dropped, and a short foreign title may slip through.
- "US-based" uses the country a YouTube channel sets on its About page. Many channels leave it blank; those are kept. Twitch has no country field, so Twitch is filtered by language only.
- The YouTube charts already come from YouTube's US region (popular in the US), which is a different thing from "made in the US".
- Items collected before the focus was switched on stay in the database but drop out of trend lists within about a day, as they stop being refreshed.
- Tracked accounts are not filtered: you chose them by name.

## Tracked accounts and highlights
- Kick (added 2026-12-14): the official public API gives a channel's live status, title, category and viewer count, but no past streams (VODs), clips or follower counts, so Kick channels have no highlights and no history between checks. Kick is tracked-accounts only (no Kick-wide trends).
- Only YouTube, Twitch and Kick accounts can be tracked. Facebook needs Meta business verification and app review. Other platforms don't give free official access to other people's accounts (see the platform table above).
- Twitch follower counts need a broadcaster sign-in, so tracked Twitch channels show videos, clips and live status but no follower count.
- Tracked accounts' videos also feed the trend scores (they appear in trending lists when they're growing fast).
- Highlights come from Twitch clip offsets and from timestamps quoted in top YouTube comments. YouTube's "Most replayed" heatmap is not in the Data API (only by scraping, which this project doesn't do), and Twitch chat spikes need a live chat connection per channel or an unofficial API, so neither is used. Videos without clips or timestamped comments have no highlights.
- Highlight checks use free quota: about 60 YouTube videos and 25 Twitch streams every 6 hours, plus tracked accounts every 3 hours (well inside YouTube's 10,000 units a day).

## Classification heuristics
- YouTube Shorts are identified as videos of 3 minutes or less from the most-popular chart; the API has no explicit Shorts flag.
- YouTube chart coverage: overall chart plus 14 categories for the US region only (2026-12-14). Some categories have no chart.

## Metrics generally
- History for any platform starts the day we begin collecting; no platform provides past growth curves for other people's content.
- Growth rates are calculated by this app from our own snapshots and are labelled as such.
- Follower growth for other creators is only as good as our snapshot frequency.
- YouTube subscriber counts are rounded by YouTube; channels that hide their count show "Not available". Snapshots are taken for at most 250 recently trending creators per run, once a day each, so growth needs two days of data to appear.
- Twitch follower counts need a broadcaster/moderator sign-in, so Twitch creators are ranked by their item scores only.
- Data-quality flags are heuristics (e.g. a >50x view jump in 6 h). A flag means "double-check", not "wrong".

## Infrastructure
- Supabase Free plan: 500 MB database (drives retention rules), project may pause after a week with no activity.
- Unsigned installer: Windows SmartScreen will warn on first install.
- Collection runs in the cloud; the desktop must be open (or in the tray) to show Windows toasts.
- From 0.2.0 updates come from the public download repo's GitHub Releases (checked with SHA-512). Versions before 0.2.0 looked in the PC's release folder, so 0.2.0 must be installed once by hand.
- Refresh schedules can only be set from a fixed list of free, quota-safe intervals.
- Desktop shortcut: the installer puts "Social Intel" back on the desktop on every install and update. If you rename the shortcut, the next update adds a fresh "Social Intel" one beside it. Taskbar pins point at the installed exe and keep working as long as the install folder stays the same. Windows can keep showing a cached old icon until you sign out or restart.

## Sharing (viewer)
- Up to 10 viewer logins (000025). Viewer usage (time, pages, last used) appears only once their app is 0.1.8+ and online; the synced history starts with the last 60 days their PC still had. Time per page is counted per PC and merged with greatest(), so someone using two PCs shows the larger PC's page totals, not the sum. "Last used" means the window was in use; time spent only in the tray doesn't count.
- Lifetime: YouTube's subscribers, views and video count are the channel's own all-time totals; growth history is only 30 days (YouTube API data-retention rule). Achievements and levels come only from counted usage. The viewer only gets alerts of kinds the owner has switched on (their copies follow their own switches too); watchlist-based alerts are not generated for the viewer.
- The viewer's app does not update itself (the update check looks in the owner's local release folder); send them each new installer.
- Owner-scoped tables created by migrations before 000021 are shared read-only automatically; new ones need `select app.share_with_viewer('<table>')` (or app.personal / app.owner_only) in their migration, otherwise the viewer can't see them.

## Not yet implemented
- AI Insights (needs an Anthropic API key; $4/month cap; awaiting approval).
- X/Twitter (pay-per-use, $7/month cap; awaiting approval).
- Instagram, Facebook, Threads and Pinterest discovery (need Meta/Pinterest app review). Reddit (API closed to new apps). TikTok trend discovery (no legitimate API).
- Search and Discovery covers collected items only.
See PROGRESS.md.

## App polish (0.1.7)
- Live pop-ups for tracked accounts use the latest tracked-account check, which the cloud runs every 3 hours (or when you press Refresh on Tracked Accounts), so a pop-up can arrive up to about 3 hours after someone goes live.
- Feedback email uses Resend's shared test sender (onboarding@resend.dev), which can only deliver to the address the Resend account was made with. Sending to anyone else would need a verified domain.
- The usage graph counts only while the app runs (window or tray); time before 0.1.7 was installed is not known.
- "Since you were last here" looks at the top 500 trending items Overview already loads, not every collected item.

## Owner lock and admin perks (2026-12-15)
- The owner-lock trigger only stops writes made by a signed-in person. Server jobs, Edge Functions and the Supabase dashboard can still change the owner's rows (they have to, e.g. for VIP payments); manage-viewer checks the owner itself.
- Co-owners can still send the owner a message (it doesn't change the account) and read the owner's Records entry and history.
- Admin perks are worked out at check time, so they don't appear as rows in the owner's or a co-owner's inventory (Records says "Has everything"). The Founder banner is included for co-owners too, as asked ("every single cosmetic"); say if Founder should stay owner-only.
- Owner recovery needs Jackson's PC with the Supabase CLI logged in and linked. If that's lost too, the fallback is the Supabase dashboard (Authentication > Users > the owner > Send password recovery or reset).

## Desktop and taskbar (2026-12-16)
- Windows 10 and 11 don't let an app or installer pin itself to the taskbar (Microsoft blocks it; the Windows 11 pin request API needs a Microsoft-issued unlock token). Trendscope shows a picture guide instead and checks the pin by reading the shortcuts Windows keeps for pinned apps.
- The pin check can miss a pin on PCs where an organisation manages the taskbar layout; then the home screen line can be hidden with its x.
- The installer's Shortcuts page only appears on fresh installs (updates skip it and keep the earlier choice).
