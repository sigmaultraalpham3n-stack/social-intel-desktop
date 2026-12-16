# User Actions

Things only Jackson can do. Status: ☐ open · ☑ done. Costs stated for each. Detailed steps for later items are written out when we reach them.

## Handles, inventory, social links, picture frames (2026-12-16, app 0.3.8)

### ☐ A61. Fix "UPDATE requires a WHERE clause" when saving links — free, about 2 minutes
After the pull request "Fix saving community links" is merged, open PowerShell and run these one at a time:
1. `cd C:\Users\Katie\Claude\social-intel-desktop`
2. `git pull`
3. `node scripts/deploy-backend.mjs`
No app update needed: save the link again in Settings > Community links. (If A59 isn't done yet, doing A59 now covers this too.)

### ☐ A59. Update the backend, then release 0.3.8 — free, about 5 minutes
After the pull request "Release 0.3.8" is merged, open PowerShell and run these one at a time:
1. `cd C:\Users\Katie\Claude\social-intel-desktop`
2. `git fetch origin`
3. `git checkout main`
4. `git pull`
5. `pnpm.cmd install`
6. `node scripts/deploy-backend.mjs`
It ends with "Done" and no red errors (covers A58, A57 and A55 if they're still open). Then GitHub > social-intel-desktop > **Actions** > **Release** > **Run workflow** (leave "held") > **Run workflow**, wait for the green tick, and send it from the app's **Updates** page. Run Release only once per version: a second run fails with "already published", which is harmless.

### ☐ A60. Add your TikTok, YouTube and Instagram links when they exist — free, 1 minute each
In the app: **Settings** > **Community links**, paste the page link (for example https://www.tiktok.com/@yourname) and press **Save**. Each one appears as a round button on the sign-in screen; empty ones stay hidden.

## Profile upgrades, part 2 (2026-12-15, app 0.3.7)

### ☐ A58. Update the backend for photo banners, borders and follower achievements, then release 0.3.7 — free, about 5 minutes
After the pull request "Follower achievements with varied rewards" is merged, open PowerShell and run these one at a time:
1. `cd C:\Users\Katie\Claude\social-intel-desktop`
2. `git fetch origin`
3. `git checkout main`
4. `git pull`
5. `pnpm.cmd install`
6. `node scripts/deploy-backend.mjs`
It ends with "Done" and no red errors. If you haven't done A57 (or A55) yet, this one covers them too: skip straight here. Then GitHub > social-intel-desktop > **Actions** > **Release** > **Run workflow** (leave "held") > **Run workflow**, wait for the green tick, and send it from the app's **Updates** page. If you already released 0.3.6, 0.3.7 simply replaces it.

## Profile upgrades (2026-12-15, app 0.3.6)

### ☐ A57. Update the backend for @ handles and tags, then release 0.3.6 — free, about 5 minutes
After the pull request "Profile tags next to the display name" is merged, open PowerShell and run these one at a time:
1. `cd C:\Users\Katie\Claude\social-intel-desktop`
2. `git fetch origin`
3. `git checkout main`
4. `git pull`
5. `pnpm.cmd install`
6. `node scripts/deploy-backend.mjs`
It ends with "Done" and no red errors. This gives everyone an @ automatically and adds the tags. Then release 0.3.6 the usual way (GitHub > Actions > Release). If A55 isn't done yet, this one covers it too (same command). The later profile items (VIP photo banners, borders, follower achievements) will add one more step like this when they're built.

## Downtime (2026-12-15, app 0.3.5)

### ☐ A55. Update the backend so Downtime works, then release 0.3.5 — free, about 5 minutes
After the pull request "Downtime: pause any page or feature while it's being fixed" is merged, open PowerShell and run these one at a time:
1. `cd C:\Users\Katie\Claude\social-intel-desktop`
2. `git fetch origin`
3. `git checkout main`
4. `git pull`
5. `pnpm.cmd install`
6. `node scripts/deploy-backend.mjs`
It ends with "Done" and no red errors. This adds the Downtime table and updates the Google, TikTok, feedback and request-access functions so they refuse paused flows. Then release 0.3.5 the usual way (GitHub > Actions > Release). The Downtime menu shows in the sidebar for you and co-owners once you're on 0.3.5; pauses then reach everyone on 0.3.5 or newer within about 20 seconds, with no further updates.

## Scan more content (2026-12-15, app 0.3.4)

### ☐ A53. Update the backend so the wider scan starts — free, about 5 minutes
After the pull request "Scan much more content, stay under 500 MB" is merged, open PowerShell and run these one at a time:
1. `cd C:\Users\Katie\Claude\social-intel-desktop`
2. `git fetch origin`
3. `git checkout main`
4. `git pull`
5. `pnpm.cmd install`
6. `node scripts/deploy-backend.mjs`
It ends with "Done" and no red errors. The wide YouTube scan then runs every 30 minutes by itself. Release 0.3.4 the usual way (Actions > Release) so Settings shows the new "YouTube wide scan" schedule.

### ☐ A54. (Optional) Ask Google for more YouTube quota — free, about 30 minutes
Follow docs/integrations/YOUTUBE_QUOTA_REQUEST.md (also saved as /mnt/project-files/pc-app/docs/YOUTUBE_QUOTA_REQUEST.md). Needs the website privacy page to be live first.

## Owner lock, admin perks, bulk items, owner recovery (2026-12-15, app 0.3.3)

### ☐ A51. Merge "Owner lock, admin perks and bulk item grants", then update the backend — free, about 5 minutes
Merge the pull request on GitHub (**Merge pull request** > **Confirm merge**). If the Discord pull request (0.3.1) merges first and GitHub shows a conflict, tell Claude. Then open PowerShell and run these one at a time:
1. `cd C:\Users\Katie\Claude\social-intel-desktop`
2. `git fetch origin`
3. `git checkout main`
4. `git pull`
5. `pnpm.cmd install`
6. `node scripts/deploy-backend.mjs`
Then release 0.3.3 the usual way (Actions > Release).

### A52. Only if you're ever locked out of the owner account — free, about 2 minutes
Works from your PC (the one where `deploy-backend.mjs` works). Open PowerShell and run:
1. `cd C:\Users\Katie\Claude\social-intel-desktop`
2. `node scripts/owner-recovery.mjs --generate`
It prints a one-time password for the owner account and signs the owner out everywhere else. Sign in to Trendscope with your owner email and that password, then run `node scripts/owner-recovery.mjs` (without `--generate`) to type your own (hidden, twice). If you no longer have the owner email, add `--email your-new@email.com` to step 2. You can also ask Claude in this project to "generate an owner login": it will run the same script on your PC (you approve it on screen). There is no backdoor in the app itself on purpose.

## Deploy everything merged on 2026-12-15 (start here)

## Faster loading (2026-12-15)
The "Speed up app loading" pull request makes the app 0.3.2 and adds database indexes. Once it's merged, A48 (update the backend) puts the indexes live and A49 (publish, pick the newest version) sends 0.3.2 to everyone. To try it on your own PC first, follow the saved guide /mnt/project-files/pc-app/docs/INSTALL_UPDATE_PRIVATELY.md.

## Discord invite in the app (2026-12-15)
Merge the pull request "Discord invite: Join card and Problem note" **before** A48/A49 below, so the backend update and the release include it (the release becomes 0.3.1). Nothing Discord-related shows in the app until you do A50.

### ☐ A50. Paste a never-expiring Discord invite in the app — free, 2 minutes
1. Get a link that never expires. Either: the Discord setup script (scripts/discord-setup, /mnt/project-files/discord/DISCORD_SETUP.md) prints one at the end ("Your invite link (never expires)"); or, in Discord: right-click the server name (or click it at the top left) > **Invite People** > **Edit invite link** at the bottom > **Expire After: Never** > **Max Number of Uses: No limit** > **Generate a New Link** > **Copy**. Invite links are on #welcome by default; pick #welcome if Discord asks.
2. In Trendscope (signed in as the owner): **Settings** > **Discord invite** > paste the link > **Save**. The card and the Problem note appear for everyone within a minute; no app update needed. Clear the box and Save to hide them again.

Every open pull request is merged into main (profiles, banners, themes, levels, Records, messages, VIP, update rollout, per-video analytics, website links, Google steps). The app version is now 0.3.0. A39, A43 and the deploy in A46 are all covered by A48 below.

### ☐ A48. Update the cloud backend — free, about 5 minutes
Open PowerShell (Start menu > type PowerShell > Enter) and run these one at a time, pressing Enter after each:
1. `cd C:\Users\Katie\Claude\social-intel-desktop`
2. `git fetch origin`
3. `git checkout main`
4. `git pull`
5. `pnpm.cmd install`
6. `node scripts/deploy-backend.mjs`

### ☐ A46 (token part only). Then do steps 1-4 of A46 below and, in a fresh PowerShell window: `cd C:\Users\Katie\Claude\social-intel-desktop`, then `node scripts/set-release-token.mjs`.

### ☐ A49. Publish 0.3.0 to everyone — free
social-intel-desktop > **Actions** > **Release** > **Run workflow** > **Who gets this version**: **everyone-now** > **Run workflow** (this is A47). Wait for the green tick (about 10 minutes).

## Admin records, messages and VIP (2026-12-15)

### ☑ A44. Merge the admin pull requests in order — free
After A42 (the Profiles pull request must be merged first), merge oldest first: "Records tab", "Messages to everyone", "Admins change usernames", then "VIP payments". Each: open it > **Merge pull request** > **Confirm merge**. Then run A43 again (it deploys everything at once).

### ☐ A45. Later, only when you want to sell VIP: set up Stripe — free to set up, Stripe keeps about $0.41 of each $2.99
You decided not to set up payments yet (2026-12-15). Until you do, nobody sees a Buy button. When you're ready, tell Claude and you'll get click-by-click steps. The short version: make a free Stripe account (the account holder must be 18 or older), create a $2.99 monthly Payment Link, add a webhook pointing at the app's `vip-webhook` function, save its signing secret with `pnpm.cmd exec supabase secrets set`, and paste the Payment Link in **Records > Payments**.

## Update rollout: beta testers first, then everyone (2026-12-15)
Merge order: the Records pull request ("Records tab: strikes, VIP and beta flags") first, then "Control who gets each update and when".

### ☐ A46. Connect the download page to the Updates page — free
This lets the app publish a version for everyone on the download page (website link and older copies) when you press Release now or a scheduled time comes. Without it, beta and early sending still work for copies with the Updates page.
1. Open **https://github.com/settings/personal-access-tokens/new** (GitHub > your picture > Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token).
2. **Token name**: `Trendscope rollout`. **Expiration**: pick the longest (1 year), and set a reminder to repeat this step.
3. **Repository access**: **Only select repositories** > pick **sigmaultraalpham3n-stack/trendscope**.
4. **Permissions** > **Repository permissions** > **Contents** > **Read and write**. Click **Generate token**, then the copy button next to it.
5. Open PowerShell (Start menu > type PowerShell > Enter) and type, one line at a time, pressing Enter after each:
   - `cd C:\Users\Katie\Claude\social-intel-desktop`
   - `git fetch origin`
   - `git checkout main`
   - `git pull`
   - `pnpm.cmd install`
   - `node scripts/deploy-backend.mjs` (adds the rollout tables and the sync-releases function; takes a few minutes)
   - `node scripts/set-release-token.mjs`, then right-click to paste the token (nothing shows; that's normal) and press Enter. It says "Saved."

### ☐ A47. The first release with the Updates page goes to everyone — free
Copies before this version can't see held versions, so publish the first one the old way once: social-intel-desktop > **Actions** > **Release** > **Run workflow** > under **Who gets this version** pick **everyone-now** > **Run workflow**. After that, leave it on **held** (the default): each new version waits on the app's **Updates** page (owner and co-owners, left menu under System) until you press **Send now** for beta testers, **Release now** for everyone, or set a time with **Schedule…**.
## Per-video analytics in Performance (2026-12-15)

### ☐ A41. Switch on YouTube Analytics sign-in (Google) — free, about 10 minutes
**Why:** watch time, retention (average % viewed and the retention curve) and per-video subscribers only come from YouTube's official Analytics API, which needs a read-only Google sign-in. Everything else in the new Performance view works without this step.
1. Open **https://console.cloud.google.com** and, in the project picker at the top, choose **social-intel** (the project that holds your YouTube API key).
2. In the search bar at the top type **YouTube Analytics API**, open it and click **Enable**.
3. Left menu (☰): **Google Auth Platform** → **Branding** (click **Get started** if asked). App name `Trendscope`, user support email = your Gmail, Audience **External**, contact email = your Gmail, tick the agreement, **Create**. For **App home page** and **Privacy policy** you can use `https://trendscopeapp.github.io`. Under **Authorized domains** type the names only, without `https://`: `trendscopeapp.github.io` and (click **+ Add domain**) `supabase.co`. Click **Save**. A "not verified" / "Verify branding" box on this page is normal: ignore it.
4. **Data Access** → **Add or remove scopes** → in "Manually add scopes" paste both lines below, click **Add to table**, then **Update** and **Save**:
   `https://www.googleapis.com/auth/youtube.readonly`
   `https://www.googleapis.com/auth/yt-analytics.readonly`
5. **Audience** → under Publishing status click **Publish app** → **Confirm**. Google may warn that the app "needs verification" or will be "unverified": that's expected and free to ignore. Confirm anyway (unverified apps work for up to 100 users). If it won't publish, stay in **Testing**: under **Test users** click **+ Add users**, add your Gmail, **Save**. In Testing, Google signs you out every 7 days, so you press Reconnect in the app once a week.
6. **Clients** → **+ Create client** → Application type **Web application**, name `Trendscope`. Under **Authorized redirect URIs** click **+ Add URI** and paste `https://ikcovmwyijzkafqzouqb.supabase.co/functions/v1/google-oauth`. Click **Create**. Click **Download JSON** right away (the secret is shown only once). Don't paste either value in chat.
7. Open **https://supabase.com/dashboard/project/ikcovmwyijzkafqzouqb/functions/secrets** and add two secrets: `GOOGLE_CLIENT_ID` = the Client ID, `GOOGLE_CLIENT_SECRET` = the Client secret. Click **Save**.
8. Deploy the backend (after the PR is merged). Open PowerShell and run these one at a time:
   ```
   cd C:\Users\Katie\Claude\social-intel-desktop
   git checkout main
   git pull
   node scripts/deploy-backend.mjs
   ```
9. In the app: **Performance** → YouTube box → **Connect YouTube Analytics**. Pick the Google account that owns @4fourqx. Google will say "Google hasn't verified this app": click **Advanced** → **Go to Trendscope (unsafe)** (it's your own app) → leave every box ticked → **Continue**. Back in the app press **Check now**.
If Google asks for a card or billing account at any point: stop and tell Claude.

## Cut foreign content and reset (2026-12-15)

### ☑ A38. Merge the three pull requests, in order — free
On github.com > social-intel-desktop > **Pull requests**, open each one, click **Merge pull request** > **Confirm merge**, in this order:
1. "Scan mostly North America and cut foreign content"
2. "English only filter on the Discover tabs"
3. "Start Discover fresh button (owner and co-owners)"
Each one builds on the one before, so merging out of order shows extra changes.

### ☐ A39. Update the cloud backend — free
Open a **new** PowerShell window and run these one line at a time:
```
cd C:\Users\Katie\Claude\social-intel-desktop
git checkout main
git pull
pnpm.cmd install
node scripts/deploy-backend.mjs
```
The stricter North America filter starts with the next collection (within the hour). Old foreign items fade out within about a day, or press the reset button after A40.

### ☑ A40. Publish 0.2.2 — free
social-intel-desktop > **Actions** > **Release** (left) > **Run workflow** > **Run workflow**. Wait for the green tick (about 10 minutes). Everyone's app offers the update. Then Settings > **Start Discover fresh** > **Reset Discover…** > **Yes, start fresh** if you want a clean slate straight away.
## Profiles, banners, themes and levels (2026-12-15)

### ☑ A42. Merge the pull requests in order — free
On github.com > sigmaultraalpham3n-stack/**social-intel-desktop** > **Pull requests**, merge these oldest first (each one contains the one before it, so after a merge the next one shrinks to its own changes): "Faster levels", "Profiles, usernames, pictures and inventory", then the banner and theme ones. For each: open it > **Merge pull request** > **Confirm merge**.

### ☐ A43. Update the backend (adds profiles, inventory, banner drops, themes) — free
Open a new PowerShell window and run these one at a time:
1. `cd C:\Users\Katie\Claude\social-intel-desktop`
2. `git checkout main`
3. `git pull`
4. `pnpm.cmd install`
5. `node scripts/deploy-backend.mjs`
Then rebuild the app the usual way (Actions > Release, or `pnpm.cmd release:win`).


## Trendscope rename and website (2026-12-14)

### ☐ A38. Website address trendscopeapp.github.io — free
1. https://github.com/organizations/plan > **Create a free organization** > name `trendscopeapp`, your email, **My personal account**, accept terms > **Next** > **Complete setup**.
2. https://github.com/organizations/trendscopeapp/repositories/new > name `trendscopeapp.github.io`, **Public**, no README > **Create repository**.
3. https://github.com/apps/claude/installations/select_target > **trendscopeapp** > **All repositories** > **Install**. Then Claude puts the website there; the old address forwards to it.

### ☑ A33. Rename the download repo to trendscope — free
1. Open **https://github.com/sigmaultraalpham3n-stack/social-intel-download**
2. Click **Settings** (top bar, gear icon).
3. In **Repository name** at the top, replace `social-intel-download` with `trendscope` and click **Rename**.
Old links keep working: GitHub forwards the old address to the new one.

### ☑ A34. Merge the two pull requests — free
1. sigmaultraalpham3n-stack/**trendscope** > **Pull requests** > "Trendscope website" > **Merge pull request** > **Confirm merge**.
2. sigmaultraalpham3n-stack/**social-intel-desktop** > **Pull requests** > "Rename the app to Trendscope" > **Merge pull request** > **Confirm merge**. (It also contains the Discord script from PR #6, so #6 can be closed afterwards.)

### ☑ A35. Make the download repo public and turn on the website — free
1. sigmaultraalpham3n-stack/trendscope > **Settings** > scroll to **Danger Zone** > **Change visibility** > **Make public**, confirm (skip if already done in A30).
2. Same Settings page, left menu > **Pages**. Under **Build and deployment** > **Source** pick **Deploy from a branch**. Under **Branch** pick **main**, then the folder box **/docs**, click **Save**.
3. Wait about 2 minutes, refresh: the page shows "Your site is live at https://trendscopeapp.github.io/ (or the old address, which forwards)".

### ☑ A36. Publish 0.2.1 (Trendscope) — free
Needs A31's two secrets (the RELEASES_TOKEN keeps working after the rename). social-intel-desktop > **Actions** > **Release** (left) > **Run workflow** > **Run workflow**. Wait about 10 minutes for the green tick. Then the website's **Download for Windows** button works. Copies already on 0.2.0 get the update by themselves and turn into Trendscope.

### ☐ A37. Optional: update the backend and Discord — free
- New PowerShell window, one line at a time: `cd C:\Users\Katie\Claude\social-intel-desktop`, `git checkout main`, `git pull`, `pnpm.cmd install`, `node scripts/deploy-backend.mjs` (feedback and access emails then come from "Trendscope"; their subject tags stay `[SocialIntel Feedback]` / `[SocialIntel Access]` so Gmail searches keep working).
- If the Discord server is set up: run the Discord setup again (scripts/discord-setup/README.md, "Update later"); it renames the server and updates the posts.

## Public release (2026-12-14)

### ☑ A28. Merge the pull requests — free
On GitHub, open sigmaultraalpham3n-stack/social-intel-desktop > **Pull requests**. Merge them newest first so no base branch needs changing: #7, then #5, #4, #3 and #2 last (that one goes into main). Open each, click **Merge pull request**, then **Confirm merge**, and skip "Delete branch". #6 (Discord script) merges into main on its own.

### ☐ A29. Deploy the backend — free
Open a new PowerShell window and run one line at a time:
1. `cd C:\Users\Katie\Claude\social-intel-desktop`
2. `git checkout main`
3. `git pull` (success: a list of changed files)
4. `pnpm.cmd install` (success: "Done")
5. `node scripts/deploy-backend.mjs` (adds migration 000026 and the request-access function; success: it ends with "Backend deployed.")

### ☐ A30. Make the download page public — free
github.com/sigmaultraalpham3n-stack/social-intel-download > **Settings** (top bar) > scroll to **Danger Zone** > **Change visibility** > **Make public**, confirm. It only holds the download page and installers, no code.

### ☐ A31. Two secrets for the Release button — free
1. Token: github.com > your picture (top right) > **Settings** > **Developer settings** (bottom left) > **Personal access tokens** > **Fine-grained tokens** > **Generate new token**. Name `social-intel-releases`, expiration 1 year, Repository access **Only select repositories** > `social-intel-download`, Permissions > Repository permissions > **Contents: Read and write**. Click **Generate token** and copy it.
2. In social-intel-desktop > **Settings** > **Secrets and variables** > **Actions** > **New repository secret**: name `RELEASES_TOKEN`, paste the token, **Add secret**.
3. **New repository secret** again: name `SUPABASE_PUBLISHABLE_KEY`, value = the `MAIN_VITE_SUPABASE_PUBLISHABLE_KEY` line's value in `apps\desktop\.env.local` on your PC (open it with Notepad). This key is meant to be public; RLS protects the data.

### ☑ A32. Publish 0.2.0 and install it — free
social-intel-desktop > **Actions** > **Release** (left) > **Run workflow** > **Run workflow**. Wait about 10 minutes for the green tick. Then download https://github.com/sigmaultraalpham3n-stack/social-intel-download/releases/latest/download/SocialIntel-Setup.exe and run it (your 0.1.x app can't see the new download page, so this first one is by hand; after that, updates show **Install now** for everyone). Share that same link and docs/GETTING_STARTED.md with people; they click **Request access** and you approve them in Settings > People.

## Shared logins and Lifetime (2026-12-14)

### ☐ A27. Deploy the update and install v0.1.8 — free
In a new PowerShell window: `cd C:\Users\Katie\Claude\social-intel-desktop`, `git pull`, `pnpm.cmd install`, `node scripts/deploy-backend.mjs` (adds migration 000025 and the updated manage-viewer function), `pnpm.cmd release:win`, then click **Install now** in the app. Then Settings > Shared logins > **Add a login** for each person, and send them `apps\desktop\release\0.1.8\SocialIntel-Setup-0.1.8.exe`. Their usage only shows once they run 0.1.8 or newer.

## App polish and feedback (2026-12-14)

### ☐ A25. Deploy the update and install v0.1.7 — free
In PowerShell: `cd C:\Users\Katie\Claude\social-intel-desktop`, `git pull`, `pnpm.cmd install`, `node scripts/deploy-backend.mjs` (adds migration 000024 and the send-feedback function), `pnpm.cmd release:win`, then click **Install now** in the app.

### ☐ A26. Free Resend account so feedback reaches Gmail — free (3,000 emails a month, no card)
Sign up at resend.com with the Gmail address feedback should go to, create an API key (Sending access), then in Supabase > Edge Functions > Secrets add `RESEND_API_KEY` (the key) and `FEEDBACK_TO` (that Gmail address). Never paste the key into chat or files. Until then feedback is saved in the database and the app says "Saved (email not set up yet)".

## New icon and desktop shortcut (2026-12-14)

### ☐ A24. Install v0.1.6 (new icon, lasting desktop shortcut) — free
In PowerShell: `cd C:\Users\Katie\Claude\social-intel-desktop`, `git pull`, `pnpm.cmd install`, `pnpm.cmd release:win`, then click **Install now** in the app (or double-click `apps\desktop\release\0.1.6\SocialIntel-Setup-0.1.6.exe`). The "Social Intel" desktop shortcut is put back on every install and update. If Windows still shows the old icon, sign out and back in once.

## US focus, tracked accounts, highlights (2026-12-14)

### ☐ A21. Deploy the update and install v0.1.4 — free
In PowerShell, in the project folder: `git pull`, then `node scripts/deploy-backend.mjs` (pushes migration 000022, deploys the new collect-tracked and collect-highlights functions and the updated YouTube/Twitch collectors), then `pnpm.cmd release:win` and click **Install now** in the app. Full click-by-click steps are in the "Add US focus, account tracking, highlights" thread.

### ☐ A23. Kick developer app (for tracking Kick channels) — free
Steps are in the "Add US focus, account tracking, highlights" thread: create the app at kick.com/settings/developer (needs 2FA on your Kick account), then add `KICK_CLIENT_ID` and `KICK_CLIENT_SECRET` in Supabase > Edge Functions > Secrets. Never paste them into chat or files.

### ☐ A22. Add the accounts you want to track — free
In the app: **Tracked Accounts** > pick YouTube or Twitch > type `@name` or paste the channel link > **Track**.

## Sharing

### ☐ A30. Create the Social Intel Discord server — free
Follow `scripts/discord-setup/README.md` (also in project files at `discord/DISCORD_SETUP.md`): create an empty server, make a temporary setup bot, run one PowerShell command. About 10 minutes.

### ☐ A20. Share the app with one person (view only) — free
1. Deploy the backend update and install v0.1.3 (steps in the "Share app with one viewer" thread).
2. In the app: Settings > Share with one person > type their email and a password (10+ characters) > Create login.
3. Send them `apps\desktop\release\0.1.3\SocialIntel-Setup-0.1.3.exe` (e.g. a OneDrive or Google Drive link). On their PC: run it, click More info > Run anyway (the installer is unsigned), then sign in with the email and password you gave them.
4. To stop sharing: Settings > Share with one person > Remove access.

## Needed now (Step 1)

### ☑ A1. Approve the environment check on your PC — free (done 2026-12-13)
**Why:** I need to see your Windows version, whether Node.js, pnpm and Git are installed, and how much disk space you have before setting up the project.
**How:** A Claude approval prompt appears on your PC (Claude desktop app). Click **Allow**. It runs read-only commands such as `node -v`, `git --version`, `winver` info and disk space. Nothing is installed or changed.

### ☑ A2. Install Node.js LTS and Git — free (done 2026-12-13 by Claude via winget: Node 26.15.0, npm 11.21.3, Git 2.56.1, pnpm 12.29.0 via npm -g)
**Option:** reply "install them" and I'll install both with Windows' built-in `winget` installer instead.
**Why:** Node.js runs the build tools; Git saves version history.
1. Node.js: go to https://nodejs.org → click the **LTS** download for Windows (x64 .msi) → run it → accept defaults (leave "Automatically install necessary tools" unticked).
2. Git: go to https://git-scm.com/download/win → download **64-bit Git for Windows Setup** → run it → accept defaults.
3. Open a new **PowerShell** window (Start → type "PowerShell") and run `node -v` and `git --version`. Each should print a version number.
4. Enable pnpm: in PowerShell run `corepack enable`.

### ☑ A3. Create a private GitHub repository and add it to this project — free (done 2026-12-13: sigmaultraalpham3n-stack/social-intel-desktop)
**Why:** Keeps all code and progress safe, lets me commit work, and later hosts installer updates.
1. Sign in at https://github.com (create a free account if needed).
2. Click **+** (top right) → **New repository** → name `social-intel-desktop` → choose **Private** → tick "Add a README" → **Create repository**.
3. Connect GitHub to Claude: https://claude.ai/connect-github and install the Claude GitHub app on that repository when asked.
4. In this project, open **Project settings → Resources** and add the repository.
(Alternative: tell me to create the private repo for you once GitHub is connected.)

### ☐ A4. Decide on a project folder on your PC — free
Suggested: `C:\Users\<you>\Documents\social-intel-desktop`. I'll ask for access to it when we start building.

## Needed now (Step 4)

### ☑ A5. Create a free Supabase account and project — free ($0, Free plan) (done 2026-12-13)
**Why:** Supabase is the cloud database and background-job host. It keeps collecting data when your PC is off and keeps API keys off your PC.
1. Go to https://supabase.com and click **Start your project**. Choose **Continue with GitHub** (easiest) and authorize.
2. If asked to create an organization: name it anything (e.g. `Jackson`), type **Personal**, plan **Free - $0/month**.
3. Click **New project**: name `social-intel`, set a **database password** (click Generate, then save it in a password manager; do NOT send it to Claude), region closest to you (e.g. East US / West US), keep the Free plan. Click **Create new project**.
4. Do not add a payment card or upgrade.
5. Tell Claude "Supabase done". Claude then links the project from your PC with `supabase login`, which opens a browser sign-in; no keys are pasted into chat.

### ☑ A14. Create your app login and lock sign-ups — free (done 2026-12-13)
1. Open https://supabase.com/dashboard and click your project.
2. Left sidebar: **Authentication** → **Users** → **Add user** → **Create new user**. Enter your email and a new strong password (save it in your password manager), tick **Auto Confirm User**, click **Create user**. This becomes the only owner account.
3. Left sidebar: **Authentication** → **Sign In / Providers** (may be called "Providers" or "Settings"). Turn **off** "Allow new users to sign up". Click **Save**.

### ☑ A6. YouTube API key — free (done 2026-12-13)
1. https://console.cloud.google.com → sign in with Google → accept terms.
2. Top bar project picker → **New project** → name `social-intel` → **Create**; make sure it's selected.
3. Search bar: **YouTube Data API v3** → **Enable**.
4. **APIs & Services → Credentials → + Create credentials → API key**. Copy it (don't paste it in chat).
5. **Edit API key** → API restrictions → **Restrict key** → tick **YouTube Data API v3** → **Save**.
6. Supabase dashboard → your project → **Edge Functions → Secrets** → add `YOUTUBE_API_KEY` = the key → **Save**.
If Google asks for a card or billing account: stop and tell Claude. (YouTube Analytics OAuth for your own channel comes later.)

## Needed soon (Step 5) — instructions provided when we get there
| # | Action | Cost |
|---|---|---|
| ☑ A7 | Twitch developer app (done 2026-12-13) | $0 |
| ☐ A8 | Meta developer app (Instagram, Facebook Pages, Threads); Instagram must be a Business or Creator account | $0 |
| ☐ A9 | Pinterest developer app; request Trends access | $0 |
| ◐ A10 | TikTok developer app (Login Kit + Display API, sandbox) — sandbox, redirect URI, 4 scopes, icon and terms/privacy page (docs/legal, published as a private Claude page) done 2026-12-13; target user + secrets pending — redirect URI https://ikcovmwyijzkafqzouqb.supabase.co/functions/v1/tiktok-oauth; secrets TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET | $0 |
| ☐ A11 | X developer account; buy credits and set a console spending limit (needs your approval of the amount) | Paid, proposed cap $7/month |
| ☐ A12 | Anthropic Console account + API key; set a monthly spend limit | Paid, proposed cap $4/month |
| ☐ A13 | Submit app reviews for Threads keyword search and Instagram Public Content Access (I'll draft everything) | $0 |

### ☑ A7. Twitch developer app — free (done 2026-12-13)
Why: the Twitch collector (live streams hourly, top-game clips every 3 h) needs an app Client ID and Secret. Read-only, no user login.
1. Sign in at https://dev.twitch.tv/console (a Twitch account with two-factor authentication turned on is required).
2. Applications → Register Your Application. Name: any unique name; OAuth Redirect URL: `http://localhost`; Category: Analytics Tool; Client Type: Confidential. Create.
3. Click Manage on the new app. Copy the Client ID. Click New Secret and copy the secret.
4. In Supabase → Edge Functions → Secrets, add `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET`. Never paste them into chat or files.
5. Run `git pull` and `node scripts/deploy-backend.mjs` in PowerShell from the project folder.

## Decisions needed
| # | Decision | My recommendation |
|---|---|---|
| ☑ D1 | Approve the $20 budget split (Supabase $0, X $7, AI $4, reserve $9) | Approved 2026-12-13 |
| ☑ D2 | Use third-party providers for TikTok/Reddit discovery? | Decided 2026-12-13: keep OFF |
| ☑ D3 | Accept unsigned installer (SmartScreen warning on install) | Accepted 2026-12-13 |
