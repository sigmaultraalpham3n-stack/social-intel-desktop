// Titles below are made up for the tests (TEST DATA ONLY).
import { describe, expect, it } from "vitest";
import { isEnglishCode, looksEnglish, northAmericaFocus, usEnglishFocus } from "./language";

describe("US / English focus", () => {
  it("recognises English language codes", () => {
    for (const c of ["en", "en-US", "en_GB", "EN"]) expect(isEnglishCode(c)).toBe(true);
    for (const c of ["es", "pt-BR", "", null, undefined, "eng-x"]) expect(isEnglishCode(c)).toBe(false);
  });

  it("keeps English titles, including short, emoji and brand-name ones", () => {
    for (const t of [
      "I Tried Every Fast Food Burger in America",
      "LA Lakers vs Celtics | Full Game Highlights",
      "Pokémon Legends Z-A Review",
      "🔥🔥🔥", "2026", "MrTest", null, "Beyoncé - Live at the Test Arena",
    ]) expect(looksEnglish(t)).toBe(true);
  });

  it("drops non-English titles", () => {
    for (const t of [
      "¿Qué pasó con el niño? La verdad que nadie te dice",
      "Reagindo aos melhores momentos da semana com você",
      "Les meilleurs moments de la semaine pour vous",
      "Das ist nicht mein Auto und ich bin sauer",
      "Новое видео каждый день",
      "今日のゲーム配信",
      "오늘의 하이라이트",
    ]) expect(looksEnglish(t)).toBe(false);
  });

  it("uses the language code first, the title next, and the creator's country when known", () => {
    expect(usEnglishFocus({ languages: ["en-US"], title: "Test Video" })).toEqual({ keep: true });
    expect(usEnglishFocus({ languages: ["es-419"], title: "Test Video" })).toEqual({ keep: false, reason: "language" });
    expect(usEnglishFocus({ languages: [undefined, "zxx"], title: "Las mejores jugadas de la semana para todos" })).toEqual({ keep: false, reason: "title" });
    expect(usEnglishFocus({ languages: ["en"], title: "Test Video", country: "GB" })).toEqual({ keep: false, reason: "country" });
    expect(usEnglishFocus({ languages: ["en"], title: "Test Video", country: "US" })).toEqual({ keep: true });
    expect(usEnglishFocus({ languages: [null], title: "Test Video", country: null })).toEqual({ keep: true });
  });
});

describe("North America focus (2026-12-15)", () => {
  it("accepts US and Canada, rejects other countries", () => {
    expect(northAmericaFocus({ languages: ["en"], title: "Test Video", country: "CA" })).toEqual({ keep: true });
    expect(northAmericaFocus({ languages: ["en"], title: "Test Video", country: "us" })).toEqual({ keep: true });
    expect(northAmericaFocus({ languages: ["en"], title: "Test Video", country: "IN" })).toEqual({ keep: false, reason: "country" });
    expect(northAmericaFocus({ languages: ["en"], title: "Test Video", country: "MX" })).toEqual({ keep: false, reason: "country" });
  });

  it("asks for English evidence when strict and the country is unknown", () => {
    expect(northAmericaFocus({ languages: [null], title: "TESTBAND - 'NOVA' M/V", strict: true })).toEqual({ keep: false, reason: "unsure" });
    expect(northAmericaFocus({ languages: ["en"], title: "TESTBAND - 'NOVA' M/V", strict: true })).toEqual({ keep: true });
    expect(northAmericaFocus({ languages: [null], title: "TESTBAND - 'NOVA'", description: "Watch the new video from the band", strict: true })).toEqual({ keep: true });
    expect(northAmericaFocus({ languages: [null], title: "TESTBAND - 'NOVA' M/V" })).toEqual({ keep: true });
  });

  it("drops foreign descriptions unless the language code says English", () => {
    const description = "Suscríbete al canal para más videos como este, gracias por ver";
    expect(northAmericaFocus({ languages: [null], title: "TESTBAND", description, strict: true })).toEqual({ keep: false, reason: "description" });
    expect(northAmericaFocus({ languages: ["en"], title: "TESTBAND", description, strict: true })).toEqual({ keep: true });
  });

  it("drops Twitch streams tagged with another language or region", () => {
    expect(northAmericaFocus({ languages: ["en"], title: "chill games tonight", tags: ["English", "Español"] })).toEqual({ keep: false, reason: "tag" });
    expect(northAmericaFocus({ languages: ["en"], title: "chill games tonight", tags: ["English", "FPS"] })).toEqual({ keep: true });
  });
});
