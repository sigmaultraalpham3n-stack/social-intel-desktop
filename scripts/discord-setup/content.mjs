// Every post the setup script puts in the server. Edit the text here, then run
// the script again: it edits its old posts in place instead of posting twice.
//
// In any text, {#key} becomes a clickable channel link and {@key} a role
// mention (keys come from layout.mjs). Embed limits: title 256, description
// 4096, field value 1024, 6000 characters per message (tested).

export const LINKS = {
  // Where the installer lives. Must be free and public. Set once the public
  // download page exists; until then the #download post says "coming soon".
  download: "https://github.com/sigmaultraalpham3n-stack/social-intel-download/releases/latest/download/Trendscope-Setup.exe",
  releases: "https://github.com/sigmaultraalpham3n-stack/social-intel-download/releases/latest",
  // The Trendscope website (download, install steps, what the app does, trailer).
  website: "https://sigmaultraalpham3n-stack.github.io/trendscope/",
  // Optional: the current version number shown in #download, like "0.2.0".
  version: "",
};

const C = { brand: 0x22d3ee, violet: 0x8b5cf6, gold: 0xf5c542, green: 0x34d399, red: 0xf87171, pink: 0xf472b6 };

const downloadBody = () =>
  LINKS.download
    ? `## [⬇️ Download Trendscope${LINKS.version ? ` ${LINKS.version}` : ""} for Windows](${LINKS.download})\n` +
      `Click the link above and your browser downloads **Trendscope-Setup.exe** straight away. ` +
      `(Prefer to see the release notes first? [Open the release page](${LINKS.releases}). ` +
      `Step-by-step pictures and the trailer are on the [Trendscope website](${LINKS.website}).)`
    : "## ⏳ Download link coming soon\nThe first public version is being prepared. Turn on notifications for {#announcements} and you'll know the moment it's out.";

/** @type {Record<string, {pin?: boolean, embeds: object[]}[]>} channel key -> messages, in order */
export const POSTS = {
  welcome: [{
    pin: true,
    embeds: [{
      color: C.brand,
      title: "👋 Welcome to Trendscope",
      description:
        "**Trendscope** is a free Windows app that shows you what's trending right now across YouTube, Twitch and more, " +
        "spots trends while they're still small, and tracks how your own channels are doing, all in one dashboard.\n\n" +
        "### Start here, in this order\n" +
        "**1.** Read {#rules}. It takes one minute.\n" +
        "**2.** Download the app from {#download}. That's the only official link.\n" +
        "**3.** Follow {#instructions} step by step. You'll be set up in about 5 minutes.\n" +
        "**4.** Stuck? Ask in {#help}. Ideas go in {#feedback}.\n\n" +
        "### Stay in the loop\n" +
        "New versions and giveaways are posted in {#announcements} and {#giveaways}.",
    }, {
      color: C.violet,
      title: "Who's who",
      description:
        "{@owner} makes Trendscope and is the only person who can give or take away app access.\n" +
        "{@coowner} runs the server with the Owner.\n" +
        "{@mod} keeps the server safe.\n" +
        "{@helper} answers questions in {#help}.\n" +
        "{@tester} tries new versions early.\n" +
        "{@winner} won a giveaway.\n\n" +
        "🔒 **The team will never ask for your password, sign-in codes or payment.** If someone DMs you asking, it's a scam. Report it to a {@mod}.",
    }],
  }],

  rules: [{
    pin: true,
    embeds: [{
      color: C.gold,
      title: "📜 Server rules",
      description:
        "**1. Be respectful.** No harassment, hate speech, slurs, threats or personal attacks.\n\n" +
        "**2. Keep it safe for work.** No NSFW, gore or shock content, including in names and profile pictures.\n\n" +
        "**3. No spam or advertising.** No ads, invite links or DM advertising. Share your own content only in {#showcase}.\n\n" +
        "**4. Protect personal info.** Never post your own or anyone else's address, phone number, email, passwords or sign-in codes. Crop screenshots before posting.\n\n" +
        "**5. Only download from {#download}.** Any other file or link (in a DM, \"cracked\", \"modded\", \"pro\") is fake. Report it.\n\n" +
        "**6. Your app access is yours alone.** Don't share your login. Shared logins are switched off.\n\n" +
        "**7. Use the right channel.** Questions in {#help}, ideas in {#feedback}, chat in {#general}.\n\n" +
        "**8. Don't misuse the app.** No using it to spam, scrape or break any platform's rules.\n\n" +
        "**9. Follow Discord's rules.** Their [Terms](https://discord.com/terms) and [Community Guidelines](https://discord.com/guidelines) apply here, including the minimum age.\n\n" +
        "**10. Listen to the team.** If you disagree with a decision, DM the {@owner} or {@coowner} calmly. Arguing in public channels doesn't help.",
    }, {
      color: C.red,
      title: "What happens if rules are broken",
      description:
        "**1st time:** a warning.\n**2nd time:** a timeout (1 hour to 1 week).\n**3rd time:** kicked.\n**After that:** banned.\n\n" +
        "Scams, threats, hate speech and sharing other people's personal info skip straight to a ban.\n\n" +
        "By staying in this server you agree to these rules.",
    }],
  }],

  announcements: [{
    embeds: [{
      color: C.brand,
      title: "📣 The official Trendscope server is open!",
      description:
        "This is the home of **Trendscope**, the Windows app that tracks what's trending and how your own channels are doing.\n\n" +
        "👉 Get the app in {#download}\n👉 Set it up with {#instructions}\n👉 Questions go in {#help}\n\n" +
        "Tip: right-click this channel and choose **Follow** or turn on notifications so you never miss an update or a giveaway.",
    }],
  }],

  download: [{
    pin: true,
    embeds: [{
      color: C.brand,
      title: "⬇️ Download Trendscope",
      description: () =>
        downloadBody() +
        "\n\n### What you need\n" +
        "• A **Windows 10 or 11** PC (64-bit). There's no Mac or phone version.\n" +
        "• An internet connection.\n" +
        "• An approved account. You ask for one inside the app: see step 3 in {#instructions}.\n\n" +
        "### Then\nFollow {#instructions} from step 1. It walks you through every click.",
    }, {
      color: C.gold,
      title: "🛡️ Staying safe",
      description:
        "• **This channel is the only official download.** Anything else, including files sent in DMs, is fake.\n" +
        "• When you open the installer, Windows may say **\"Windows protected your PC\"**. That's because the app isn't signed with a paid certificate, not because something is wrong. Click **More info**, then **Run anyway**.\n" +
        "• Trendscope is free. Nobody should ever ask you to pay for it.\n" +
        "• Every new account starts empty. Nobody else's saved items, tracked accounts or personal info come with it.",
    }, {
      color: C.violet,
      title: "🔄 Updating",
      description:
        "Nothing to do: once installed, **Trendscope updates itself**. New versions are announced in {#announcements}. " +
        "If you ever need to reinstall, download it here again. You stay signed in and your saved items and settings stay.",
    }],
  }],

  instructions: [{
    pin: true,
    embeds: [{
      color: C.brand,
      title: "📘 How to set up Trendscope",
      description:
        "Follow these steps in order. Each one says exactly what to click. If anything looks different from what's written here, ask in {#help} with a screenshot.\n\n" +
        "The same guide is inside the app too: click **Guide** at the top of the menu on the left.",
    }, {
      color: C.brand,
      title: "Step 1. Download",
      description:
        "1. Go to {#download} and click the blue **Download Trendscope for Windows** link.\n" +
        "2. Your browser saves **Trendscope-Setup.exe** to your **Downloads** folder. In Chrome or Edge it also pops up at the top right of the window.\n" +
        "3. If your browser says the file \"isn't commonly downloaded\", click **⋯** (or the arrow) next to it, then **Keep**.",
    }, {
      color: C.brand,
      title: "Step 2. Install",
      description:
        "1. Open the downloaded **Trendscope-Setup** file (click it in your browser's downloads, or double-click it in your **Downloads** folder).\n" +
        "2. If a blue box says **\"Windows protected your PC\"**, click **More info**, then **Run anyway**. This is normal for small apps.\n" +
        "3. If Windows asks **\"Do you want to allow this app to make changes?\"**, click **Yes**.\n" +
        "4. The installer finishes by itself in a few seconds and opens Trendscope.\n" +
        "5. You'll now have a **Trendscope** shortcut on your desktop. You can also press the **Windows key**, type `Trendscope`, and press **Enter**.",
    }, {
      color: C.brand,
      title: "Step 3. Get access and sign in",
      description:
        "Every account is approved by the {@owner}, and only the Owner can give or take away access.\n\n" +
        "1. Open Trendscope. On the sign-in screen, click **Request access**.\n" +
        "2. Type your **name**, your **email**, and a **password you choose** (at least 10 characters). Write the password down somewhere safe.\n" +
        "3. Click **Send request**. The app shows **\"Waiting for approval\"**. That's normal: the {@owner} approves requests by hand.\n" +
        "4. Once approved, open the app and sign in with that **same email and password**. The app remembers you, so you normally do this only once.\n\n" +
        "Waiting a while? Say so in {#help}, but **never post your email or password there**.\n\n" +
        "Your account starts completely empty: your own saved items, your own tracked accounts, your own settings. Nobody else can see them.",
    }, {
      color: C.green,
      title: "Step 4. Link your own accounts (Performance tab)",
      description:
        "The **Performance** tab shows how *your* channels are doing.\n\n" +
        "**YouTube**\n" +
        "1. In the menu on the left, under **Personal**, click **Performance**.\n" +
        "2. In **Link your YouTube**, type your channel handle, like `@yourname`, and click **Link**.\n" +
        "3. Your public stats show up within a few minutes and refresh every 6 hours. No YouTube password needed.\n\n" +
        "**TikTok**\n" +
        "1. On the **Performance** tab, click **Connect TikTok**.\n" +
        "2. Your web browser opens TikTok. Sign in there (never in Discord) and approve access.\n" +
        "3. Close that browser page, go back to Trendscope and click **Refresh**.\n" +
        "⚠️ TikTok linking switches on once TikTok approves the app. Until then the button may not work; we'll announce it in {#announcements}.\n\n" +
        "Trendscope can only *read* your stats. It can never post, delete or message anything.",
    }, {
      color: C.violet,
      title: "Step 5. Find your way around",
      description:
        "**Guide**: these same instructions, inside the app.\n" +
        "**Overview**: everything at a glance, plus what changed since your last visit.\n" +
        "**Trending Now**: what's biggest right now. Click any row to open it.\n" +
        "**Emerging Trends**: things growing fast while they're still small. This is where the early wins are.\n" +
        "**Trending Videos**: top videos by platform and category.\n" +
        "**Tracked Accounts**: follow any creator and watch their growth.\n" +
        "**Highlights**: the most interesting moves, picked for you.\n" +
        "**Performance**: your own channels (step 4).\n" +
        "**Settings**: dark or light look, sounds, speed, and sign out.\n" +
        "**Feedback**: send an idea or a bug report straight to the team.",
    }, {
      color: C.violet,
      title: "Good to know",
      description:
        "• **\"Not available\"** means the platform doesn't share that number. The app never guesses or makes numbers up.\n" +
        "• **Trend score (0 to 100)** is how fast something is growing compared with similar posts. **Early** and **Emerging** are the ones to watch.\n" +
        "• Shared trend data is the same for everyone. Everything personal (saved items, tracked accounts, alerts, Performance) is yours alone.\n" +
        "• Data is collected online every hour or so, even when your PC is off. Opening the app just shows the latest.\n" +
        "• Some platforms (like Instagram and X) aren't collected yet. Their tabs say so instead of showing fake numbers.\n" +
        "• **To uninstall:** Windows **Settings** → **Apps** → **Installed apps** → **Trendscope** → **⋯** → **Uninstall**.",
    }],
  }],

  help: [{
    pin: true,
    embeds: [{
      color: C.green,
      title: "🆘 Getting help",
      description:
        "**Before you ask:** check {#instructions} and the quick fixes below. Most problems are answered there.\n\n" +
        "**When you ask, include:**\n" +
        "• What you clicked, and what happened instead of what you expected.\n" +
        "• A screenshot (press **Windows + Shift + S**, drag over the window, then paste here with **Ctrl + V**). Crop out emails and names.\n" +
        "• Your app version: **Settings**, at the bottom.\n\n" +
        "🔒 **Never post your password, sign-in codes or email here.** The team will never ask for them.\n" +
        "A {@helper} or {@mod} will reply as soon as they can.",
    }, {
      color: C.green,
      title: "Quick fixes",
      fields: [
        { name: "\"Windows protected your PC\"", value: "Click **More info**, then **Run anyway**. It shows because the app isn't signed with a paid certificate." },
        { name: "I can't sign in", value: "If it says **Waiting for approval**, the Owner hasn't approved your request yet. Otherwise check you're using the exact email and password from your request (passwords are case-sensitive). Still stuck? Ask here and the Owner will DM you." },
        { name: "It says \"Not available\"", value: "That platform doesn't share that number, so the app won't make one up. This is expected." },
        { name: "The numbers look old", value: "Data refreshes every 1 to 3 hours depending on the platform. Click **Refresh**, or check back a bit later." },
        { name: "TikTok won't connect", value: "TikTok linking only works once TikTok approves the app (watch {#announcements}). After that: approve in the browser, close the page, then click **Refresh** in the app." },
        { name: "My YouTube stats don't show", value: "Check the handle starts with **@** and is spelled exactly like on YouTube. Stats show within a few minutes, then refresh every 6 hours." },
        { name: "The app won't open or looks broken", value: "Close it fully (right-click the tray icon near the clock → **Quit**), then open it again. If that fails, restart your PC, then reinstall from {#download}. Reinstalling keeps your data." },
      ],
    }],
  }],

  feedback: [{
    pin: true,
    embeds: [{
      color: C.violet,
      title: "💡 Ideas and bug reports",
      description:
        "**One idea or bug per message**, so others can react to it.\n\n" +
        "**For ideas:** say what you'd like and why it would help you.\n" +
        "**For bugs:** say what you did, what happened, and add a screenshot.\n\n" +
        "React 👍 on ideas you want too. The most popular ones get looked at first.\n\n" +
        "You can also use the **Feedback** tab inside the app. It goes straight to the team.",
    }],
  }],

  showcase: [{
    pin: true,
    embeds: [{
      color: C.pink,
      title: "📈 Show your stats",
      description:
        "Caught a trend early? Hit a milestone? Show it off here.\n\n" +
        "Self-promotion is fine **in this channel only**: one post per day, and only your own content.\n" +
        "**Crop out emails, names and anything personal before posting.**",
    }],
  }],

  giveaways: [{
    pin: true,
    embeds: [{
      color: C.pink,
      title: "🎁 How giveaways work",
      description:
        "Giveaways are posted here and in {#announcements}. Turn on notifications for this channel so you don't miss one.\n\n" +
        "### How to enter\nReact with 🎉 on the giveaway post. That's it.\n\n" +
        "### The rules\n" +
        "• One entry per person. Alt accounts are disqualified.\n" +
        "• You must still be in the server when the winner is picked.\n" +
        "• Winners are picked at random and announced in this channel.\n" +
        "• Only the {@owner} or {@coowner} will DM winners. Anyone else claiming you won is a scammer.\n" +
        "• We will **never** ask for a password, payment or a \"shipping fee\".\n" +
        "• Winners have 48 hours to reply, or a new winner is picked.\n" +
        "• Entering is always free.\n\n" +
        "No giveaway is running right now. Stay tuned!",
    }],
  }],

  beta: [{
    pin: true,
    embeds: [{
      color: C.violet,
      title: "🧪 Beta testing",
      description:
        "Thanks for testing! New builds are posted here before everyone else gets them.\n\n" +
        "• Install the beta the same way as a normal version.\n" +
        "• Post anything odd here with a screenshot and the version number.\n" +
        "• **Don't share beta files or links outside this channel.**",
    }],
  }],

  staff: [{
    pin: true,
    embeds: [{
      color: C.gold,
      title: "🛡️ Staff guide",
      description:
        "### Who does what\n" +
        "{@owner}: everything, and the **only** person who gives or takes away **app access**.\n" +
        "{@coowner}: same powers in the server as the Owner.\n" +
        "{@mod}: warnings, timeouts, kicks, bans, cleaning up messages, running giveaways.\n" +
        "{@helper}: answers {#help} and can time out spammers.\n\n" +
        "### Never\n" +
        "• Never promise app access. People request it inside the app (**Request access**) and only the Owner approves it.\n" +
        "• Never ask anyone for passwords, sign-in codes or payment.\n" +
        "• Never share anyone's email or personal info, even with other staff in public channels.\n\n" +
        "### Steps for rule breaks\n" +
        "1st: warning. 2nd: timeout (right-click name → **Timeout**). 3rd: kick. Then ban.\n" +
        "Scams, threats, hate speech and doxxing: ban straight away.\n" +
        "Write every action in {#modlog}: who, what rule, what you did.",
    }, {
      color: C.pink,
      title: "🎁 Giveaway template (copy, fill in, post in the giveaways channel)",
      description:
        "```\n🎉 GIVEAWAY 🎉\n\nPrize: [WHAT THEY WIN]\nWinners: [NUMBER]\nEnds: [DAY, DATE, TIME + TIME ZONE]\n\nHow to enter: react 🎉 below.\nRules: read the pinned post in this channel.\n\nGood luck!\n```\n" +
        "**Picking a winner (free, fair):** when it ends, click the 🎉 reaction count to see everyone who entered, " +
        "number them in order, then use a random number site such as random.org to pick a number. " +
        "Post the winner here, then the Owner or Co-owner DMs them.\n\n" +
        "Want it automatic? The free **GiveawayBot** does all of this. Only add bots the Owner approves.",
    }],
  }],
};
