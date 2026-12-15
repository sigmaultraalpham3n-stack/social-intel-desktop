import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PROFANITY_ANYWHERE, PROFANITY_EXACT, RESERVED_NAMES, usernameProblem } from "./profile";
import { BANNERS, DROP_BANNERS, THEMES, cosmeticRows } from "./cosmetics";

const migrations = join(__dirname, "../../../supabase/migrations");
const sql = readFileSync(join(migrations, readdirSync(migrations).find((f) => f.endsWith("_profiles_inventory.sql"))!), "utf8");
// Later migrations add more kinds (tags 000160); the catalog check looks at every migration.
const allSql = readdirSync(migrations).filter((f) => f.endsWith(".sql")).map((f) => readFileSync(join(migrations, f), "utf8")).join("\n");
const sqlArray = (name: string) => [...new RegExp(`${name} text\\[\\] := array\\[([^\\]]*)\\]`).exec(sql)![1]!.matchAll(/'([^']*)'/g)].map((m) => m[1]);

describe("usernames", () => {
  it("allows 3-12 letters, numbers and . - _", () => {
    expect(usernameProblem("jackson")).toBeNull();
    expect(usernameProblem("Trend.Fox_9")).toBeNull();
    expect(usernameProblem("ab")).toMatch(/at least 3/);
    expect(usernameProblem("abcdefghijklm")).toMatch(/at most 12/);
    expect(usernameProblem("hey you")).toMatch(/Only letters/);
    expect(usernameProblem("emoji😀")).toMatch(/Only letters/);
    expect(usernameProblem("...")).toMatch(/one letter/);
  });
  it("blocks blatant profanity, also with numbers or separators, but not harmless words", () => {
    for (const bad of ["fuckboy", "Sh1t", "f.u.c.k", "b1tch_x", "ass", "a.s.s", "c0ck"]) expect(usernameProblem(bad), bad).toMatch(/isn't allowed/);
    for (const ok of ["classic", "grapes", "peacock", "therapist", "assassin", "cucumber", "analyst", "raccoon", "spicy", "hello"]) {
      expect(usernameProblem(ok), ok).toBeNull();
    }
    expect(usernameProblem("Admin")).toMatch(/reserved/);
    expect(usernameProblem("trend-scope")).toMatch(/reserved/);
  });
  it("uses the same lists as the database", () => {
    expect(sqlArray("v_any")).toEqual(PROFANITY_ANYWHERE);
    expect(sqlArray("v_exact")).toEqual(PROFANITY_EXACT);
    expect(sqlArray("v_reserved")).toEqual(RESERVED_NAMES);
  });
});

describe("cosmetics catalog", () => {
  it("has 50 drop banners, special banners and at least 30 themes, all with unique ids", () => {
    expect(DROP_BANNERS).toHaveLength(50);
    expect(BANNERS.length).toBeGreaterThan(50);
    expect(THEMES.length).toBeGreaterThanOrEqual(30);
    const ids = cosmeticRows().map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(DROP_BANNERS.map((b) => b.name)).size).toBe(50);
  });
  it("is seeded into the database with the same ids, kinds and sources", () => {
    for (const r of cosmeticRows()) expect(allSql, r.id).toContain(`('${r.id}', '${r.kind}', '${r.name.replace(/'/g, "''")}', '${r.rarity}', '${r.source}',`);
  });
});
