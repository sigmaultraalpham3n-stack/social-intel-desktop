# Ask Google for more YouTube quota (free)

Trendscope gets 10,000 YouTube quota units a day for free. Google raises that for free too, after a short
compliance review ("audit"). It costs nothing; it only takes a form and some screenshots. Google usually answers
by email within a few days to a few weeks, and may ask follow-up questions.

It is optional: the wide YouTube scan already stays inside the free limit (it slows itself
down at 8,500 units a day). More quota simply lets it refresh view counts more often and cover more channels.

## Before you start (10 minutes)

1. **Make sure the privacy page is live.** Open https://trendscopeapp.github.io/privacy.html in your browser. If it
   says "404", the website pull request isn't merged yet: tell Claude.
2. **Find your Google Cloud project number.**
   1. Go to https://console.cloud.google.com and sign in with the Google account that made the YouTube API key.
   2. At the top left, click the project picker (next to "Google Cloud") and pick the project that has the YouTube key.
   3. On the **Dashboard** (or the **Welcome** page), the box **Project info** shows **Project number**: a long number
      such as `123456789012`. Copy it. (Not the "Project ID", which has letters.)
3. **Take three screenshots** (Windows key + Shift + S, then drag over the window; they save to Pictures > Screenshots).
   Keep the browser's address bar in each picture, and make each picture big (at least 1280 x 720):
   1. `privacy-policy-1.png`: https://trendscopeapp.github.io/privacy.html, top of the page.
   2. `privacy-policy-2.png`: the same page scrolled down to "Your Trendscope account".
   3. `homepage-privacy-link.png`: https://trendscopeapp.github.io scrolled to the very bottom, showing the
      "Privacy and terms" link.
   4. Also take `trendscope-app.png`: Trendscope open on the Overview page (this is the "dashboard" picture).

## Fill in the form (about 20 minutes)

Open https://support.google.com/youtube/contact/yt_api_form and fill it in like this. Anything not listed: leave it empty.

**Request type**
- Request type: **Complete a compliance audit to request for additional quota**

**Organization and contact information**
- Applying as: **an individual user**
- Your full legal name: your name
- Your organization's legal name: `self`
- Primary website: `https://trendscopeapp.github.io`
- Legal address: **United States**, then your street, city, state and ZIP
- Category: **Analytics and Business Intelligence**
- Organization size / type: **Independent Developer/Sole Proprietor**
- Primary contact: your name and your Gmail address. Tick **Same as Primary Contact** for the others if offered.

**Business model**
- Describe your organization's work as it relates to YouTube (paste this):

  > Trendscope is a free Windows desktop app made by an independent developer. It shows a small community of
  > creators (about 100 people) which public YouTube videos are trending in the United States and Canada right now,
  > how fast their views are growing, and which channels are rising, alongside Twitch and Kick. It only reads public
  > data through the YouTube Data API (videos.list with chart=mostPopular and by video id, channels.list,
  > playlistItems.list, channelSections.list, commentThreads.list, videoCategories.list) and the public channel
  > upload feeds. It never uses search.list. Optionally, a person can connect their own channel read-only
  > (YouTube Analytics) to see their own videos' performance. Statistics of channels people don't own are deleted or
  > refreshed within 30 days. The app never uploads, edits, comments, likes or deletes anything.

- Explain the value you provide to your users (paste this):

  > Small creators use Trendscope to spot rising topics early and decide what to make next, and to see how their own
  > videos perform. Every video links back to YouTube, so viewers watch on YouTube.

- Target audience: tick **Individual Content Creators**
- How does your API client make money: tick **Free service**
- Google representative: **No, I do not have a Google representative** (if the name/email boxes still show as
  required, type `None` and your own email)
- How did you first learn about the YouTube Data API: **Google Developer Documentation**

**API client overview**
- API client name: `Trendscope`
- Does the name contain "YouTube": **No**
- Primary access URL: `https://trendscopeapp.github.io`
- Privacy policy URL: `https://trendscopeapp.github.io/privacy.html`
- Terms of service URL: `https://trendscopeapp.github.io/privacy.html#terms`
- Is your API client publicly accessible: **No** (people need an approved account)
- Demo account: leave empty, and in **Special instructions** paste:
  > Trendscope is a Windows desktop app; new accounts are approved by hand. We can create a reviewer account on
  > request, just reply to this email.
- Tick the demo-account acknowledgment box.

**Use cases and quota**
- How many project numbers: **1**
- Google Cloud project number: the number from step 2 above
- Use case category: tick **Analytics & Reporting** and **Tools for Creators**
- Requires Google account sign-in (OAuth): **Yes** (only for the optional "Connect YouTube Analytics")
- Expected API usage volume: **1,000 to 10,000 requests per day**
- Evidence: upload `privacy-policy-1.png` and `privacy-policy-2.png` as the privacy policy screenshots,
  `homepage-privacy-link.png` as the homepage screenshot, and the privacy page screenshot again for Terms of Service
  (the terms are on the same page). If it asks for OAuth or dashboard screenshots, upload `trendscope-app.png`.
- Endpoints: tick **youtube.videos.list**, **youtube.channels.list**, **youtube.playlistItems.list**,
  **youtube.channelSections.list**, **youtube.commentThreads.list**, **youtube.videoCategories.list**
  (do NOT tick search.list).
- Total quota requested: **Above Default quota**
- Total per day quota: `100000`
- Detailed justification (paste this):

  > Trendscope scans public trending videos for the US and Canada every 30 to 120 minutes. It already avoids
  > search.list entirely: discovery uses chart=mostPopular and the free channel upload feeds, and stats are fetched
  > with videos.list in batches of 50 ids (1 unit per 50 videos) and channels.list in batches of 50. At 10,000 units
  > a day we can refresh about 3,000 channels a few times a day plus the tracked channels our users follow (up to 150
  > channels, 3 units each, every 3 hours). 100,000 units would let us refresh view counts of recent uploads hourly
  > (which is what makes growth-rate trends accurate) and cover more channels, still only with 1-unit read calls.
  > Data of channels users don't own is deleted or refreshed within 30 days.

**Attestations**: tick every box, then **Submit**.

## After you submit
- Google replies by email (check spam too). If they ask questions or for a demo account, forward the email to
  Claude in the project chat and we'll answer it together.
- When it's approved, nothing needs changing at first. Tell Claude the new daily number and the collectors'
  brakes (`backend/edge/src/scan-plan.ts`: `QUOTA_STOP`, `QUOTA_NO_EXPAND`) will be raised to use it.
