/**
 * Username rules, shared by the app (instant feedback), the admin tools and the database
 * (app.username_problem in migration 20261215000040 holds the same lists; a test keeps them in step).
 *
 * - 3 to 12 characters: letters, numbers, dot, dash and underscore only.
 * - No blatant profanity, also when spelled with numbers (sh1t) or split by . - _ (f.u.c.k).
 * - A few names are reserved so nobody can pose as staff.
 * - Display usernames are not unique (2026-12-15); the @ handle is unique ignoring upper/lower case (database).
 */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 12;
export const USERNAME_CHANGE_DAYS = 14;
/** The @ handle: unique to one account (case ignored), same characters and filters, up to 16, changed once a month. */
export const HANDLE_MAX = 16;
export const HANDLE_CHANGE_DAYS = 30;

/** Blocked anywhere inside the name. Only words that are never part of an innocent name. */
export const PROFANITY_ANYWHERE = [
  "fuck", "fuk", "fck", "shit", "bitch", "cunt", "nigg", "fag", "whore", "slut", "dick", "pussy", "porn", "nazi", "hitler",
  "retard", "twat", "bastard", "asshole", "jizz", "penis", "vagina", "dildo", "boob", "tits", "milf", "kkk", "chink", "kike", "tranny",
];
/** Blocked when they are the whole name (they appear inside harmless words, like "class", "grape", "peacock" or "therapist"). */
export const PROFANITY_EXACT = [
  "ass", "arse", "crap", "damn", "hell", "piss", "sex", "sexy", "nude", "nudes", "hoe", "hoes", "thot", "anal", "cum", "cock", "coon",
  "spic", "rape", "raped", "rapist", "wank", "kys",
];
/** Nobody can pick these (case and . - _ ignored). */
export const RESERVED_NAMES = ["owner", "admin", "administrator", "coowner", "moderator", "mod", "staff", "support", "trendscope", "socialintel", "system", "official", "null", "undefined"];

/** Lower case, separators removed, common number/symbol look-alikes turned into letters. */
export function normalizeForFilter(name: string): string {
  const map: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g", "@": "a", "$": "s", "!": "i" };
  return name.toLowerCase().replace(/[._-]/g, "").replace(/[0-9@$!]/g, (c) => map[c] ?? c);
}

/** Why a username can't be used, or null when it's fine (uniqueness is checked by the database). */
export function usernameProblem(raw: string): string | null {
  return nameProblem(raw, USERNAME_MAX);
}

/** Why an @ handle can't be used (a leading @ is ignored), or null. Uniqueness is checked by the database. */
export function handleProblem(raw: string): string | null {
  return nameProblem(raw.trim().replace(/^@/, ""), HANDLE_MAX);
}

function nameProblem(raw: string, max: number): string | null {
  const name = raw.trim();
  if (name.length < USERNAME_MIN) return `Use at least ${USERNAME_MIN} characters.`;
  if (name.length > max) return `Use at most ${max} characters.`;
  if (!/^[A-Za-z0-9._-]+$/.test(name)) return "Only letters, numbers and . - _ are allowed.";
  if (!/[A-Za-z0-9]/.test(name)) return "Include at least one letter or number.";
  const n = normalizeForFilter(name);
  const plain = name.toLowerCase().replace(/[._-]/g, "");
  if (RESERVED_NAMES.includes(plain) || RESERVED_NAMES.includes(n)) return "That name is reserved.";
  if (PROFANITY_ANYWHERE.some((w) => n.includes(w) || plain.includes(w)) || PROFANITY_EXACT.includes(n) || PROFANITY_EXACT.includes(plain)) {
    return "That name isn't allowed. Please pick something else.";
  }
  return null;
}
