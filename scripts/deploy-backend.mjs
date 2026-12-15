// Deploys the backend to the linked Supabase project. Run from the repo root on Windows:
//   node scripts/deploy-backend.mjs
// Steps: build Edge Function bundles -> push DB migrations -> rotate the scheduler secret
// (Edge Function secret + Vault, never printed) -> deploy functions.
// Requires `supabase login` and `supabase link` to have been run once.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FUNCTIONS = ["collect-youtube", "collect-twitch", "collect-own", "collect-tracked", "collect-highlights", "tiktok-oauth", "manage-viewer", "send-feedback", "request-access", "vip-webhook"];
const FUNCTIONS = ["collect-youtube", "collect-twitch", "collect-own", "collect-tracked", "collect-highlights", "tiktok-oauth", "google-oauth", "manage-viewer", "send-feedback", "request-access"];
const isWin = process.platform === "win32";
const pnpm = isWin ? "pnpm.cmd" : "pnpm";

function run(args, { quiet = false } = {}) {
  console.log(`\n> supabase ${args.filter((a) => !a.includes("=")).join(" ")}`);
  execFileSync(pnpm, ["exec", "supabase", ...args], { stdio: quiet ? ["ignore", "ignore", "inherit"] : "inherit", shell: isWin });
}

const refFile = "supabase/.temp/project-ref";
if (!existsSync(refFile)) {
  console.error("Project not linked. Run: pnpm.cmd exec supabase link --project-ref <ref>");
  process.exit(1);
}
const ref = readFileSync(refFile, "utf8").trim();
if (!/^[a-z0-9]{20}$/.test(ref)) throw new Error("Unexpected project ref format");

console.log("Building Edge Function bundles...");
execFileSync("node", ["backend/edge/build.mjs"], { stdio: "inherit" });

// --include-all: work from different machines can land migrations slightly out of number order.
run(["db", "push", "--remote", "--include-all", "--yes"]);

// Scheduler secret: random, written to temp files only, deleted right after use.
const secret = randomBytes(32).toString("hex");
const dir = mkdtempSync(join(tmpdir(), "sid-deploy-"));
try {
  const envFile = join(dir, "secrets.env");
  writeFileSync(envFile, `CRON_SECRET=${secret}\n`, { mode: 0o600 });
  run(["secrets", "set", "--env-file", envFile, "--yes"], { quiet: true });

  const sqlFile = join(dir, "vault.sql");
  const upsert = (name, value) => `
    do $$ begin
      if exists (select 1 from vault.secrets where name = '${name}') then
        perform vault.update_secret((select id from vault.secrets where name = '${name}'), '${value}');
      else
        perform vault.create_secret('${value}', '${name}');
      end if;
    end $$;`;
  writeFileSync(sqlFile, upsert("project_url", `https://${ref}.supabase.co`) + upsert("cron_secret", secret), { mode: 0o600 });
  run(["db", "query", "--remote", "--yes", "--file", sqlFile], { quiet: true });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log("Scheduler secret rotated (stored in Edge Function secrets and Vault; not shown).");

for (const fn of FUNCTIONS) run(["functions", "deploy", fn, "--no-verify-jwt", "--use-api", "--yes"]);
console.log("\nBackend deployed.");
