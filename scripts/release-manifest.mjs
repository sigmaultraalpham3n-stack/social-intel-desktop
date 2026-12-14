// Writes latest.json next to a built installer, for the in-app updater (apps/desktop/src/main/updater.ts):
//   { "version": "0.2.0", "file": "SocialIntel-Setup-0.2.0.exe", "sha512": "<base64>", "size": <bytes> }
// Usage: node scripts/release-manifest.mjs <release folder>   (run by the Release workflow)
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: node scripts/release-manifest.mjs <release folder>");
const { version } = JSON.parse(readFileSync("apps/desktop/package.json", "utf8"));
const file = `SocialIntel-Setup-${version}.exe`;
const bytes = readFileSync(join(dir, file));
const manifest = { version, file, sha512: createHash("sha512").update(bytes).digest("base64"), size: bytes.length };
writeFileSync(join(dir, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`latest.json: ${file}, ${bytes.length} bytes`);
