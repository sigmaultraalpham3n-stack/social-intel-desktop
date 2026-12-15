export interface SectionDef {
  id: string;
  label: string;
  group: "Start" | "Discover" | "Analyze" | "Personal" | "System";
  icon: string; // single glyph until the icon set lands in Step 8
  shortcut?: string;
  blurb: string;
  /** Shown only to the owner and co-owners (the database refuses everyone else anyway). */
  adminOnly?: boolean;
}

/** The 14 sections from the spec plus Guide, Highlights, Tracked Accounts, Weekly Recap, Feedback and Lifetime, in sidebar order. */
export const SECTIONS: SectionDef[] = [
  { id: "guide", label: "Guide", group: "Start", icon: "?", blurb: "How to use Trendscope, step by step: start here" },
  { id: "overview", label: "Overview", group: "Discover", icon: "◎", shortcut: "Ctrl+1", blurb: "Everything happening across your platforms at a glance" },
  { id: "trending-now", label: "Trending Now", group: "Discover", icon: "▲", shortcut: "Ctrl+2", blurb: "The highest-scoring items right now" },
  { id: "emerging", label: "Emerging Trends", group: "Discover", icon: "◢", shortcut: "Ctrl+3", blurb: "Items growing fast before they peak" },
  { id: "videos", label: "Trending Videos", group: "Discover", icon: "▶", shortcut: "Ctrl+4", blurb: "Top videos, Shorts and clips" },
  { id: "topics", label: "Trending Topics", group: "Discover", icon: "#", shortcut: "Ctrl+5", blurb: "Hashtags several creators are using" },
  { id: "creators", label: "Rising Creators", group: "Discover", icon: "★", shortcut: "Ctrl+6", blurb: "Creators with the strongest items right now" },
  { id: "highlights", label: "Highlights", group: "Discover", icon: "✷", blurb: "The most popular moments inside trending streams and videos, as timestamps" },
  { id: "genres", label: "Genre Explorer", group: "Analyze", icon: "▦", shortcut: "Ctrl+7", blurb: "Which genres are hot on which platform" },
  { id: "platforms", label: "Platform Analytics", group: "Analyze", icon: "▤", shortcut: "Ctrl+8", blurb: "How each platform compares" },
  { id: "recap", label: "Weekly Recap", group: "Analyze", icon: "▥", blurb: "What grew most over the last 7 days, with charts" },
  { id: "ai", label: "AI Insights", group: "Analyze", icon: "✦", shortcut: "Ctrl+9", blurb: "AI summaries of what is changing" },
  { id: "tracked", label: "Tracked Accounts", group: "Personal", icon: "◈", blurb: "Channels you chose to follow closely, with their latest videos, streams and highlights" },
  { id: "performance", label: "Performance", group: "Personal", icon: "↗", blurb: "How your own accounts are doing" },
  { id: "search", label: "Search and Discovery", group: "Personal", icon: "⌕", shortcut: "Ctrl+K", blurb: "Find anything in your collected data" },
  { id: "saved", label: "Saved", group: "Personal", icon: "❏", blurb: "Items, topics and creators you starred" },
  { id: "notifications", label: "Notifications", group: "System", icon: "◉", blurb: "Breakouts, fast growers and jumps in things you saved" },
  { id: "feedback", label: "Feedback", group: "System", icon: "✉", blurb: "Send an idea or a problem straight to the app's owner" },
  { id: "settings", label: "Settings", group: "System", icon: "⚙", shortcut: "Ctrl+,", blurb: "Appearance, sound, speed, usage, background, people and account" },
  { id: "records", label: "Records", group: "System", icon: "▤", adminOnly: true, blurb: "Owner and co-owners only: every account, its usernames, VIP, beta, strikes and history" },
  { id: "updates", label: "Updates", group: "System", icon: "↑", adminOnly: true, blurb: "Owner and co-owners only: when each new version reaches beta testers, picked people and everyone" },
  { id: "downtime", label: "Downtime", group: "System", icon: "⚒", adminOnly: true, blurb: "Owner and co-owners only: pause any page or feature (account linking included) while it's being fixed" },
  { id: "lifetime", label: "Lifetime", group: "System", icon: "♛", blurb: "Your all-time profile: time in the app, streaks, achievements and your channels' lifetime stats" },
];
