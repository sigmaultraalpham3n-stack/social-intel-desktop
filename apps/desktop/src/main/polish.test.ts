import { describe, expect, it, vi } from "vitest";
vi.mock("electron", () => ({ app: { getPath: () => "/tmp" }, BrowserWindow: class {}, Menu: {}, Notification: {}, Tray: class {}, nativeImage: {}, safeStorage: {}, shell: {} }));
vi.mock("../../build/icon.png?asset", () => ({ default: "icon.png" }));
vi.mock("../../build/tray.ico?asset", () => ({ default: "tray.ico" }));
vi.mock("./backend", () => ({}));
const { bump, localDate, seedLifetime, tick } = await import("./usage");
const { digestBody, digestDue, newlyLive, trayTop, weeklyDue } = await import("./background");

describe("usage counter", () => {
  it("adds to today's row and keeps rows sorted", () => {
    let days = bump([], "2026-12-14", { launches: 1 });
    days = bump(days, "2026-12-14", { openMinutes: 1, activeMinutes: 1 });
    days = bump(days, "2026-12-13", { openMinutes: 5 });
    expect(days).toEqual([
      { date: "2026-12-13", openMinutes: 5, activeMinutes: 0, launches: 0 },
      { date: "2026-12-14", openMinutes: 1, activeMinutes: 1, launches: 1 },
    ]);
  });
  it("keeps only the newest 60 days", () => {
    let days: ReturnType<typeof bump> = [];
    for (let i = 1; i <= 70; i++) days = bump(days, `2026-01-${String(i).padStart(3, "0")}`, { openMinutes: 1 });
    expect(days).toHaveLength(60);
    expect(days[0]!.date).toBe("2026-01-011");
  });
  it("starts lifetime totals from the kept days once, then keeps the saved totals", () => {
    const days = [
      { date: "2026-12-01", openMinutes: 10, activeMinutes: 4, launches: 1 },
      { date: "2026-12-02", openMinutes: 20, activeMinutes: 6, launches: 2 },
    ];
    expect(seedLifetime(undefined, days, "2026-12-14")).toEqual({ since: "2026-12-01", openMinutes: 30, activeMinutes: 10, launches: 3 });
    expect(seedLifetime({ since: "2026-01-01", openMinutes: 900, activeMinutes: 500, launches: 40 }, days, "2026-12-14"))
      .toEqual({ since: "2026-01-01", openMinutes: 900, activeMinutes: 500, launches: 40 });
    expect(seedLifetime({ since: "x", openMinutes: "bad" }, [], "2026-12-14")).toEqual({ since: "2026-12-14", openMinutes: 0, activeMinutes: 0, launches: 0 });
  });
  it("turns focused 5-second samples into active minutes and counts an open minute every 12 samples", () => {
    let st = { activeSeconds: 0, samples: 0 };
    let active = 0, open = 0;
    for (let i = 0; i < 24; i++) {
      const t = tick(st, i % 2 === 0, 5, 12); // focused half the time
      st = { activeSeconds: t.activeSeconds, samples: t.samples };
      active += t.add.activeMinutes; open += t.add.openMinutes;
    }
    expect({ active, open, pending: st.activeSeconds }).toEqual({ active: 1, open: 2, pending: 0 });
    expect(tick({ activeSeconds: 55, samples: 3 }, true, 5, 12)).toEqual({ activeSeconds: 0, samples: 4, add: { openMinutes: 0, activeMinutes: 1 } });
  });
  it("formats local dates", () => {
    expect(localDate(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
  });
});

describe("morning digest", () => {
  it("is due from the chosen hour for 6 hours, once a day", () => {
    const at = (h: number) => new Date(2026, 11, 14, h, 5);
    expect(digestDue(at(8), 9, null)).toBe(false);
    expect(digestDue(at(9), 9, null)).toBe(true);
    expect(digestDue(at(14), 9, null)).toBe(true);
    expect(digestDue(at(15), 9, null)).toBe(false);
    expect(digestDue(at(10), 9, "2026-12-14")).toBe(false);
    expect(digestDue(at(10), 9, "2026-12-13")).toBe(true);
  });
  it("lists up to 5 items with platform names and shortens long titles", () => {
    const rows = Array.from({ length: 7 }, (_, i) => ({ title: i === 0 ? "x".repeat(80) : `Item ${i}`, platform_id: i % 2 ? "twitch" : "youtube" }));
    const lines = digestBody(rows).split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[0]!.length).toBeLessThan(60);
    expect(lines[1]).toBe("2. Item 1 (Twitch)");
  });
});

describe("live alerts", () => {
  it("never alerts on the first check, then only for accounts that just went live", () => {
    expect(newlyLive(null, ["a", "b"])).toEqual([]);
    expect(newlyLive(new Set(["a"]), ["a", "b"])).toEqual(["b"]);
    expect(newlyLive(new Set(["a", "b"]), ["a"])).toEqual([]);
  });
});

describe("weekly recap pop-up", () => {
  it("is due on Mondays only, once", () => {
    expect(weeklyDue(new Date(2026, 11, 14, 10), 9, null)).toBe(true); // Monday
    expect(weeklyDue(new Date(2026, 11, 15, 10), 9, null)).toBe(false); // Tuesday
    expect(weeklyDue(new Date(2026, 11, 14, 10), 9, "2026-12-14")).toBe(false);
  });
});

describe("tray mini-view", () => {
  it("lists the top 3 with platform and score, escaping & for Windows menus", () => {
    const t = trayTop([
      { title: "Rock & Roll live", platform_id: "twitch", score: 97.4, url: "https://twitch.tv/x" },
      { title: "B", platform_id: "youtube", score: null, url: null },
      { title: "C", platform_id: "youtube", score: 80 },
      { title: "D", platform_id: "youtube", score: 70 },
    ]);
    expect(t.items).toHaveLength(3);
    expect(t.items[0]!.label).toBe("1. Rock && Roll live  ·  Twitch 97");
    expect(t.items[1]!.label).toBe("2. B  ·  YouTube");
    expect(t.tooltip.length).toBeLessThanOrEqual(127);
    expect(trayTop([]).tooltip).toBe("Trendscope");
  });
});
