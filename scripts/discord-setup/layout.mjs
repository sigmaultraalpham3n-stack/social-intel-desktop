// Server layout for the Social Intel Discord: roles, categories, channels.
// Pure data. setup.mjs turns it into Discord API calls; plan.mjs matches it
// against what already exists so the script can be run again safely.

/** Discord permission bits (https://docs.discord.com/developers/topics/permissions). */
export const P = {
  CREATE_INSTANT_INVITE: 1n << 0n,
  KICK_MEMBERS: 1n << 1n,
  BAN_MEMBERS: 1n << 2n,
  ADMINISTRATOR: 1n << 3n,
  MANAGE_CHANNELS: 1n << 4n,
  MANAGE_GUILD: 1n << 5n,
  ADD_REACTIONS: 1n << 6n,
  VIEW_AUDIT_LOG: 1n << 7n,
  STREAM: 1n << 9n,
  VIEW_CHANNEL: 1n << 10n,
  SEND_MESSAGES: 1n << 11n,
  MANAGE_MESSAGES: 1n << 13n,
  EMBED_LINKS: 1n << 14n,
  ATTACH_FILES: 1n << 15n,
  READ_MESSAGE_HISTORY: 1n << 16n,
  MENTION_EVERYONE: 1n << 17n,
  USE_EXTERNAL_EMOJIS: 1n << 18n,
  CONNECT: 1n << 20n,
  SPEAK: 1n << 21n,
  MUTE_MEMBERS: 1n << 22n,
  DEAFEN_MEMBERS: 1n << 23n,
  MOVE_MEMBERS: 1n << 24n,
  USE_VAD: 1n << 25n,
  CHANGE_NICKNAME: 1n << 26n,
  MANAGE_NICKNAMES: 1n << 27n,
  MANAGE_ROLES: 1n << 28n,
  USE_APPLICATION_COMMANDS: 1n << 31n,
  MANAGE_EVENTS: 1n << 33n,
  MANAGE_THREADS: 1n << 34n,
  CREATE_PUBLIC_THREADS: 1n << 35n,
  CREATE_PRIVATE_THREADS: 1n << 36n,
  SEND_MESSAGES_IN_THREADS: 1n << 38n,
  MODERATE_MEMBERS: 1n << 40n,
};

export const or = (...bits) => bits.reduce((a, b) => a | b, 0n);

/** What every member (@everyone) can do by default. No @everyone pings, no admin powers. */
export const EVERYONE_PERMS = or(
  P.VIEW_CHANNEL, P.SEND_MESSAGES, P.READ_MESSAGE_HISTORY, P.ADD_REACTIONS, P.EMBED_LINKS,
  P.ATTACH_FILES, P.USE_EXTERNAL_EMOJIS, P.CONNECT, P.SPEAK, P.USE_VAD, P.STREAM,
  P.CHANGE_NICKNAME, P.CREATE_INSTANT_INVITE, P.CREATE_PUBLIC_THREADS,
  P.SEND_MESSAGES_IN_THREADS, P.USE_APPLICATION_COMMANDS,
);

const MOD_PERMS = or(
  P.KICK_MEMBERS, P.BAN_MEMBERS, P.MODERATE_MEMBERS, P.MANAGE_MESSAGES, P.MANAGE_THREADS,
  P.MANAGE_NICKNAMES, P.VIEW_AUDIT_LOG, P.MUTE_MEMBERS, P.DEAFEN_MEMBERS, P.MOVE_MEMBERS,
  P.MANAGE_EVENTS,
);

/** Roles, highest first. Colors match the app icon (gold accent, cyan, violet). */
export const ROLES = [
  { key: "owner", name: "Owner", color: 0xf5c542, hoist: true, mentionable: false, permissions: P.ADMINISTRATOR,
    about: "Makes Social Intel. The only person who can give or take away app access." },
  { key: "coowner", name: "Co-owner", color: 0xff8a3d, hoist: true, mentionable: false, permissions: P.ADMINISTRATOR,
    about: "Same powers in this server as the Owner." },
  { key: "mod", name: "Mod", color: 0x22d3ee, hoist: true, mentionable: true, permissions: MOD_PERMS,
    about: "Keeps the server safe: warnings, timeouts, kicks and bans." },
  { key: "helper", name: "Helper", color: 0x34d399, hoist: true, mentionable: true, permissions: or(P.MANAGE_THREADS, P.MODERATE_MEMBERS),
    about: "Answers questions in #help. Can time out spammers." },
  { key: "tester", name: "Beta Tester", color: 0xa78bfa, hoist: false, mentionable: false, permissions: 0n,
    about: "Tries new versions early in #beta-testing." },
  { key: "winner", name: "Giveaway Winner", color: 0xf472b6, hoist: false, mentionable: false, permissions: 0n,
    about: "Won a giveaway. Bragging rights." },
];

// Channel kinds: "info" = read-only for members (staff post), "chat" = everyone can talk.
const READ_ONLY_DENY = or(P.SEND_MESSAGES, P.CREATE_PUBLIC_THREADS, P.CREATE_PRIVATE_THREADS, P.SEND_MESSAGES_IN_THREADS);

/**
 * Categories with their channels, top to bottom. `aliases` lets a re-run (or
 * Discord's starter channels) be matched instead of duplicated.
 * `privateTo` = role keys that can see it (everyone else can't).
 */
export const CATEGORIES = [
  {
    key: "start", name: "📌 START HERE",
    channels: [
      { key: "welcome", name: "👋・welcome", kind: "info", topic: "Start here: what Social Intel is and where to go next." },
      { key: "rules", name: "📜・rules", kind: "info", topic: "Read these before posting. Breaking them gets you warned, timed out or banned." },
      { key: "announcements", name: "📣・announcements", kind: "info", announcement: true, topic: "New versions, news and giveaways. Only the team posts here." },
      { key: "download", name: "⬇️・download", kind: "info", topic: "The ONLY official place to download Social Intel." },
      { key: "instructions", name: "📘・instructions", kind: "info", topic: "Step-by-step: install, sign in, link your accounts, and use every tab." },
    ],
  },
  {
    key: "community", name: "💬 COMMUNITY",
    channels: [
      { key: "general", name: "💬・general", kind: "chat", aliases: ["general"], topic: "Talk about trends, creators and Social Intel." },
      { key: "help", name: "🆘・help", kind: "chat", slowmode: 5, topic: "Stuck? Read #instructions first, then ask here. Never post your password." },
      { key: "feedback", name: "💡・feedback-and-ideas", kind: "chat", slowmode: 30, topic: "Ideas and bug reports. One idea per message, please." },
      { key: "showcase", name: "📈・show-your-stats", kind: "chat", slowmode: 10, topic: "Share wins and screenshots. Crop out anything personal first." },
      { key: "giveaways", name: "🎁・giveaways", kind: "info", reactions: true, aliases: ["giveaway"], topic: "React with 🎉 on a giveaway post to enter. Winners are picked at random." },
      { key: "lounge", name: "Lounge", type: "voice", aliases: ["general"] },
    ],
  },
  {
    key: "beta", name: "🧪 BETA", privateTo: ["tester", "mod", "helper"],
    channels: [
      { key: "beta", name: "🧪・beta-testing", kind: "chat", topic: "Early versions and test notes. Don't share beta builds outside this channel." },
    ],
  },
  {
    key: "staff", name: "🛡️ STAFF", privateTo: ["mod", "helper"],
    channels: [
      { key: "staff", name: "🛡️・staff-chat", kind: "chat", topic: "Team only. Moderation guide and giveaway template are pinned." },
      { key: "modlog", name: "📋・mod-log", kind: "chat", privateTo: ["mod"], topic: "Write down every warning, timeout, kick and ban here." },
    ],
  },
];

/** Category names Discord makes in a new server; removed once they are empty. */
export const STARTER_CATEGORIES = ["text channels", "voice channels"];

/**
 * Permission overwrites for a channel, as Discord API objects.
 * @param {object} ch channel spec  @param {object} cat category spec
 * @param {string} everyoneId  @param {Record<string,string>} roleIds role key -> id
 */
export function overwritesFor(ch, cat, everyoneId, roleIds) {
  const out = [];
  const privateTo = ch.privateTo ?? cat.privateTo;
  let everyoneDeny = 0n;
  let everyoneAllow = 0n;
  if (privateTo) everyoneDeny |= P.VIEW_CHANNEL;
  if (ch.kind === "info") {
    everyoneDeny |= READ_ONLY_DENY;
    if (ch.reactions) everyoneAllow |= P.ADD_REACTIONS;
  }
  if (everyoneDeny || everyoneAllow) {
    out.push({ id: everyoneId, type: 0, allow: String(everyoneAllow), deny: String(everyoneDeny) });
  }
  if (privateTo) {
    for (const key of privateTo) {
      const id = roleIds[key];
      if (id) out.push({ id, type: 0, allow: String(P.VIEW_CHANNEL), deny: "0" });
    }
  }
  // Mods can post in the giveaways channel (to run giveaways); only Owner/Co-owner post elsewhere in START HERE.
  if (ch.key === "giveaways" && roleIds.mod) {
    out.push({ id: roleIds.mod, type: 0, allow: String(P.SEND_MESSAGES), deny: "0" });
  }
  return out;
}

/** Lowercase letters, digits and dashes only, so "👋・welcome" and "welcome" match. */
export function normalizeName(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9-]+/g, "");
}
