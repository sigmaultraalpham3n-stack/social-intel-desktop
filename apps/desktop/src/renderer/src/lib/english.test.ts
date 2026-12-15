// Titles below are made up for the tests (TEST DATA ONLY).
import { describe, expect, it } from "vitest";
import { applyLanguageFilter, highlightIsEnglish, itemIsEnglish, itemKey, topicIsEnglish, topicKey } from "./english";

describe("English only filter", () => {
  it("judges items by language code first, then title", () => {
    expect(itemIsEnglish({ item_id: "1", language: "en", title: "Best Plays of the Week" })).toBe(true);
    expect(itemIsEnglish({ item_id: "2", language: "es", title: "Best Plays of the Week" })).toBe(false);
    expect(itemIsEnglish({ item_id: "3", language: null, title: "Las mejores jugadas de la semana" })).toBe(false);
    expect(itemIsEnglish({ item_id: "4", language: "zxx", title: "TESTBAND" })).toBe(true);
  });

  it("judges hashtags and highlights", () => {
    expect(topicIsEnglish({ topic_id: "a", label: "#minecraft" })).toBe(true);
    expect(topicIsEnglish({ topic_id: "b", label: "#parati" })).toBe(false);
    expect(topicIsEnglish({ topic_id: "c", label: "#español" })).toBe(false);
    expect(highlightIsEnglish({ item_title: "Full Game Highlights", label: "huge play" })).toBe(true);
    expect(highlightIsEnglish({ item_title: "오늘의 하이라이트", label: null })).toBe(false);
  });

  it("splits rows into shown, non-English and hidden by hand", () => {
    const rows = [
      { item_id: "1", language: "en", title: "Best Plays of the Week" },
      { item_id: "2", language: "pt", title: "Melhores momentos" },
      { item_id: "3", language: "en", title: "Another English Video" },
    ];
    const hidden = new Set(["item:3"]);
    const on = applyLanguageFilter(rows, { englishOnly: true, isHidden: (k) => hidden.has(k) }, itemIsEnglish, itemKey);
    expect(on.shown.map((r) => r["item_id"])).toEqual(["1"]);
    expect([on.foreign, on.manual]).toEqual([1, 1]);
    const off = applyLanguageFilter(rows, { englishOnly: false, isHidden: (k) => hidden.has(k) }, itemIsEnglish, itemKey);
    expect(off.shown.map((r) => r["item_id"])).toEqual(["1", "2"]);
    expect(topicKey({ topic_id: "x" })).toBe("topic:x");
  });
});
