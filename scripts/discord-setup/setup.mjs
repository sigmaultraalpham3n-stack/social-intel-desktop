#!/usr/bin/env node
// Sets up (or updates) the Social Intel Discord server: name, icon, roles,
// channels, permissions and every info post. Safe to run again: it matches
// what's already there by name and edits instead of duplicating.
//
// Usage (PowerShell, from the repo folder):
//   node scripts/discord-setup/setup.mjs            # asks for the bot token
//   node scripts/discord-setup/setup.mjs --dry-run  # shows the plan, needs no token
//   add --keep-bot to leave the setup bot in the server afterwards
//
// The token is only kept in memory. Nothing is written to disk.

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { ROLES, CATEGORIES, STARTER_CATEGORIES, EVERYONE_PERMS, overwritesFor, normalizeName } from "./layout.mjs";
import { POSTS } from "./content.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const API = process.env.DISCORD_API_BASE || "https://discord.com/api/v10"; // override only for local tests
const SERVER_NAME = "Social Intel";

// ---------- pure helpers (unit-tested) ----------

/** Replace {#key} with channel links and {@key} with role mentions. Unknown keys become plain text. */
export function fillRefs(text, channelIds, roleIds) {
  return text
    .replace(/\{#(\w+)\}/g, (_, k) => (channelIds[k] ? `<#${channelIds[k]}>` : `#${k}`))
    .replace(/\{@(\w+)\}/g, (_, k) => (roleIds[k] ? `<@&${roleIds[k]}>` : `@${k}`));
}

/** Turn a POSTS message into a Discord message body with real ids filled in. */
export function renderMessage(msg, channelIds, roleIds) {
  const fill = (v) => fillRefs(typeof v === "function" ? v() : v, channelIds, roleIds);
  return {
    content: "",
    allowed_mentions: { parse: [] }, // links render, but nobody gets pinged
    embeds: msg.embeds.map((e) => ({
      ...e,
      ...(e.title !== undefined ? { title: fill(e.title) } : {}),
      ...(e.description !== undefined ? { description: fill(e.description) } : {}),
      ...(e.fields ? { fields: e.fields.map((f) => ({ name: fill(f.name), value: fill(f.value), inline: false })) } : {}),
    })),
  };
}

/** Find an existing channel for a spec: same type, and same normalized name or an alias. */
export function findChannel(existing, spec, type, usedIds = new Set()) {
  const names = [spec.name, ...(spec.aliases ?? [])].map(normalizeName);
  return existing.find((c) => c.type === type && !usedIds.has(c.id) && names.includes(normalizeName(c.name)));
}

// ---------- Discord REST with rate-limit handling ----------

function makeApi(token) {
  return async function api(method, path, body, reason) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const res = await fetch(API + path, {
        method,
        headers: {
          Authorization: `Bot ${token}`,
          "User-Agent": "DiscordBot (local-setup-script, 1.0)",
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...(reason ? { "X-Audit-Log-Reason": encodeURIComponent(reason) } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      if (res.status === 429) {
        const data = await res.json().catch(() => ({}));
        await new Promise((r) => setTimeout(r, Math.ceil((data.retry_after ?? 1) * 1000) + 100));
        continue;
      }
      if (res.status === 204) return null;
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const err = new Error(`${method} ${path} failed (${res.status}): ${JSON.stringify(data)}`);
        err.status = res.status;
        throw err;
      }
      return data;
    }
    throw new Error(`${method} ${path}: still rate-limited after several tries`);
  };
}

// ---------- prompts ----------

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Print the question, then swallow echoed characters so the token never shows on screen.
      rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(question); };
    }
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write("\n"); resolve(answer.trim()); });
  });
}

const log = (s) => console.log(s);
const ok = (s) => console.log(`  ✓ ${s}`);
const warn = (s) => console.log(`  ! ${s}`);

// ---------- dry run ----------

function dryRun() {
  log(`Server name: ${SERVER_NAME}\n\nRoles (top to bottom):`);
  for (const r of ROLES) log(`  ${r.name}  #${r.color.toString(16)}  ${r.about}`);
  log("\nChannels:");
  for (const cat of CATEGORIES) {
    log(`  ${cat.name}${cat.privateTo ? `  (only ${cat.privateTo.join(", ")})` : ""}`);
    for (const ch of cat.channels) {
      const posts = POSTS[ch.key]?.length ?? 0;
      log(`    ${ch.type === "voice" ? "🔊 " : "# "}${ch.name}${ch.kind === "info" ? "  (read-only)" : ""}${posts ? `  ${posts} post(s)` : ""}`);
    }
  }
  log("\nDry run only. Nothing was changed.");
}

// ---------- the real thing ----------

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has("--dry-run")) return dryRun();

  log("\nSocial Intel Discord setup\n");
  const token = process.env.DISCORD_BOT_TOKEN || (await ask("Paste the bot token, then press Enter (it stays hidden): ", { hidden: true }));
  if (!token) throw new Error("No token given.");
  const api = makeApi(token);

  const me = await api("GET", "/users/@me").catch((e) => {
    if (e.status === 401) throw new Error("Discord didn't accept that token. In the Developer Portal, open your app → Bot → Reset Token, copy the new one, and try again.");
    throw e;
  });
  ok(`Signed in as the bot "${me.username}"`);

  // Pick the server.
  const guilds = await api("GET", "/users/@me/guilds");
  if (guilds.length === 0) throw new Error("The bot isn't in any server yet. Do the \"Invite the bot\" step in the instructions, then run this again.");
  let guild = guilds[0];
  if (guilds.length > 1) {
    guilds.forEach((g, i) => log(`  ${i + 1}. ${g.name}`));
    const n = Number(await ask("Which server should be set up? Type its number: "));
    guild = guilds[n - 1];
    if (!guild) throw new Error("That number isn't in the list.");
  }
  const g = guild.id;
  const full = await api("GET", `/guilds/${g}`);
  ok(`Using server "${full.name}"`);

  // 1. Name, icon, safe defaults.
  const icon = await readFile(join(HERE, "icon.png"));
  await api("PATCH", `/guilds/${g}`, {
    name: SERVER_NAME,
    icon: `data:image/png;base64,${icon.toString("base64")}`,
    verification_level: Math.max(full.verification_level ?? 0, 2), // members need a verified email and 5+ minutes on Discord
    explicit_content_filter: 2, // scan media from everyone
    default_message_notifications: 1, // only @mentions, so members aren't spammed
  }, "Social Intel setup");
  ok(`Name set to "${SERVER_NAME}", icon uploaded, safety settings on`);

  // 2. Roles.
  const roles = await api("GET", `/guilds/${g}/roles`);
  const everyone = roles.find((r) => r.id === g);
  await api("PATCH", `/guilds/${g}/roles/${g}`, { permissions: String(EVERYONE_PERMS) });
  ok("@everyone permissions set (no @everyone pings, no admin powers)");
  const roleIds = {};
  for (const spec of ROLES) {
    const body = { name: spec.name, color: spec.color, hoist: spec.hoist, mentionable: spec.mentionable, permissions: String(spec.permissions) };
    const found = roles.find((r) => r.name.toLowerCase() === spec.name.toLowerCase() && !r.managed);
    try {
      const role = found ? await api("PATCH", `/guilds/${g}/roles/${found.id}`, body) : await api("POST", `/guilds/${g}/roles`, body);
      roleIds[spec.key] = role.id;
      ok(`${found ? "Updated" : "Created"} role ${spec.name}`);
    } catch (e) {
      if (found) { roleIds[spec.key] = found.id; warn(`Couldn't update role ${spec.name} (it's above the bot). Left as is.`); } else throw e;
    }
  }
  // Order: Owner highest ... Giveaway Winner lowest, all just above @everyone and below the bot.
  try {
    const n = ROLES.length;
    await api("PATCH", `/guilds/${g}/roles`, ROLES.map((r, i) => ({ id: roleIds[r.key], position: n - i })));
    ok("Roles put in order");
  } catch { warn("Couldn't reorder roles. You can drag them in Server Settings → Roles."); }

  // Give the server owner the Owner role.
  try {
    await api("PUT", `/guilds/${g}/members/${full.owner_id}/roles/${roleIds.owner}`, undefined, "Server owner");
    ok("Gave you (the server owner) the Owner role");
  } catch { warn("Couldn't give you the Owner role. Add it in Server Settings → Members."); }

  // 3. Categories and channels.
  let channels = await api("GET", `/guilds/${g}/channels`);
  const used = new Set();
  const channelIds = {};
  let position = 0;
  for (const cat of CATEGORIES) {
    const catOverwrites = overwritesFor({ kind: "chat" }, cat, everyone.id, roleIds);
    const foundCat = findChannel(channels, cat, 4, used);
    const catBody = { name: cat.name, type: 4, position: position++, permission_overwrites: catOverwrites };
    const catCh = foundCat ? await api("PATCH", `/channels/${foundCat.id}`, catBody) : await api("POST", `/guilds/${g}/channels`, catBody);
    used.add(catCh.id);
    ok(`${foundCat ? "Updated" : "Created"} category ${cat.name}`);
    for (const ch of cat.channels) {
      const type = ch.type === "voice" ? 2 : 0;
      const found = findChannel(channels, ch, type, used) ?? (ch.announcement ? findChannel(channels, ch, 5, used) : undefined);
      const body = {
        name: ch.name,
        parent_id: catCh.id,
        position: position++,
        permission_overwrites: overwritesFor(ch, cat, everyone.id, roleIds),
        ...(type === 0 ? { topic: ch.topic ?? "", rate_limit_per_user: ch.slowmode ?? 0 } : {}),
      };
      const created = found ? await api("PATCH", `/channels/${found.id}`, body) : await api("POST", `/guilds/${g}/channels`, { ...body, type });
      used.add(created.id);
      channelIds[ch.key] = created.id;
      ok(`${found ? "Updated" : "Created"} ${type === 2 ? "voice channel" : "channel"} ${ch.name}`);
    }
  }

  // Remove Discord's empty starter categories ("Text Channels", "Voice Channels").
  channels = await api("GET", `/guilds/${g}/channels`);
  for (const c of channels) {
    if (c.type === 4 && !used.has(c.id) && STARTER_CATEGORIES.includes(c.name.toLowerCase()) && !channels.some((x) => x.parent_id === c.id)) {
      await api("DELETE", `/channels/${c.id}`, undefined, "Empty starter category");
      ok(`Removed empty starter category "${c.name}"`);
    }
  }

  // 4. Community features (announcement channel, rules channel). Optional.
  try {
    await api("PATCH", `/guilds/${g}`, {
      features: [...new Set([...(full.features ?? []), "COMMUNITY"])],
      rules_channel_id: channelIds.rules,
      public_updates_channel_id: channelIds.modlog,
      system_channel_id: channelIds.general,
    });
    ok("Community features turned on (rules channel and announcements)");
    try {
      await api("PATCH", `/channels/${channelIds.announcements}`, { type: 5 });
      ok("#announcements is now an announcement channel (people can Follow it)");
    } catch { /* already one, or not allowed: fine */ }
  } catch {
    await api("PATCH", `/guilds/${g}`, { system_channel_id: channelIds.general }).catch(() => {});
    warn("Couldn't turn on Community features. Everything still works; you can turn it on later in Server Settings → Enable Community.");
  }

  // 5. Posts. Edits the bot's earlier posts in place; removes leftovers.
  for (const [key, messages] of Object.entries(POSTS)) {
    const cid = channelIds[key];
    if (!cid) continue;
    const history = await api("GET", `/channels/${cid}/messages?limit=50`);
    const mine = history.filter((m) => m.author?.id === me.id).sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    for (let i = 0; i < messages.length; i++) {
      const body = renderMessage(messages[i], channelIds, roleIds);
      const msg = mine[i] ? await api("PATCH", `/channels/${cid}/messages/${mine[i].id}`, body) : await api("POST", `/channels/${cid}/messages`, body);
      if (messages[i].pin && !msg.pinned) await api("PUT", `/channels/${cid}/pins/${msg.id}`).catch(() => {});
    }
    for (const extra of mine.slice(messages.length)) await api("DELETE", `/channels/${cid}/messages/${extra.id}`).catch(() => {});
    ok(`Posts in ${key} are up to date`);
  }

  // 6. A permanent invite link to share.
  let inviteUrl = "";
  try {
    const inv = await api("POST", `/channels/${channelIds.welcome}/invites`, { max_age: 0, max_uses: 0, unique: false });
    inviteUrl = `https://discord.gg/${inv.code}`;
  } catch { warn("Couldn't make an invite link. Make one by right-clicking #welcome → Invite People."); }

  // 7. The bot leaves, so no admin bot sits in the server.
  if (!args.has("--keep-bot")) {
    await api("DELETE", `/users/@me/guilds/${g}`).catch(() => warn("The bot couldn't leave. Kick it in Server Settings → Members."));
    ok("The setup bot left the server (its posts stay)");
  }

  log("\nAll done! 🎉");
  if (inviteUrl) log(`\nYour invite link (never expires):\n  ${inviteUrl}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(`\n✗ ${e.message}\n`); process.exit(1); });
}
