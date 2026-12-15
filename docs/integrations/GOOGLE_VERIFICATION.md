# Get Google to verify Trendscope (free)

**What this fixes:** when someone clicks **Connect YouTube Analytics** on the Performance page, Google shows
"Google hasn't verified this app" and "Go to ikcovmwyijzkafqzouqb.supabase.co (unsafe)". After Google verifies the
app, that screen is gone, Google's page says **Trendscope** instead of the Supabase address, and the 100-user limit for
unverified apps goes away.

**Cost:** $0. Google charges nothing for this kind of review ("sensitive scope verification"). If any page asks for a
card, billing account or payment: stop and tell Claude.

**Time:** about 1 hour of your time, spread over a few days. Google's review usually takes about 10 days, sometimes a few
weeks.

**What Claude already did:**
- Website: a clear section on the homepage about the optional Google sign-in, a full "Google user data" section in the
  privacy policy (with the Limited Use statement Google asks for), and a sign-in return page at
  `https://trendscopeapp.github.io/oauth/google/`.
- Backend: the Google sign-in can now send people back through that website page, so Google sees only the website's
  address (which you can prove you own) and never the Supabase address (which you can't).
- The texts to paste into Google's form are in Part 6 below.

Do the parts in order. Each part says what you should see when it worked.

---

## Part 1. Put the website changes live (2 minutes)

1. Open https://github.com/trendscopeapp/trendscopeapp.github.io/pulls and open the pull request
   **"Google verification: privacy policy, homepage section, sign-in return page"**.
2. Click **Merge pull request** → **Confirm merge**.
3. Wait 2 minutes, then open these three addresses. Each one must open (no "404"):
   - https://trendscopeapp.github.io/#youtube-analytics (shows "Your own watch time and retention, privately")
   - https://trendscopeapp.github.io/privacy.html#google-user-data (shows "Google user data")
   - https://trendscopeapp.github.io/oauth/google/ (says "This page only works right after the Google sign-in")

## Part 2. Prove to Google that you own the website (10 minutes)

Use the **same Google account** that owns the Google Cloud project **social-intel**.

1. Open https://search.google.com/search-console and sign in.
2. Click the property menu at the top left → **+ Add property**. (If it's your first time, the box opens by itself.)
3. In the **right** box, **URL prefix**, type `https://trendscopeapp.github.io/` and click **Continue**.
   (Not the left "Domain" box: that one needs DNS settings that GitHub's free website doesn't have.)
4. Under **HTML file**, click the download button. Your browser saves a small file named like
   `google1234567890abcdef.html` in **Downloads**. **Leave the Search Console tab open.**
5. In a new tab open https://github.com/trendscopeapp/trendscopeapp.github.io
6. Click **Add file** → **Upload files**. Drag the `google….html` file from Downloads onto the page.
7. At the bottom, leave **Commit directly to the main branch** selected and click **Commit changes**.
8. Wait 2 minutes. Open `https://trendscopeapp.github.io/google1234567890abcdef.html` (your file's real name). It should
   show one line starting with `google-site-verification:`. If it says 404, wait another minute and reload.
9. Go back to the Search Console tab and click **Verify**. You should see **Ownership verified**.

Never delete that `google….html` file from the website: Google re-checks it.

## Part 3. Switch the Google sign-in to the website address (15 minutes)

**3a. Merge the app change.** Open https://github.com/sigmaultraalpham3n-stack/social-intel-desktop/pulls, open
**"Google verification: sign-in returns through the website"**, click **Merge pull request** → **Confirm merge**.

**3b. Tell Google about the new return address.**
1. Open https://console.cloud.google.com and pick the project **social-intel** at the top.
2. Left menu (☰) → **Google Auth Platform** → **Clients** → click your client **Trendscope**.
3. Under **Authorized redirect URIs** click **+ Add URI** and paste exactly (with the `/` at the end):
   `https://trendscopeapp.github.io/oauth/google/`
   Keep the old Supabase address in the list for now. Click **Save**.

**3c. Tell the backend to use it.**
1. Open https://supabase.com/dashboard/project/ikcovmwyijzkafqzouqb/functions/secrets
2. Click **Add new secret**. Name: `GOOGLE_REDIRECT_URI` Value: `https://trendscopeapp.github.io/oauth/google/`
   Click **Save**.

**3d. Update the backend.** Open PowerShell and run these one at a time:
1. `cd C:\Users\Katie\Claude\social-intel-desktop`
2. `git fetch origin`
3. `git checkout main`
4. `git pull`
5. `pnpm.cmd install`
6. `node scripts/deploy-backend.mjs`

It ends with "Done" and no red errors.

**3e. Test it.** In Trendscope: **Performance** → YouTube box → **Connect YouTube Analytics** (or **Reconnect**).
Google's page should now say **trendscopeapp.github.io** where it used to say the Supabase address. Finish the sign-in
(Advanced → Go to … (unsafe) → Continue is still normal until Google verifies the app). You land on a page that says
**YouTube connected**.

If the test fails, nothing is broken for long: delete the `GOOGLE_REDIRECT_URI` secret in Supabase and the old way works
again. Tell Claude what the page said.

**3f. Clean up (only after 3e worked).** Back in **Clients** → **Trendscope**, click the bin icon next to
`https://ikcovmwyijzkafqzouqb.supabase.co/functions/v1/google-oauth` → **Save**.

## Part 4. Fill in the Branding page and verify it (10 minutes)

1. Google Cloud → **Google Auth Platform** → **Branding**.
2. Fill it in exactly like this:
   - **App name:** `Trendscope`
   - **User support email:** your Gmail
   - **App logo:** leave empty (a logo is optional and only adds more checks)
   - **Application home page:** `https://trendscopeapp.github.io/`
   - **Application privacy policy link:** `https://trendscopeapp.github.io/privacy.html`
   - **Application terms of service link:** `https://trendscopeapp.github.io/privacy.html#terms`
   - **Authorized domains:** only `trendscopeapp.github.io`. If `supabase.co` is listed, click its bin icon to remove it.
   - **Developer contact information:** your Gmail
3. Click **Save**.
4. On the same page (or **Verification Center** in the left menu), click **Verify branding** and let the automatic check
   run. It usually takes a few minutes. When it passes, click **Publish branding** (Google forgets a passed check after 7
   days if you don't).

**If Google says "Domain not found" or "domain not verified" for `trendscopeapp.github.io`:** check that Part 2 showed
"Ownership verified" with the same Google account you're using now. If it still refuses, stop and tell Claude. Some
people report that Google won't accept free `github.io` addresses. The fix then is a custom website address (about $10
to $12 a year), which needs your OK because it costs money.

## Part 5. Record the demo video (15 minutes)

Google wants a short video (1 to 3 minutes) of the real sign-in, in English. No voice needed: what's on screen is what
counts. Sign in with the Google account that owns your YouTube channel, and close anything private first.

**How to record on Windows (free):** press **Windows key + Shift + R** (Snipping Tool video), drag over your whole screen,
click **Start**. Press the red stop button when you're done; the video opens in Snipping Tool. Click **Save** (the disk
icon) and save it to **Videos** as `trendscope-google-demo.mp4`. (If that shortcut does nothing, open **Snipping Tool**
from the Start menu and pick the video camera icon.)

**Before recording:** in Trendscope, Performance page, click **Unlink** under YouTube so you can show the whole
connection from the start. Then link your handle again (type it, click **Link**) so only Analytics is missing.

**Record these steps in order:**
1. Show https://trendscopeapp.github.io in the browser for 3 seconds, scroll to "Your own watch time and retention,
   privately", then open the **Privacy** link and scroll to "Google user data" for a few seconds.
2. Switch to Trendscope → **Performance**. Show the YouTube box with **Connect YouTube Analytics**. Click it.
3. Your browser opens Google's sign-in. **Click once in the address bar** so the full address is visible, and slowly
   press the **End** key so the end of the address shows too. Google requires the `client_id=` part of the address to
   be visible in the video. Hold for 3 seconds.
4. Pick your Google account. On the permissions page, scroll slowly so both permissions are readable
   ("See your YouTube account" and "View YouTube Analytics reports for your YouTube content") and the name
   **Trendscope** is visible. (Before Google verifies the app, an "unverified" warning appears first: click **Advanced**
   → **Go to trendscopeapp.github.io (unsafe)**. That's expected in the video.)
5. Leave every box ticked, click **Continue**. Show the **YouTube connected** page.
6. Back in Trendscope → **Performance**, click **Check now**, wait until the numbers load. Show:
   - the YouTube channel card (subscribers, views),
   - the **Audience** row (watch time, average % viewed),
   - click one video in the list so it opens, and show its **retention curve** and per-video numbers.
   This shows what each permission is used for.
7. Click **Unlink** under YouTube to show people can disconnect. Stop recording.

**Upload it:** open https://studio.youtube.com → **Create** (top right) → **Upload videos** → pick the file. Title:
`Trendscope - Google OAuth demo`. "Made for kids": **No**. Click **Next** until **Visibility**, choose **Unlisted**,
click **Save**. Copy the video link (looks like `https://youtu.be/…`).

After recording, link your channel and connect YouTube Analytics again so your Performance page keeps working.

## Part 6. Send the verification request (15 minutes)

1. Google Cloud → **Google Auth Platform** → **Data Access**. Check that exactly these two are listed under
   "Your sensitive scopes" (and nothing else anywhere):
   - `.../auth/youtube.readonly`
   - `.../auth/yt-analytics.readonly`
   If there are others, tick them and remove them, then **Save**.
2. Open **Verification Center** (left menu) and click **Prepare for verification** (or **Submit for verification**).
   Click through the pages. When Google asks, paste these texts.

**Justification for `youtube.readonly`** (copy everything in the box):

```
Trendscope is a Windows desktop app that shows YouTube creators what is trending and, on its Performance page, how their own channel is doing. When a signed-in user clicks "Connect YouTube Analytics", Trendscope makes one read-only call to the YouTube Data API, channels.list with part=snippet and mine=true, to identify the channel the user authorized (channel ID, title and handle). This lets us attach the user's analytics to the right channel and show it next to that channel's public statistics. We make no other calls with this scope and never upload, edit, comment, rate or delete anything. A narrower scope is not available: youtube.readonly is the narrowest scope that allows channels.list with mine=true, and the other YouTube Data API scopes (youtube, youtube.force-ssl, youtube.upload, youtubepartner) all grant broader or write access.
```

**Justification for `yt-analytics.readonly`** (copy everything in the box):

```
Used only to show the user their own channel's analytics on the Performance page of the Trendscope app. We call the YouTube Analytics API reports.query with ids=channel==MINE for the metrics views, estimatedMinutesWatched, averageViewDuration, averageViewPercentage, likes, dislikes, comments, shares, subscribersGained and subscribersLost (lifetime per video, and channel totals for the last 28 days), and audienceWatchRatio and relativeRetentionPerformance by elapsedVideoTimeRatio for one video at a time to draw its audience-retention curve. These numbers are only available through the YouTube Analytics API. They are shown only to the user who connected the channel, are never shared, sold or used for advertising, and are deleted together with the tokens when the user disconnects. yt-analytics.readonly is the narrowest scope that allows these reports; we do not request yt-analytics-monetary.readonly or any write scope.
```

**"How will the app use these scopes" / description of the app** (if asked):

```
Trendscope (https://trendscopeapp.github.io/) is a free Windows desktop app that shows trending videos and streams on YouTube, Twitch and Kick. Connecting YouTube Analytics is optional: a creator clicks "Connect YouTube Analytics" on the Performance page, approves read-only access on Google's page, and then sees their own channel's watch time, average view duration, average percentage viewed and per-video audience-retention curves in the app. The OAuth flow uses a Web application client; the authorization code is exchanged server-side and the tokens are stored encrypted in our database vault, never on the user's PC. Users can disconnect at any time on the Performance page, which deletes the tokens and all stored analytics.
```

3. **Demo video link:** paste your Unlisted YouTube link from Part 5.
4. **Documentation links** (optional, up to 3): `https://trendscopeapp.github.io/privacy.html#google-user-data`
5. Tick the boxes agreeing to Google's policies and click **Submit**.

You should see "Verification in progress" (or "Under review").

## Part 7. While Google reviews (up to a few weeks)

- Google writes from an address ending in `@google.com` (often "Trust and Safety" or "OAuth API Verification") to your
  Gmail. **Check Gmail and the Spam folder every couple of days.** The review pauses until you answer.
- If they ask for changes (for example to the privacy policy or video), forward the request to Claude or paste it in
  the project chat. Don't change the scopes yourself while the review runs.
- Everything keeps working meanwhile: people still see the "unverified" screen and click **Advanced** → **Go to …**.
- When Google approves, you get an email. From then on, the warning is gone for everyone. Nothing to install.

## Rules that keep the verification valid

- Keep the `google….html` file on the website, keep `privacy.html` and `oauth/google/` where they are.
- If the app ever asks Google for more or different permissions, the privacy policy must say so first, and Google may
  need to review again.
- Don't put the Supabase address back as the redirect URI or authorized domain.
