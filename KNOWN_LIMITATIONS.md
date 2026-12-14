# Known Limitations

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

## Classification heuristics
- YouTube Shorts are identified as videos of 3 minutes or less from the most-popular chart; the API has no explicit Shorts flag.
- YouTube chart coverage: overall chart plus 14 categories per configured region (default US). Some categories have no chart in some regions.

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
- Updates are local: the app offers installers built on this PC (`pnpm.cmd release:win`). There is no download server because Supabase Free limits files to 50 MB and the repository is private. Versions before 0.1.1 must be updated once by hand.
- Refresh schedules can only be set from a fixed list of free, quota-safe intervals.

## Sharing (viewer)
- Only one viewer at a time. The viewer only gets alerts of kinds the owner has switched on (their copies follow their own switches too); watchlist-based alerts are not generated for the viewer.
- The viewer's app does not update itself (the update check looks in the owner's local release folder); send them each new installer.
- Owner-scoped tables created by migrations before 000021 are shared read-only automatically; new ones need `select app.share_with_viewer('<table>')` (or app.personal / app.owner_only) in their migration, otherwise the viewer can't see them.

## Not yet implemented
- AI Insights (needs an Anthropic API key; $4/month cap; awaiting approval).
- X/Twitter (pay-per-use, $7/month cap; awaiting approval).
- Instagram, Facebook, Threads and Pinterest discovery (need Meta/Pinterest app review). Reddit (API closed to new apps). TikTok trend discovery (no legitimate API).
- Search and Discovery covers collected items only.
See PROGRESS.md.
