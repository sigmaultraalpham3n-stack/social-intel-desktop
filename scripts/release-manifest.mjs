// Writes latest.json next to a built installer, for the in-app updater (apps/desktop/src/main/updater.ts):
//   { "version": "0.2.1", "file": "SocialIntel-Setup-0.2.1.exe", "sha512": "<base64>", "size": <bytes> }
// "file" keeps the app's old name on purpose: copies still on 0.2.0 ("Social Intel") only accept that name. The
// Release workflow uploads Trendscope-Setup-<v>.exe and SocialIntel-Setup-<v>.exe as identical copies, so the
// checksum fits both, and 0.2.1+ accepts either name.
// Usage: node scripts/release-manifest.mjs <release folder>   (run by the Release workflow)
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: node scripts/release-manifest.mjs <release folder>");
const { version } = JSON.parse(readFileSync("apps/desktop/package.json", "utf8"));
const file = `SocialIntel-Setup-${version}.exe`;
const bytes = readFileSync(join(dir, `Trendscope-Setup-${version}.exe`));
if (!readFileSync(join(dir, file)).equals(bytes)) throw new Error(`${file} must be an exact copy of Trendscope-Setup-${version}.exe`);
const manifest = { version, file, sha512: createHash("sha512").update(bytes).digest("base64"), size: bytes.length };
writeFileSync(join(dir, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`latest.json: ${file}, ${bytes.length} bytes`);
