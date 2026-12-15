// Connects the update rollout to the download page: stores a GitHub token as the Edge Function secret
// GITHUB_RELEASES_TOKEN, so the sync-releases function can make a version "latest" when it's out for everyone (and
// hold it back otherwise). The token is typed (or pasted) here, never shown, never written to a file you keep.
// Token: GitHub > Settings > Developer settings > Fine-grained tokens > Generate new token,
//   Repository access: Only select repositories > sigmaultraalpham3n-stack/trendscope
//   Permissions > Repository permissions > Contents: Read and write.
// Run from the repo folder on Windows:  node scripts/set-release-token.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stdin, stdout } from "node:process";

const isWin = process.platform === "win32";
const pnpm = isWin ? "pnpm.cmd" : "pnpm";

function askHidden(question) {
  return new Promise((resolve) => {
    stdout.write(question);
    let value = "";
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
          resolve(value.trim());
          return;
        }
        if (ch === "\u0003") process.exit(1); // Ctrl+C
        if (ch === "\u0008" || ch === "\u007f") value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

const token = await askHidden("Paste the GitHub token (right-click to paste; nothing shows), then press Enter: ");
if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) {
  console.error("That doesn't look like a GitHub token (it should start with github_pat_). Nothing was saved.");
  process.exit(1);
}
const dir = mkdtempSync(join(tmpdir(), "sid-token-"));
try {
  const envFile = join(dir, "secrets.env");
  writeFileSync(envFile, `GITHUB_RELEASES_TOKEN=${token}\n`, { mode: 0o600 });
  execFileSync(pnpm, ["exec", "supabase", "secrets", "set", "--env-file", envFile, "--yes"], { stdio: ["ignore", "ignore", "inherit"], shell: isWin });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log("Saved. The download page now follows the Updates page (checked every 10 minutes, or press Sync download page).");
