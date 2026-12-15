// Titles below are made up for the tests (TEST DATA ONLY).
import { describe, expect, it } from "vitest";
import { englishVerdict, looksEnglish, tagLooksEnglish } from "./language";

describe("englishVerdict", () => {
  it("finds English evidence in ordinary titles", () => {
    for (const t of ["I Tried Every Fast Food Burger in America", "Minecraft but every block is random", "Official Trailer 2"]) {
      expect(englishVerdict(t)).toBe("english");
    }
  });

  it("is unsure about short, emoji and brand-name titles", () => {
    for (const t of ["🔥🔥🔥", "2026", "MrTest", null, "", "Z-A"]) expect(englishVerdict(t)).toBe("unsure");
  });

  it("flags any run of non-Latin letters, even inside an English title", () => {
    expect(englishVerdict("Test Group (테스트) Official Video")).toBe("foreign");
    expect(englishVerdict("Best moments | лучшие")).toBe("foreign");
    expect(englishVerdict("Test गाना full video")).toBe("foreign");
  });

  it("catches Hinglish, Indonesian, Turkish and heavy accents", () => {
    expect(englishVerdict("Bhai ne kya kar diya yeh dekho")).toBe("foreign");
    expect(englishVerdict("Main game sama teman yang lucu banget")).toBe("foreign");
    expect(englishVerdict("Bu oyun çok zor")).toBe("foreign");
    expect(englishVerdict("Trận đấu hay nhất tuần này")).toBe("foreign");
    expect(englishVerdict("Jugando con amigos")).toBe("foreign");
    expect(englishVerdict("Reagindo aos melhores momentos da semana")).toBe("foreign");
  });

  it("keeps English titles that borrow a foreign word or name", () => {
    for (const t of ["La La Land Official Trailer", "Real Madrid vs Test FC | Full Highlights", "Pokémon Legends Z-A Review", "Beyoncé - Live at the Test Arena"]) {
      expect(looksEnglish(t)).toBe(true);
    }
  });
});

describe("tagLooksEnglish", () => {
  it("drops language and non-North-American region tags", () => {
    for (const t of ["Español", "espanol", "Brasil", "#parati", "UK", "Deutsch", "日本語", "한국어", "Bahasa Indonesia", "türkçe"]) {
      expect(tagLooksEnglish(t)).toBe(false);
    }
  });
  it("keeps English and neutral tags", () => {
    for (const t of ["English", "#minecraft", "FPS", "Speedrun", "NoBackseating", "#fyp", "Canada", "USA", null]) expect(tagLooksEnglish(t)).toBe(true);
  });
});
