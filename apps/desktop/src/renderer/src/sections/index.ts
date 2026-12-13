export interface SectionDef {
  id: string;
  label: string;
  group: "Discover" | "Analyze" | "Personal" | "System";
  icon: string; // single glyph until the icon set lands in Step 8
  shortcut?: string;
}

/** The 14 sections from the spec, in sidebar order. */
export const SECTIONS: SectionDef[] = [
  { id: "overview", label: "Overview", group: "Discover", icon: "◎", shortcut: "Ctrl+1" },
  { id: "trending-now", label: "Trending Now", group: "Discover", icon: "▲", shortcut: "Ctrl+2" },
  { id: "emerging", label: "Emerging Trends", group: "Discover", icon: "◢", shortcut: "Ctrl+3" },
  { id: "videos", label: "Trending Videos", group: "Discover", icon: "▶", shortcut: "Ctrl+4" },
  { id: "topics", label: "Trending Topics", group: "Discover", icon: "#", shortcut: "Ctrl+5" },
  { id: "creators", label: "Rising Creators", group: "Discover", icon: "★", shortcut: "Ctrl+6" },
  { id: "genres", label: "Genre Explorer", group: "Analyze", icon: "▦", shortcut: "Ctrl+7" },
  { id: "platforms", label: "Platform Analytics", group: "Analyze", icon: "▤", shortcut: "Ctrl+8" },
  { id: "ai", label: "AI Insights", group: "Analyze", icon: "✦", shortcut: "Ctrl+9" },
  { id: "performance", label: "Performance", group: "Personal", icon: "↗" },
  { id: "search", label: "Search and Discovery", group: "Personal", icon: "⌕", shortcut: "Ctrl+K" },
  { id: "saved", label: "Saved", group: "Personal", icon: "❏" },
  { id: "notifications", label: "Notifications", group: "System", icon: "◉" },
  { id: "settings", label: "Settings", group: "System", icon: "⚙", shortcut: "Ctrl+," },
];
