# Social Intel: user guide

This guide is for using the app day to day. You don't need to know any code.

For new people (install, request access, linking accounts, everything step by step) use [GETTING_STARTED.md](GETTING_STARTED.md), which is also the **Guide** page inside the app.

## Opening the app
- Press the **Windows key**, type `Social Intel`, and click it. You can also double-click the desktop shortcut.
- The first time, Windows may show **"Windows protected your PC"**. This happens because the app isn't signed with a paid certificate. Click **More info**, then **Run anyway**. This is expected and safe for this app.

## Signing in
- Use your **iCloud email** (the one that starts with "jjm") and the app password. Your Gmail address won't work here.
- The app remembers you. Windows encrypts your sign-in on this PC, so you normally sign in only once.
- To sign out, go to **Settings**, then **Sign out**.

## Where the data comes from and how fresh it is
Everything is collected online, even while your PC is off. Opening the app only shows what's already been collected.

| Source | How often | Notes |
|---|---|---|
| YouTube trending (US, overall and by category) | every 3 hours | Free. English videos with English titles from US-based channels (or channels that don't say where they're based). YouTube rules mean data on other people's videos is kept for 30 days at most |
| YouTube creator subscriber counts | once a day per creator | Hidden subscriber counts show as "Not available" |
| Twitch live streams | every hour | Free. English streams with English titles (Twitch doesn't say which country a streamer is in) |
| Twitch top clips | every 3 hours | Free. English clips only |
| Accounts you track (Tracked Accounts tab) | every 3 hours | Free. YouTube, Twitch and Kick, any language or country: you picked them |
| Highlights | every 6 hours (tracked Twitch channels every 3 hours) | Free. See "Highlights" below |
| Your own YouTube channel (@4fourqx) | every 6 hours | Public stats only |
| Trend scores, topics, genres | every hour at :40 | Computed from the data above |
| Creator scores | every hour at :45 | |
| Data-quality checks | every hour at :50 | See "Something looks wrong" below |

TikTok, Instagram, Facebook, Threads, X, Reddit and Pinterest are not collected yet. Some need approval from the platform, some cost money, and TikTok trend data has no legitimate API. Their tabs and filters say so instead of showing made-up numbers.

## What the numbers mean
- **"Not available"** means the platform doesn't give us that number. The app never guesses or fills in a 0.
- **Trend score (0–100)** is how fast something is growing compared with similar items on the same platform, plus its size and engagement. More detail is in `docs/architecture/TREND_SCORING.md`.
- **Stage**:
  - *Early* means growing fast while still small.
  - *Emerging* means growing much faster than similar items.
  - *Established* means big and holding steady.
  - No stage means nothing unusual is happening.
- **Confidence** (*high*, *moderate*, *low* or *insufficient*) shows how much data the score is based on. *Insufficient* means we have only one snapshot so far, so wait for the next collection.
- **Creator score** mixes subscriber growth over the last day (45%), how well the creator's current items score (40%), and channel size (15%). When a part is missing, the score uses only the parts it has.

## The tabs
- **Overview** is the dashboard of everything at a glance.
- **Trending Now**, **Emerging Trends** and **Trending Videos** are lists of items. Click a row to open it in your browser.
- **Trending Topics** shows hashtags that several creators are using at once.
- **Rising Creators** shows creators whose items, and now subscriber counts, are climbing.
- **Genre Explorer** and **Platform Analytics** compare genres and platforms.
- **Highlights** lists the most popular moments inside trending and tracked streams and videos as timestamps. Click a time to open the video or Twitch VOD right at that moment.
- **Tracked Accounts** lets you follow any public YouTube, Twitch or Kick channel (Kick shows live status and viewers only; it has no highlights). Pick the platform, type `@name` or paste the channel link, and press **Track**. Each account shows its latest videos, VODs, clips, whether it's live, subscriber growth (YouTube) and highlights. **Check now** refreshes one right away; **Remove** stops tracking it. Up to 25 accounts.
- **Performance** shows your own YouTube channel's stats over time.
- **Settings** has the dark/light theme, background and tray options, the **refresh schedule** (how often each collector runs; all options are free) and **monthly budget caps** (never above $20 in total).
- **AI Insights** is off until you approve adding an AI key. It's capped at $4 a month.

## Highlights: how the timestamps are found
- **Twitch:** viewers make clips of the moments they like, and Twitch records where each clip starts in the stream. Clips within 30 seconds of each other count as one moment, ranked by total clip views. A time marked "≈" is estimated (the stream had no saved VOD yet).
- **YouTube:** the top 100 comments are checked for timestamps people quote ("4:20 had me dying"). Comments close together count as one moment, weighted by how many likes they have. Comments that list many timestamps (chapter lists) are skipped. Only videos 4 minutes or longer are checked.
- YouTube's "Most replayed" graph and Twitch chat activity aren't available through the official free APIs, so they aren't used.

## Updating the app
New versions are built on your PC into the project's `apps\desktop\release` folder, either by Claude or with `pnpm.cmd release:win` in PowerShell from the project folder.
- Within an hour, or the next time you open it, the app shows a bar at the top: **"Version X is ready"**.
- Click **Install now**. The app closes and the installer opens. Click through it. Your sign-in and settings are kept.
- **Later** hides the bar until the next version.
- Versions from before 0.1.1 can't do this. Install 0.1.1 once by hand: open the release folder and double-click `SocialIntel-Setup-0.1.1.exe`.

When Claude says there are **backend updates** (new database steps), open PowerShell and run these 3 lines one at a time:
```
cd C:\Users\Katie\Claude\social-intel-desktop
git pull
node scripts/deploy-backend.mjs
```
Wait until it finishes, then reply "deployed".

## Something looks wrong
- **Sign-in fails.** Check that you used the iCloud address, not Gmail. If it still fails, tell Claude. It can reset the password safely from the Supabase dashboard.
- **A tab is empty.** Data may not have been collected yet, for example right after a new feature was added. Wait for the next run (see the table above).
- **Numbers look stuck or strange.** The hourly data-quality check flags this:
  - collectors that stopped running or keep failing
  - views that jump more than 50× in a few hours
  - likes higher than views
  
  Tell Claude, and it can read the flags. Flags never change or delete your data.
- **The app won't open.** Restart the PC and try again. If it still won't open, take a screenshot (**Windows + Shift + S**) and paste it in the chat.

## Costs
Everything running today is free. The project has a hard ceiling of **$20 a month** for paid services, and nothing paid is switched on without your approval.
