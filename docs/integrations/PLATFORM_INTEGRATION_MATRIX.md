# Platform Integration Matrix

Researched 2026-12-13 from live sources (linked at the bottom). Prices and terms change; every adapter re-verifies access at startup and reports its real capabilities in the app.

**Budget rule:** $20/month hard ceiling for all paid external services combined.

## 1. Summary: what is realistic within $20/month

| # | Platform | Discovery (trends, other people's content) | My account performance | Monthly cost | Verdict |
|---|---|---|---|---|---|
| 1 | YouTube | **Strong.** Official Data API: most-popular charts by region and category, video stats, comments, channel stats | **Strong.** YouTube Analytics API | $0 | Build first |
| 2 | Twitch | **Strong.** Official Helix API: top categories, live streams with viewer counts, clips, VODs | **Good.** Followers, VODs, clips for own channel | $0 | Build first |
| 3 | X | **Limited by cost.** Official pay-per-use API, $0.005 per post read | Owned reads at $0.001 | ~$6–8 cap | Build, small targeted sampling |
| 4 | Threads | **Needs Meta app review.** Keyword/topic search of public posts only after `threads_keyword_search` is approved | **Good.** Own insights, free | $0 | Own account first; apply for search |
| 5 | Instagram | **Needs Meta app review.** Hashtag search (30 hashtags / 7 days) requires Public Content Access approval | **Good.** Business/Creator account insights, free | $0 | Own account first; apply for hashtag search |
| 6 | Facebook | **Effectively unavailable.** Public Page content needs business verification + app review; no public search/trends API | **Good.** Own Page insights, free | $0 | Own Pages only |
| 7 | Pinterest | **Uncertain.** Official Trends endpoint exists (top 50 trending keywords, growth %) but documented for agencies/enterprise/partners | **Good.** Own account analytics, free | $0 | Apply for access; own account first |
| 8 | TikTok | **No official route for individuals.** Research API is academics/non-profits only; commercial and creator use is excluded | **Good.** Display API: own profile stats and own videos | $0 official; optional third-party ~$5 | Own account official; discovery only via optional third-party |
| 9 | Reddit | **Closed to new developers.** Reddit stopped accepting new public API requests on 2026-10-31 and is ending remaining public API access in March 2027 | Not applicable | $0 official (unavailable); optional third-party | Mark unavailable; optional third-party |

**Bottom line (candid):** Comprehensive monitoring of all nine platforms is **not** possible within $20/month through official channels. Within budget you can get:

- **Full-quality trend discovery** on YouTube and Twitch (free).
- **Sampled trend discovery** on X (paid, small volume).
- **Own-account performance** on YouTube, Twitch, Instagram, Facebook, Threads, Pinterest, TikTok, X (free or near-free).
- **Conditional discovery** on Threads, Instagram and Pinterest, *if* Meta/Pinterest approve the app. Approval for a personal app is not guaranteed.
- **TikTok and Reddit discovery** only through third-party data providers that collect public data themselves. These are optional, small, and your call (see section 4).

## 2. Per-platform detail

### 2.1 YouTube — official, free
- **API:** YouTube Data API v3 (API key for public data; OAuth for own channel) + YouTube Analytics API (OAuth, own channel).
- **Key endpoints:** `videos.list?chart=mostPopular&regionCode=&videoCategoryId=` (1 unit / call of 50), `videos.list?id=` stats refresh (1 unit / 50 videos), `channels.list` (1), `commentThreads.list` (1), `videoCategories.list` (1), `search.list` (1 unit but its own cap of 100 calls/day).
- **Quota:** 10,000 units/day default, free. Resets midnight Pacific.
- **Metrics:** views, likes, comments, publish date, duration, tags, category, thumbnails, channel subscriber count (rounded). **Not available:** shares, dislikes, view history (must be built from our own snapshots).
- **Own channel (Analytics API):** views, watch time, subscribers gained/lost, likes, comments, shares, audience geography/age/gender, traffic sources.
- **Content types covered:** Videos, Shorts (detected by duration/format heuristics, labeled as estimated), Livestreams, Comments.
- **Restrictions that matter:** Developer Policies III.E.4: statistics of channels I don't own may be stored at most 30 days unless the app is an audited analytics developer, in which case statistics can be kept up to 36 months. Titles/descriptions/comment text must be refreshed or deleted every 30 days. YouTube also forbids presenting our own computed numbers as YouTube data, so trend scores are labeled "calculated by this app".
- **Plan:** Build first. Default to 30-day retention for YouTube stats; apply for the free quota/compliance audit later to unlock 36-month history.
- **Cost:** $0.

### 2.2 Twitch — official, free
- **API:** Helix (app access token from Client ID + secret; user token for own-channel data).
- **Key endpoints:** Get Top Games, Get Streams (`viewer_count`, `game_id`, `started_at`, language, tags), Get Clips (`view_count`), Get Videos (VODs, `view_count`), Get Channel Followers (total count; own channel for full list), Search Categories/Channels.
- **Rate limit:** 800 points/minute, 1 point per call, 100 items per page.
- **Metrics:** live viewers, clip/VOD views, follower totals. **Not available:** likes, shares, historical viewer graphs (built from our own snapshots).
- **Content types covered:** Livestreams, VODs, Clips (as Videos).
- **Plan:** Build first. Snapshot top categories and top streams every 15–30 min to compute category momentum.
- **Cost:** $0.

### 2.3 X — official, pay-per-use
- **API:** X API v2, pay-per-usage credits (no subscriptions).
- **Prices (per resource):** post read $0.005; user lookup $0.010; trends $0.010 per request; recent counts $0.005 per request; owned reads (my own data) $0.001. Same resource re-requested within a 24h UTC window is not re-charged (soft guarantee).
- **Caps:** 3M post reads/month on pay-per-use; console spending limits block requests once hit.
- **Budget math:** at a $7/month cap, roughly 1,000–1,300 post reads plus daily trends and counts. That supports **targeted** monitoring (e.g. 10–20 tracked keywords/genres, sampled a few times a day using the cheap Counts endpoint to measure volume and pulling only top posts), not broad firehose monitoring.
- **Metrics:** likes, reposts, replies, quotes, impressions (public metrics), bookmarks; counts timeseries for keyword volume. 
- **Incentive:** X offers $20 in free credits after saving a card and a first purchase (verify at signup).
- **Plan:** Build after YouTube/Twitch. Hard cap set in both the X console and our budget manager.

### 2.4 Threads — official, free, app review for search
- **API:** Threads API (Meta). `threads_basic` for own data; `threads_keyword_search` for search; insights via `threads_manage_insights`.
- **Search:** `/keyword_search` with `search_type=TOP|RECENT`, filters by media type or author. **Without approval, results are limited to my own posts.** 2,200 queries per rolling 24h.
- **Own insights:** views, likes, replies, reposts, quotes, follower count, follower demographics.
- **Plan:** Own-account first (works in Development mode). Submit app review for keyword search; if refused, Threads discovery stays unavailable.
- **Cost:** $0.

### 2.5 Instagram — official, free, app review for discovery
- **API:** Instagram API with Instagram Login (own account) / with Facebook Login (hashtag search, business discovery). Requires an Instagram **Business or Creator** account. The old Basic Display API is gone.
- **Hashtag search:** `ig_hashtag_search` → `top_media` / `recent_media`. Needs **Instagram Public Content Access** feature approved through App Review. Limit: 30 unique hashtags per account per rolling 7 days. Story hashtags unsupported. From 2027-02-16 `top_media` returns at most 200 results.
- **Business discovery:** public stats of other Business/Creator accounts by username (followers, media count, recent media like/comment counts). Requires app review for production.
- **Own insights:** reach, views, likes, comments, shares, saves, follower count/growth, audience demographics, Reels metrics.
- **Content types:** Posts, Reels, Images, Hashtags.
- **Plan:** Own account first. Apply for Public Content Access; plan for the 30-hashtag weekly budget (rotate by genre).
- **Cost:** $0.

### 2.6 Facebook — own Pages only
- **API:** Graph API / Pages API.
- **Public content of other Pages:** requires **Page Public Content Access**, which needs business verification, app review and possibly extra contracts. Before review, only Pages where the admin also has a role on the app are readable. There is no public post search or trends API.
- **Own Pages:** post reach, impressions, reactions, comments, shares, video views, follower growth (`read_insights`, `pages_read_engagement`).
- **Plan:** Performance section only. Discovery marked **unavailable**.
- **Cost:** $0.

### 2.7 Pinterest — official, free, access uncertain for trends
- **API:** Pinterest API v5 (OAuth).
- **Trends endpoint:** up to 50 trending keywords per call for a region, with week/month/year growth and a 52-week relative volume series (0–100). Today's data only. Documented as for "agencies, Enterprise clients, and partner platforms"; individual access is not guaranteed.
- **Own account:** pin impressions, saves, outbound clicks, video views, follower counts (business account recommended).
- **Plan:** Own account first; request Trends access. If refused, Pinterest trends unavailable.
- **Cost:** $0.

### 2.8 TikTok — own account official; discovery not officially available
- **Research API:** academic institutions and not-for-profits only. Brands, startups, creators researching their niche and individuals are excluded.
- **Display API + Login Kit (own account):** scopes `user.info.basic`, `user.info.profile`, `user.info.stats` (followers, following, likes, video count), `video.list` (own public videos with view/like/comment/share counts). App review needed for production; sandbox works for the developer's own account.
- **Trending hashtags/sounds:** TikTok Creative Center shows them on a website, but there is no public API; we will not scrape it.
- **Optional third-party:** providers such as Apify actors or ScrapeCreators collect public TikTok data themselves (videos by hashtag, profile stats). That is outside TikTok's official API, so whether to use it is your decision. Cheapest fit: Apify Free plan, $5/month usage, renews monthly, no card; pay-per-result actors are roughly $2–5 per 1,000 results.
- **Content types:** Videos, Sounds/Audio (third-party only), Hashtags (third-party only).

### 2.9 Reddit — closed to new developers
- **Status:** Self-service API keys ended 2025-11-11. New public API access requests closed **2026-10-31**. Unregistered apps lose access from 2027-01-12; remaining public API access ends **March 2027**. Reddit is moving developers to its Developer Platform (Devvit), which runs apps inside Reddit communities, not external analytics tools. RSS ended 2026-11-13.
- **Consequence:** no official way for this app to read Reddit. Reddit discovery is marked **unavailable** by default.
- **Optional third-party:** some providers (e.g. ScrapeCreators, Apify actors) offer Reddit endpoints. Same caveat as TikTok: your call. ScrapeCreators' smallest paid pack is $47 one-time (25,000 credits, no expiry) which would break the monthly ceiling in the month it's bought, so it is **not** recommended unless you raise the ceiling.

## 3. Proposed monthly budget allocation (hard ceiling $20)

| Service | Default cap | Notes |
|---|---|---|
| Supabase (Free plan) | $0 | 500 MB DB, 500k Edge Function calls, 2 projects. Pro is $25/mo, over budget |
| YouTube, Twitch, Meta (own), Pinterest, TikTok (own) | $0 | Free official APIs |
| AI (Claude Haiku 5.5 + Sonnet 5.5) | $4 | See section 5 |
| X API | $7 | Pay-per-use credits, console limit set too |
| Optional third-party (Apify Free) | $0 (free $5 credit) | Off by default; your approval needed |
| Reserve | $9 | Unallocated; lets you raise X or AI later |

The app enforces the caps itself (per provider and total) and turns off optional paid requests when a cap is reached.

## 4. Third-party providers: the decision you'll need to make
Third-party providers fill the TikTok and Reddit gaps, but they collect public data outside the platforms' official APIs. The spec allows "licensed third-party providers" and forbids bypassing access controls. I can't verify any provider's licensing, so I've left them **off by default** and will ask you before enabling one.

## 5. AI cost estimate (Claude API, Anthropic first-party prices)
| Model | Input / 1M tokens | Output / 1M tokens | Use |
|---|---|---|---|
| Claude Haiku 5.5 | $0.10 | $0.50 | Genre classification, dedupe, topic labeling |
| Claude Sonnet 5.5 | $2.00 | $10.00 | Trend explanations, content ideas (on demand) |
Batch API halves the price for non-urgent jobs; prompt caching cuts repeated context.
- Classifying ~20,000 items/month at ~400 tokens each ≈ 8M input tokens on Haiku ≈ **$0.80–1.20**.
- ~150 on-demand explanations at ~6k in / 1k out on Sonnet ≈ **$3.30**.
- Embeddings for semantic matching: use the free open-source `gte-small` model that runs inside Supabase Edge Functions (stored in pgvector), with a local on-PC fallback, instead of a paid embedding API.

## 6. Other costs to know about
- **Windows code signing:** an unsigned installer works but shows a SmartScreen "unknown publisher" warning. Signing certificates/services cost money (roughly $10/month and up). Not included; optional later.
- **Developer accounts:** Google Cloud, Twitch, Meta, Pinterest, TikTok, X developer accounts are free to create. X needs credits purchased to make calls.

## Sources
- X pricing: https://docs.x.com/x-api/getting-started/pricing
- YouTube quota costs: https://developers.google.com/youtube/v3/determine_quota_cost
- YouTube Developer Policies (storage): https://developers.google.com/youtube/terms/developer-policies
- YouTube derived metrics policy: https://developers.google.com/youtube/terms/derived-metrics-policy
- Twitch API concepts: https://dev.twitch.tv/docs/api/guide/ ; summary: https://www.activepieces.com/blog/twitch-api-access-tokens-and-rate-limits-2026
- Threads keyword search: https://developers.facebook.com/documentation/threads/keyword-search ; April 2026 update: https://developers.facebook.com/blog/post/2026/04/14/whats-new-in-the-threads-api/
- Instagram hashtag search: https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/hashtag-search
- Facebook Page Public Content Access: https://developers.facebook.com/docs/features-reference/page-public-content-access
- Pinterest Trends: https://developers.pinterest.com/docs/analytics-and-reports/trends/
- TikTok Research API eligibility: https://apiserpent.com/blog/tiktok-research-api-2026 ; https://developers.tiktok.com/products/research-api
- TikTok Display API / scopes: https://developers.tiktok.com/docs/en/display-api-overview ; https://developers.tiktok.com/docs/en/tiktok-api-scopes
- Reddit API wind-down: https://www.digitalapplied.com/blog/reddit-api-rss-shutdown-ai-tools-deadlines (cites r/redditdev announcement of 2026-09-30); https://data365.co/blog/reddit-api-pricing
- Supabase pricing: https://supabase.com/pricing ; pausing: https://supabase.com/kb/faqs/platform/free-project-pausing
- Apify pricing: https://apify.com/pricing
- ScrapeCreators pricing: https://scrapecreators.com/
