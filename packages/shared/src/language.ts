/**
 * English-language heuristics shared by the cloud collectors (what gets stored) and the desktop app's
 * "English only" filter (what gets shown). Cheap and local: no paid language-detection service.
 *
 * History: 2026-12-14 first version (US / English focus). 2026-12-15 Jackson still saw too much foreign content, so
 * the rules got stricter: any run of non-Latin letters, Hindi/Indonesian/Turkish/Dutch/Polish word lists, heavy
 * accents, and a three-way verdict so callers can ask for positive English evidence when nothing else is known.
 */

/** "en", "en-US", "en_GB" → true; anything else (including null) → false. */
export function isEnglishCode(code: string | null | undefined): boolean {
  return typeof code === "string" && /^en([-_][A-Za-z]{2,4})?$/i.test(code.trim());
}

/** Language codes that say nothing about the spoken language (YouTube uses "zxx" for "no linguistic content"). */
export function isUnknownLanguageCode(code: string | null | undefined): boolean {
  return code === null || code === undefined || code.trim() === "" || /^(zxx|und|mul|other)$/i.test(code.trim());
}

// Very common English words. Kept free of words that are just as common in the foreign lists below.
const EN = new Set(
  ("the and of to is you that it for on with my this we how what why are be your from at by not all new best can do get one our out " +
   "when who just i'm it's don't i you're they these those have has had been day first ever full official video live " +
   "stream highlights game games episode vs reaction challenge funny try trying world time week year got make made watch " +
   "review trailer song music news update season final finals part vlog guide tips build win wins won lost beat " +
   "every never only most more than into over about after before back home house family friends kids school " +
   "people man woman girl boy dad mom brother sister baby dog cat car food eat eating cook cooking recipe challenge " +
   "if will would should could was were did does go going gonna wanna gotta let's can't won't didn't isn't " +
   "he she him her his them their there here where which way really very good bad big little old young " +
   "prank pranks surprise reacts reacting tried test tested testing ranking ranked tier list explained story stories " +
   "minecraft fortnite roblox gameplay walkthrough speedrun highlight clips clip shorts short podcast interview").split(" "),
);

// Common words of languages that show up in US / Canada charts and Twitch directories, minus words that are also English.
const FOREIGN = new Set(
  ( // Spanish
    "el la los las del que y un una por para es lo como más pero sus ya este esta entre cuando muy sobre también hasta hay donde " +
    "quien desde todo nos todos uno les ni contra otros ese eso ellos esto antes algunos qué unos yo otro otras otra él tanto esa estos mucho " +
    "nada muchos cual poco ella estar estas algunas algo nosotros mi tu te ahora nuevo nueva hoy vida amor así cómo quién porque " +
    "de en con se sin mejor mejores jugando hacer hice hago parte capítulo capitulo cancion canción mira miren " +
    "semana hoy ayer amigos juego jugadas partida nuevo reaccionando reaccion reacción momentos mañana noche " +
    // Portuguese
    "não uma com os das dos isso você meu minha seu sua pelo pela até já está são muito foi ser tem vai " +
    "aos ao da pra pro melhores reagindo jogo jogando hoje ontem novo nova vídeo galera " +
    // French
    "des du et une est qui pour dans pas sur au avec il je ne vous sont c'est j'ai mais ça très " +
    // German
    "der das und ist nicht ich mit sie ein eine auf für den dem zu von wir auch im sich mein wie oder aber noch nur bei " +
    // Italian
    "di che il della non sono gli nel alla anche più questo " +
    // Tagalog
    "ng mga sa ang ko ako ikaw siya kami tayo sila ito iyan dito naman lang talaga " +
    // Hindi / Urdu written in Latin letters (Hinglish)
    "hai hain kya nahi nahin aur mein ka ki ke ko bhi yeh woh kaise kyun kyu wala wale wali bhai hum tum aap apna karo kar raha rahi " +
    "gaya gayi hoga sab ek log ji bahut bhot pehli pehla dekho dekhiye " +
    // Indonesian / Malay
    "yang dan ini itu dengan untuk tidak aku kamu bisa gak banget sama lagi juga apa kita mau sudah belum " +
    // Turkish
    "ve bir bu için ile çok ben sen " +
    // Dutch / Polish
    "het een niet voor zijn ik ook wat nie jest się jak").split(" "),
);

/** Strips links, hashtags and mentions (often brand names, judged separately) before judging the words. */
function clean(text: string): string {
  return text.replace(/https?:\/\/\S+/g, " ").replace(/[#@][\p{L}\p{N}_]+/gu, " ");
}

export type EnglishVerdict = "english" | "foreign" | "unsure";

/**
 * Three-way verdict for a title or a short text:
 *  - "foreign": three or more non-Latin letters (Cyrillic, CJK, Arabic, Hangul, Devanagari, Thai…), heavy accents
 *    (Vietnamese, Portuguese…), or more common foreign words than English ones
 *  - "english": at least one common English word and no sign of the above
 *  - "unsure": too short, emoji, numbers or brand names only
 */
export function englishVerdict(text: string | null | undefined): EnglishVerdict {
  if (!text) return "unsure";
  const t = clean(text);
  const chars = [...t];
  const letters = chars.filter((ch) => /\p{L}/u.test(ch));
  const latin = letters.filter((ch) => /\p{Script=Latin}/u.test(ch));
  // Letters and script-specific marks (Devanagari vowel signs are marks, not letters); shared accents don't count.
  const nonLatin = chars.filter((ch) => /[\p{L}\p{M}]/u.test(ch) && !/[\p{Script=Latin}\p{Script=Inherited}]/u.test(ch)).length;
  if (nonLatin >= 3) return "foreign";
  if (letters.length < 3) return "unsure";

  const words = t.toLowerCase().split(/[^\p{L}']+/u).filter(Boolean);
  let en = 0;
  let foreign = 0;
  for (const w of words) {
    if (EN.has(w)) en++;
    else if (FOREIGN.has(w)) foreign++;
  }
  const accented = latin.filter((ch) => !/[A-Za-z]/.test(ch)).length;
  if (accented >= 3 && accented / latin.length >= 0.12) return "foreign";
  if (foreign >= 2 && foreign > en) return "foreign";
  if (foreign >= 1 && en === 0 && (accented >= 1 || words.length <= 6)) return "foreign";
  return en > 0 ? "english" : "unsure";
}

/** True unless the text reads as another language (short or unclear titles are kept). */
export function looksEnglish(text: string | null | undefined): boolean {
  return englishVerdict(text) !== "foreign";
}

/** Tags and hashtags that name another language or a region outside North America ("español", "brasil", "uk"…). */
const NON_NA_TAGS = new Set(
  ("espanol español spanish latino latina latinoamerica latam mexico méxico mexicano argentina colombia chile peru perú venezuela " +
   "espana españa portugues português portuguese brasil brazil brasileiro deutsch german deutschland francais français french " +
   "france italiano italian italia russian russia turkish türkçe turkce turkiye türkiye polski polish polska arabic arab " +
   "hindi india indian urdu pakistan bangla bangladesh japanese japan korean korea chinese china thai thailand vietnamese vietnam " +
   "tiengviet tiếngviệt filipino tagalog pinoy philippines indonesia indonesian bahasa bahasaindonesia malaysia melayu " +
   "nederlands dutch svenska norsk dansk suomi czech cesky magyar romana română greek ukrainian українська uk british " +
   "britain england scotland australia aussie nz newzealand parati fyp_es viralespañol").split(" "),
);

/** True when a hashtag or tag reads as English and doesn't point outside North America. */
export function tagLooksEnglish(tag: string | null | undefined): boolean {
  if (!tag) return true;
  const t = tag.replace(/^#/, "").trim().toLowerCase();
  if (!t) return true;
  if (NON_NA_TAGS.has(t) || NON_NA_TAGS.has(t.replace(/[\s_-]+/g, ""))) return false;
  if (FOREIGN.has(t)) return false;
  const letters = [...t].filter((ch) => /\p{L}/u.test(ch));
  if (letters.some((ch) => !/\p{Script=Latin}/u.test(ch))) return false;
  if (letters.filter((ch) => !/[a-z]/.test(ch)).length >= 2) return false;
  return true;
}
