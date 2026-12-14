/**
 * US / English content focus (Jackson, 2026-12-14): keep streams and videos made in English with English titles,
 * from creators based in the United States where the platform says where a creator is based.
 *
 * Everything here is a cheap local heuristic (no paid language-detection service). It is deliberately lenient:
 * a title that can't be judged (emoji only, numbers, brand names) is kept rather than dropped.
 */
import type { CollectJob } from "../sdk/adapter";

/** Collect jobs opt in with params.focus = "us-en" (the edge functions always set it). */
export const focusOn = (job: CollectJob): boolean => job.params["focus"] === "us-en";

/** "en", "en-US", "en_GB" → true; anything else (including null) → false. */
export function isEnglishCode(code: string | null | undefined): boolean {
  return typeof code === "string" && /^en([-_][A-Za-z]{2,4})?$/i.test(code.trim());
}

/** Language codes that say nothing about the spoken language (YouTube uses "zxx" for "no linguistic content"). */
function isUnknownCode(code: string | null | undefined): boolean {
  return code === null || code === undefined || code.trim() === "" || /^(zxx|und|mul|other)$/i.test(code.trim());
}

// Very common English words. Kept free of words that are just as common in the foreign lists below.
const EN = new Set(
  ("the and of to is you that it for on with my this we how what why are be your from at by not all new best can do get one our out " +
   "when who just i'm it's don't i you're they this that these those have has had been it's day first ever full official video live " +
   "stream highlights game games episode vs reaction challenge funny try trying world time week year get got make made watch".split(" ")),
);
// Common words of languages that show up often in US charts and Twitch directories, minus words that are also English.
const FOREIGN = new Set(
  ("el la los las del que y un una por para es lo como más pero sus ya este esta entre cuando muy sobre también hasta hay donde " +
   "quien desde todo nos todos uno les ni contra otros ese eso ellos esto antes algunos qué unos yo otro otras otra él tanto esa estos mucho " +
   "nada muchos cual poco ella estar estas algunas algo nosotros mi tu te ese ahora nuevo nueva hoy vida amor así cómo quién porque " +
   "não uma com os das dos isso você meu minha seu sua pelo pela até já está são também muito quando foi ser tem vai sobre " +
   "le les des du et une est qui pour dans pas sur au avec il je ne nous vous sont c'est j'ai mais ça très " +
   "der das und ist nicht ich mit sie ein eine auf für den dem zu von wir auch im sich mein wie oder aber noch nur bei " +
   "di che il della non sono gli nel alla anche più questo " +
   "ng mga sa ang ko ako ikaw siya kami tayo sila ito iyan dito naman lang talaga").split(" "),
);

/**
 * True when a title reads as English. Rules, in order:
 *  - mostly non-Latin letters (Cyrillic, CJK, Arabic, Hangul, Devanagari, Thai…) → not English
 *  - at least two common foreign words and more of them than common English words → not English
 *  - a foreign word, no English word and several accented letters → not English
 *  - otherwise English (including titles too short to judge)
 */
export function looksEnglish(title: string | null | undefined): boolean {
  if (!title) return true;
  const text = title
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[#@][\p{L}\p{N}_]+/gu, " "); // hashtags and mentions are often brand names
  const letters = [...text].filter((ch) => /\p{L}/u.test(ch));
  if (letters.length < 3) return true;
  const latin = letters.filter((ch) => /\p{Script=Latin}/u.test(ch));
  if (latin.length / letters.length < 0.85) return false;

  const words = text.toLowerCase().split(/[^\p{L}']+/u).filter(Boolean);
  let en = 0;
  let foreign = 0;
  for (const w of words) {
    if (EN.has(w)) en++;
    else if (FOREIGN.has(w)) foreign++;
  }
  if (foreign >= 2 && foreign > en) return false;
  const accented = latin.filter((ch) => !/[A-Za-z]/.test(ch)).length;
  if (foreign >= 1 && en === 0 && accented >= 2) return false;
  return true;
}

export interface FocusInput {
  /** Spoken/metadata language codes in order of trust (e.g. YouTube defaultAudioLanguage, then defaultLanguage). */
  languages: (string | null | undefined)[];
  title: string | null | undefined;
  /** Where the creator says they are based (ISO 3166 alpha-2), null when the platform doesn't say. */
  country?: string | null | undefined;
}

export type FocusVerdict = { keep: true } | { keep: false; reason: "language" | "title" | "country" };

/**
 * US/English focus decision for one item:
 *  - the first known language code must be English (unknown codes fall through to the title check)
 *  - the title must read as English
 *  - when the creator's country is known it must be US
 */
export function usEnglishFocus(input: FocusInput): FocusVerdict {
  const code = input.languages.find((c) => !isUnknownCode(c));
  if (code !== undefined && !isEnglishCode(code)) return { keep: false, reason: "language" };
  if (!looksEnglish(input.title)) return { keep: false, reason: "title" };
  const country = input.country?.trim();
  if (country && country.toUpperCase() !== "US") return { keep: false, reason: "country" };
  return { keep: true };
}
