/** Shown once after updating to each version ("What's new" pop-up). Newest first. Keep entries short and plain. */
export const WHATS_NEW: { version: string; items: { title: string; text: string }[] }[] = [
  {
    version: "0.3.8",
    items: [
      { title: "Picture frames", text: "Animated frames around your profile picture: 18 to earn from achievements, plus VIP and Beta exclusives. Pick one in Lifetime > Edit profile > Picture frame." },
      { title: "Display name and @", text: "The big name on your profile is your display name; your @ under it is yours alone. Change your @ in Settings > Account, or click it on Lifetime." },
      { title: "Find us everywhere", text: "The sign-in screen now links to our Discord and, as they open, our TikTok, YouTube and Instagram." },
      { title: "Calmer borders", text: "Banner borders now move more slowly." },
      { title: "Desktop and taskbar", text: "Add Trendscope to your desktop or pin it to your taskbar from the home screen or Settings > Desktop and taskbar." },
    ],
  },
  {
    version: "0.3.7",
    items: [
      { title: "Banner borders", text: "20 animated borders for your profile header. Every Monday you get 4 free ones, never last week's. Pick one in Lifetime > Edit profile > Border." },
      { title: "Follower achievements", text: "Link your YouTube or TikTok in Performance and earn achievements from your very first follower up to 100K, each with its own mix of banners, tags and borders." },
      { title: "Your photo as your banner (VIP)", text: "VIP members can use any photo as their banner: pick it, then drag and zoom it into place." },
    ],
  },
  {
    version: "0.3.6",
    items: [
      { title: "Your own @", text: "Everyone now has a unique @ under their name. Change it in Settings > Account, once a month. Display names no longer have to be unique." },
      { title: "Tags", text: "Earn tags like On Fire, Oracle and Legend from achievements and show up to 3 next to your name (Lifetime > Edit profile > Tags). VIP and Beta tags show by themselves." },
      { title: "Easier profile pictures", text: "Click your picture, pick a photo, then drag and zoom it into the circle." },
      { title: "Welcome screen", text: "Trendscope now opens with a welcome screen that tells you when an update is ready and links to our Discord." },
      { title: "Fold things away", text: "Achievements, Where your time goes, Inventory and the Analyze and System menu groups fold up when you click their titles." },
    ],
  },
  {
    version: "0.3.5",
    items: [
      { title: "Being fixed", text: "When something in Trendscope needs a fix, the owner can pause just that part. You'll see a \"being fixed\" note in its place, and it comes back by itself when it's ready: no update needed." },
    ],
  },
  {
    version: "0.3.4",
    items: [
      { title: "Much more content", text: "Trendscope now checks thousands of North American YouTube channels for new uploads every half hour, reads the US and Canada charts to the end, and scans the top 800 English Twitch streams. Still free, and old low-scoring items are cleaned up automatically." },
    ],
  },
  {
    version: "0.3.2",
    items: [
      { title: "Opens much faster", text: "Trendscope now opens straight to your last page with your last data, then refreshes it in the background. The app itself is a third of the size, and the busiest pages load faster from the server." },
    ],
  },
  {
    version: "0.3.1",
    items: [
      { title: "Discord", text: "Once the Trendscope Discord is open, a small Join Discord card shows at the bottom of the Overview, and reporting a Problem in Feedback points you there for a quicker answer." },
    ],
  },
  {
    version: "0.3.0",
    items: [
      { title: "Your profile", text: "Pick a display name and a profile picture in Lifetime > Edit profile. Your inventory shows the banners and themes you own." },
      { title: "Banners and themes", text: "Collect banners (5 new ones every 5 days, plus special ones for achievements) and pick from 34 colour themes in Settings > Appearance." },
      { title: "Faster levels", text: "Levels now come quickly in short sessions, a level chip in the header shows your progress, and achievements give you extra levels." },
      { title: "Video analytics", text: "Performance: click any of your videos to see interactions, engagement, watch time and the audience-retention curve." },
      { title: "Messages", text: "Messages from the Trendscope team now show at the top of the Overview." },
    ],
  },
  {
    version: "0.2.2",
    items: [
      { title: "Less foreign content", text: "Trendscope now scans mostly North America (US and Canada) and is much stricter about English, so far fewer foreign videos, streams and hashtags come in." },
      { title: "English only filter", text: "Trending Now, Emerging Trends, Trending Videos, Trending Topics and Highlights have an English only tick box. Click the small ✕ on anything to hide it; Show again brings it back." },
      { title: "Start Discover fresh", text: "Owner and co-owners: Settings has a button that wipes the Discover tabs and collects brand-new data in about 5 minutes." },
    ],
  },
  {
    version: "0.2.1",
    items: [
      { title: "New name: Trendscope", text: "Social Intel is now called Trendscope. Same app, same login, same data. Your desktop and Start menu shortcuts were renamed for you." },
      { title: "Website", text: "Trendscope has its own website with the download link and install steps. Share it with anyone who wants the app." },
    ],
  },
  {
    version: "0.2.0",
    items: [
      { title: "Your own space", text: "Your saved items, tracked accounts, Performance accounts and alerts are private to your login. Everyone starts with a clean slate." },
      { title: "Link your channels", text: "Performance: type your YouTube handle and click Link, or connect TikTok, to see your own numbers." },
      { title: "Guide", text: "A step-by-step guide at the top of the menu, from install to expert." },
      { title: "44 achievements", text: "Lifetime now has 44 achievements in six groups, with rare, epic and legendary badges." },
      { title: "Request access", text: "New people can ask for access from the sign-in screen; the owner approves them." },
      { title: "Co-owners and 100 people", text: "The owner can share the app with up to 100 people and make co-owners who help run it." },
      { title: "Automatic updates", text: "New versions download from the official download page and install with one click." },
    ],
  },
  {
    version: "0.1.8",
    items: [
      { title: "Lifetime", text: "A new page under Settings: your all-time profile with level, streaks, achievements, a year heatmap and your channels' lifetime stats." },
      { title: "More shared logins", text: "The owner can now create up to 10 view-only logins, and click any of them to see their time in the app, last use, favourite pages and saved items." },
      { title: "Usage in the cloud", text: "Your app time now also counts across PCs and is kept for good (it used to stay on this PC for 60 days)." },
    ],
  },
  {
    version: "0.1.7",
    items: [
      { title: "Sounds", text: "Soft clicks and chimes. Set the volume (or turn them off) in Settings." },
      { title: "Full screen", text: "Press F11 for true full screen. Esc or F11 again to leave. Also in Settings." },
      { title: "Speed slider", text: "Settings › Display: from Smooth (all animations) to Instant (none). Pages now also open from memory while fresh data loads." },
      { title: "App usage graph", text: "Settings shows how long the app was open and in use each day, plus its memory and CPU use right now." },
      { title: "Feedback tab", text: "Send ideas or bug reports straight to the owner's email." },
      { title: "Morning digest", text: "A Windows pop-up each morning with the top 5 breakouts. Pick the hour in Settings." },
      { title: "Live alerts", text: "A pop-up when one of your tracked accounts goes live." },
      { title: "Since you were last here", text: "A strip on Overview with what's new since you last looked." },
      { title: "Export CSV", text: "Save any trend list as a spreadsheet file for Excel or Google Sheets." },
      { title: "Weekly Recap", text: "A new page with charts of what grew most this week, plus a pop-up every Monday." },
      { title: "Tray mini-view", text: "Right-click the tray icon to see the top 3 trends without opening the app." },
      { title: "Shortcuts", text: "Press ? to see every keyboard shortcut. Compact mode fits more on screen." },
    ],
  },
];

const KEY = "ui.whatsNewSeen";

/** The notes to show for this version, or null if already seen (or none written). */
export function pendingWhatsNew(version: string | null): (typeof WHATS_NEW)[number] | null {
  if (!version) return null;
  if (localStorage.getItem(KEY) === version) return null;
  return WHATS_NEW.find((w) => w.version === version) ?? null;
}

export function markWhatsNewSeen(version: string): void {
  localStorage.setItem(KEY, version);
}
