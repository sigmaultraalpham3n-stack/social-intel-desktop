// Owner account recovery: gets Jackson back into the OWNER login if he's locked out (forgot the password, lost the
// email). Runs on his PC through the Supabase CLI that is already logged in and linked (the same setup
// deploy-backend.mjs uses), so only someone with his Supabase account can use it. There is deliberately no backdoor
// in the app itself: with 100 people using the app, a hidden login there would be a way in for anyone who finds it.
//
// What it does: finds the owner account (app.owner, not an email, so it works even if the email is wrong), sets a new
// password, makes sure the account isn't blocked, signs it out everywhere else (unless --keep-sessions), optionally
// changes its email (--email), and writes "Owner account recovered" to the admin log. Nothing else changes.
//
// Run from the repo folder on Windows (PowerShell):
//   cd C:\Users\Katie\Claude\social-intel-desktop
//   node scripts/owner-recovery.mjs                 type a new password (hidden, twice)
//   node scripts/owner-recovery.mjs --generate      make a strong one-time password and show it once
//   node scripts/owner-recovery.mjs --generate --email you@example.com   also change the owner email
// After signing in with a generated password, run it again without --generate to pick your own.
import { execFileSync } from "node:child_process";
import { randomBytes, randomInt } from "node:crypto";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { argv, stdin, stdout } from "node:process";

const isWin = process.platform === "win32";
const pnpm = isWin ? "pnpm.cmd" : "pnpm";
const args = argv.slice(2);
const has = (f) => args.includes(f);
const value = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };

/** Pure, exported for tests: a strong password without look-alike characters (I l 1 O 0). */
export function generatePassword(length = 20) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  return Array.from({ length }, () => chars[randomInt(chars.length)]).join("");
}

/** Pure, exported for tests: why a password or email can't be used, or null. */
export function passwordProblem(p) {
  if (typeof p !== "string" || p.length < 10) return "Use at least 10 characters.";
  if (p.length > 72) return "Use at most 72 characters.";
  if ([...p].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return "Use letters, numbers and symbols only.";
  return null;
}
export function emailProblem(e) {
  return /^[^\s@'"\\$]{1,64}@[^\s@'"\\$]{1,255}\.[^\s@'"\\$]{2,}$/.test(e ?? "") ? null : "That doesn't look like an email address.";
}

/** Pure, exported for tests: the SQL run against the linked project. Values go in random dollar-quoted strings. */
export function recoverySql({ password, email = null, keepSessions = false, tag = randomBytes(8).toString("hex") }) {
  const q = (v) => {
    const t = `$r${tag}$`;
    if (v.includes(t)) throw new Error("value contains the quote tag");
    return `${t}${v}${t}`;
  };
  return `
do $recovery$
declare
  v_owner uuid := (select user_id from app.owner limit 1);
begin
  if v_owner is null then
    raise exception 'No owner account found (app.owner is empty).';
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(${q(password)}, extensions.gen_salt('bf', 10)),
         banned_until = null,
         email_confirmed_at = coalesce(email_confirmed_at, now()),${email ? `
         email = ${q(email)},` : ""}
         updated_at = now()
   where id = v_owner;${email ? `
  update auth.identities
     set identity_data = jsonb_set(identity_data, '{email}', to_jsonb(${q(email)}::text)), updated_at = now()
   where user_id = v_owner and provider = 'email';` : ""}${keepSessions ? "" : `
  delete from auth.sessions where user_id = v_owner;
  delete from auth.refresh_tokens where user_id = v_owner::text;`}
  perform app.log_admin(null, v_owner, 'owner_recovery',
    jsonb_build_object('emailChanged', ${email ? "true" : "false"}, 'signedOutEverywhere', ${keepSessions ? "false" : "true"}));
end;
$recovery$;
`;
}

function askHidden(question) {
  return new Promise((resolve) => {
    stdout.write(question);
    let v = "";
    stdin.setRawMode?.(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode?.(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          resolve(v);
          return;
        }
        if (ch === "\u0003") process.exit(1); // Ctrl+C
        if (ch === "\u0008" || ch === "\u007f") v = v.slice(0, -1);
        else v += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  if (has("--help") || has("-h")) {
    console.log("node scripts/owner-recovery.mjs [--generate] [--email new@example.com] [--keep-sessions]");
    return;
  }
  if (!existsSync("supabase/.temp/project-ref")) {
    console.error("This folder isn't linked to the Supabase project yet. Run these first, then try again:");
    console.error("  pnpm.cmd exec supabase login");
    console.error("  pnpm.cmd exec supabase link --project-ref <your project ref>");
    process.exit(1);
  }
  const email = value("--email") ?? null;
  if (email && emailProblem(email)) { console.error(emailProblem(email)); process.exit(1); }

  let password;
  if (has("--generate")) {
    password = generatePassword();
  } else {
    password = await askHidden("New owner password (nothing shows while you type), then Enter: ");
    const problem = passwordProblem(password);
    if (problem) { console.error(`${problem} Nothing was changed.`); process.exit(1); }
    if ((await askHidden("Type it again: ")) !== password) { console.error("Those didn't match. Nothing was changed."); process.exit(1); }
  }

  const dir = mkdtempSync(join(tmpdir(), "sid-recovery-"));
  try {
    const file = join(dir, "recovery.sql");
    writeFileSync(file, recoverySql({ password, email, keepSessions: has("--keep-sessions") }), { mode: 0o600 });
    execFileSync(pnpm, ["exec", "supabase", "db", "query", "--remote", "--yes", "--file", file], { stdio: ["ignore", "ignore", "inherit"], shell: isWin });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  console.log("\nOwner account recovered.");
  if (email) console.log(`Sign in with: ${email}`);
  else console.log("Sign in with your owner email.");
  if (has("--generate")) {
    console.log(`One-time password: ${password}`);
    console.log("It isn't saved anywhere. After you sign in, run this again without --generate to choose your own.");
  } else {
    console.log("Sign in with the password you just typed.");
  }
  if (!has("--keep-sessions")) console.log("Every other place the owner account was signed in has been signed out.");
}

// Run only when started directly (tests import the pure functions).
if (argv[1] && import.meta.url === pathToFileURL(argv[1]).href) await main();
