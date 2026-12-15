// Bundles each function entry into supabase/functions/<name>/bundle.js (generated; not committed).
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const functions = ["collect-youtube", "collect-twitch", "collect-own", "collect-tracked", "collect-highlights", "tiktok-oauth", "manage-viewer", "send-feedback", "request-access", "vip-webhook"];
const functions = ["collect-youtube", "collect-twitch", "collect-own", "collect-tracked", "collect-highlights", "tiktok-oauth", "google-oauth", "manage-viewer", "send-feedback", "request-access"];

for (const name of functions) {
  const outdir = join(root, "supabase/functions", name);
  mkdirSync(outdir, { recursive: true });
  await build({
    entryPoints: [join(root, "backend/edge/src", `${name}.ts`)],
    outfile: join(outdir, "bundle.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    legalComments: "none",
    logLevel: "warning",
  });
  writeFileSync(join(outdir, "index.ts"), `// Generated entry: see backend/edge/src/${name}.ts\nimport "./bundle.js";\n`);
  console.log(`built ${name}`);
}
