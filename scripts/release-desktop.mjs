// Builds the Windows installer on this PC: apps/desktop/release/<version>/SocialIntel-Setup-<version>.exe
// Public releases are normally built by GitHub Actions ("Release" workflow) and published on the download page;
// use this to test a build locally. The version comes from apps/desktop/package.json as committed.
// Run from the repo folder on Windows:  node scripts/release-desktop.mjs
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const isWin = process.platform === "win32";
const pkg = JSON.parse(readFileSync("apps/desktop/package.json", "utf8"));

const envPath = "apps/desktop/.env.local";
if (!existsSync(envPath)) throw new Error("apps/desktop/.env.local is missing. Run: node scripts/setup-desktop-env.mjs");
// Older setups wrote a local folder path (with the Windows user name) into the app. Public builds must not carry it.
const env = readFileSync(envPath, "utf8");
if (/^MAIN_VITE_RELEASE_DIR=/m.test(env)) writeFileSync(envPath, env.replace(/^MAIN_VITE_RELEASE_DIR=.*\n?/m, ""));

console.log(`Building Social Intel ${pkg.version}…`);
execFileSync(isWin ? "pnpm.cmd" : "pnpm", ["dist:win"], { stdio: "inherit", shell: isWin });
console.log(`\nDone: apps/desktop/release/${pkg.version}/SocialIntel-Setup-${pkg.version}.exe`);
