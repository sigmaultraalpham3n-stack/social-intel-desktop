/**
 * North America / English content focus.
 *  - 2026-12-14 (Jackson): English streams and videos with English titles from US-based creators.
 *  - 2026-12-15 (Jackson): still too much foreign content; scan "mostly North America". YouTube now reads the US and
 *    Canada charts, a creator must be based in the US or Canada when YouTube says where, and when it doesn't say the
 *    video needs positive English evidence (an English language code or English words in the title or description).
 *    Twitch streams tagged with another language or region ("Español", "Brasil", "UK"…) are dropped too.
 *
 * The word lists and the English verdict live in @sid/shared (language.ts) so the desktop app's "English only"
 * filter uses the very same rules.
 */
import { englishVerdict, isEnglishCode, isUnknownLanguageCode, tagLooksEnglish } from "@sid/shared";
import type { CollectJob } from "../sdk/adapter";

export { isEnglishCode, looksEnglish, englishVerdict, tagLooksEnglish } from "@sid/shared";

/** Countries that count as "North America" for the focus (ISO 3166 alpha-2). Mexico is left out: Jackson wants English. */
export const NORTH_AMERICA = ["US", "CA"] as const;

/** Collect jobs opt in with params.focus = "na-en" ("us-en" from older schedules means the same). */
export const focusOn = (job: CollectJob): boolean => job.params["focus"] === "na-en" || job.params["focus"] === "us-en";

export interface FocusInput {
  /** Spoken/metadata language codes in order of trust (e.g. YouTube defaultAudioLanguage, then defaultLanguage). */
  languages: (string | null | undefined)[];
  title: string | null | undefined;
  /** Start of the description, when the platform gives one. */
  description?: string | null | undefined;
  /** Where the creator says they are based (ISO 3166 alpha-2), null when the platform doesn't say. */
  country?: string | null | undefined;
  /** Platform tags (Twitch stream tags). */
  tags?: (string | null | undefined)[] | null | undefined;
  /**
   * When the creator's country is unknown, ask for positive English evidence instead of giving the benefit of the doubt.
   * YouTube sets it (blank-country channels were the main source of foreign videos); Twitch doesn't (titles there are
   * often just "!drops !discord").
   */
  strict?: boolean;
}

export type FocusVerdict = { keep: true } | { keep: false; reason: "language" | "title" | "description" | "tag" | "country" | "unsure" };

/**
 * North America / English decision for one item, in this order:
 *  - the first known language code must be English
 *  - the title must not read as another language; no tag may name another language or region
 *  - the description must not read as another language (unless the language code already says English)
 *  - when the creator's country is known it must be the US or Canada
 *  - strict and country unknown: an English language code, title or description is required
 */
export function northAmericaFocus(input: FocusInput): FocusVerdict {
  const code = input.languages.find((c) => !isUnknownLanguageCode(c));
  if (code !== undefined && code !== null && !isEnglishCode(code)) return { keep: false, reason: "language" };
  const codeEnglish = code !== undefined && code !== null;
  const title = englishVerdict(input.title);
  if (title === "foreign") return { keep: false, reason: "title" };
  if ((input.tags ?? []).some((t) => !tagLooksEnglish(t))) return { keep: false, reason: "tag" };
  const description = englishVerdict(input.description ? input.description.slice(0, 500) : null);
  if (description === "foreign" && !codeEnglish) return { keep: false, reason: "description" };
  const country = input.country?.trim().toUpperCase();
  if (country) {
    if (!(NORTH_AMERICA as readonly string[]).includes(country)) return { keep: false, reason: "country" };
    return { keep: true };
  }
  if (input.strict && !codeEnglish && title !== "english" && description !== "english") return { keep: false, reason: "unsure" };
  return { keep: true };
}

/** Older name, kept so existing imports keep working. */
export const usEnglishFocus = northAmericaFocus;
