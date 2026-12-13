// Builds a new installer that the installed app will offer as an update.
//  1. bumps the patch version in apps/desktop/package.json (skip with --no-bump)
//  2. makes sure apps/desktop/.env.local tells the app where installers live (MAIN_VITE_RELEASE_DIR)
//  3. builds apps/desktop/release/<version>/SocialIntel-Setup-<version>.exe
// Run from the repo folder on Windows:  node scripts/release-desktop.mjs
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const isWin = process.platform === "win32";
const pkgPath = "apps/desktop/package.json";
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
if (!process.argv.includes("--no-bump")) {
  const [a, b, c] = pkg.version.split(".").map(Number);
  pkg.version = `${a}.${b}.${c + 1}`;
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
}

const envPath = "apps/desktop/.env.local";
if (!existsSync(envPath)) throw new Error("apps/desktop/.env.local is missing. Run: node scripts/setup-desktop-env.mjs");
const env = readFileSync(envPath, "utf8");
if (!/^MAIN_VITE_RELEASE_DIR=/m.test(env)) {
  writeFileSync(envPath, `${env.replace(/\n?$/, "\n")}MAIN_VITE_RELEASE_DIR=${resolve("apps/desktop/release").replaceAll("\\", "/")}\n`);
}

console.log(`Building Social Intel ${pkg.version}…`);
execFileSync(isWin ? "pnpm.cmd" : "pnpm", ["dist:win"], { stdio: "inherit", shell: isWin });
console.log(`\nDone: apps/desktop/release/${pkg.version}/SocialIntel-Setup-${pkg.version}.exe`);
console.log("The installed app will show \"Version " + pkg.version + " is ready\" within an hour, or when you next open it.");
