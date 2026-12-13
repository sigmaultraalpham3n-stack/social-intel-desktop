// Writes apps/desktop/.env.local with the Supabase project URL and publishable (public) key, read from the
// linked project with the Supabase CLI. The file is git-ignored. Re-run after rotating keys, then rebuild.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const isWin = process.platform === "win32";
const ref = readFileSync("supabase/.temp/project-ref", "utf8").trim();
const out = execFileSync(isWin ? "pnpm.cmd" : "pnpm", ["exec", "supabase", "projects", "api-keys", "--project-ref", ref, "--output", "json"], {
  encoding: "utf8",
  shell: isWin,
});
const keys = JSON.parse(out.slice(out.indexOf("[")));
const pick = keys.find((k) => k.type === "publishable") ?? keys.find((k) => k.name === "anon");
if (!pick?.api_key) throw new Error("No publishable or anon key found for the project.");
writeFileSync(
  "apps/desktop/.env.local",
  `MAIN_VITE_SUPABASE_URL=https://${ref}.supabase.co\nMAIN_VITE_SUPABASE_PUBLISHABLE_KEY=${pick.api_key}\nMAIN_VITE_RELEASE_DIR=${resolve("apps/desktop/release").replaceAll("\\", "/")}\n`,
);
console.log(`Desktop app configured for project ${ref} (${pick.type ?? pick.name} key). Rebuild the app to apply.`);
