# Social Intel Discord server: setup

This folder sets up the whole Social Intel Discord server in one go: name, icon,
roles, channels, permissions and every info post (rules, instructions, help,
giveaways, download and more). It costs nothing and needs no installs beyond the
Node.js that's already on the PC.

You do three short things by hand (Discord doesn't let a program do them for
you), then one PowerShell command does the rest. About 10 minutes.

## Part 1. Create the empty server (phone or PC, 1 minute)

1. Open Discord.
2. On the far left, click (or tap) the round **+** button ("Add a Server").
3. Click **Create My Own**, then **For me and my friends**.
4. Type `Social Intel` as the name. Skip the picture; the setup adds the icon.
5. Click **Create**.

## Part 2. Make a temporary setup bot (PC, in Chrome or Edge, 4 minutes)

1. Go to **https://discord.com/developers/applications** and sign in with your Discord account if asked.
2. Click the blue **New Application** button at the top right.
3. Name it `Social Intel Setup`, tick the box to agree, click **Create**.
4. In the menu on the left, click **OAuth2**.
5. Scroll down to **OAuth2 URL Generator**. In the **Scopes** grid, tick **bot**.
6. A **Bot Permissions** grid appears below. Tick **Administrator** (top of the first column).
7. Under **Integration Type**, leave it on **Guild Install**.
8. At the very bottom, next to **Generated URL**, click **Copy**.
9. Open a new browser tab, paste that link into the address bar, press **Enter**.
10. Under **Add to server**, pick **Social Intel**, click **Continue**, then **Authorize**. Do the "I am human" check if asked.
11. Go back to the Developer Portal tab. In the menu on the left, click **Bot**.
12. Click **Reset Token**, then **Yes, do it!** (enter your Discord password or 2FA code if asked).
13. Click **Copy** under the new token. Don't paste it anywhere except PowerShell in Part 3. It's like a password.

## Part 3. Run the setup (PC, PowerShell, 2 minutes)

Open PowerShell fresh (Windows key, type `PowerShell`, press Enter) and run these
one at a time:

```powershell
cd C:\Users\Katie\Claude\social-intel-desktop
git fetch origin claude/project-thread-uhezlk
git worktree add ..\discord-setup FETCH_HEAD
cd ..\discord-setup
node scripts\discord-setup\setup.mjs
```

When it says **Paste the bot token**, right-click in the PowerShell window to
paste (nothing shows on screen, that's on purpose), then press **Enter**.

You'll see a list of ticks as it works. At the end it prints your **invite
link**, which never expires. That's the link to share.

The setup bot then leaves the server by itself, so no program keeps admin powers in it.

Tidy up afterwards (optional):

```powershell
cd C:\Users\Katie\Claude\social-intel-desktop
git worktree remove ..\discord-setup
```

## Part 4. Finishing touches in Discord (optional)

- **Make someone Co-owner:** Server name at top left → **Server Settings** → **Members** → find them → click the **+** under their name → **Co-owner**. (This is the Discord role. App co-owners are set inside the app.)
- **Make a Mod or Helper:** same steps, pick **Mod** or **Helper**.
- If the setup said it couldn't turn on Community features: **Server Settings** → **Enable Community** → **Get Started**, and pick `#rules` and `#mod-log` when asked.

## Changing the posts later

All text is in `content.mjs`, and the layout in `layout.mjs`. After editing,
invite the same bot again (Part 2, steps 4 to 10), then run Part 3 again. It
edits its old posts in place instead of posting duplicates, and never deletes
channels you made yourself.

`node scripts/discord-setup/setup.mjs --dry-run` shows what it would create,
without a token and without changing anything.

## What it sets up

- Name **Social Intel** and the app icon.
- Roles: **Owner** (gold), **Co-owner**, **Mod**, **Helper**, **Beta Tester**, **Giveaway Winner**. Only Owner and Co-owner are admins. You get the Owner role automatically.
- **📌 START HERE** (read-only for members): welcome, rules, announcements, download, instructions.
- **💬 COMMUNITY**: general, help, feedback-and-ideas, show-your-stats, giveaways (members can only react 🎉), Lounge voice.
- **🧪 BETA**: only Beta Testers and staff can see it.
- **🛡️ STAFF**: staff-chat (Mods and Helpers) with a pinned staff guide and giveaway template; mod-log (Mods only).
- Safety: members need a verified email, media is scanned, nobody can ping @everyone, and notifications default to mentions only.
