// Renders the app icon from the SVG sources in apps/desktop/build/icon-src/ into:
//   apps/desktop/build/icon.png   1024 px (electron-builder + window/notification icon)
//   apps/desktop/build/icon.ico   16-256 px (exe, installer, desktop shortcut, taskbar)
//   apps/desktop/build/tray.ico   16-48 px (system tray)
//   apps/desktop/build/icon-preview.png   preview sheet (not shipped)
// Small sizes use a simplified drawing so they stay sharp. The outputs are committed, so this only runs when
// the design changes. It needs Playwright's Chromium (present in Claude's cloud sessions, not a repo dependency).
// Run from the repo folder:  node scripts/render-icons.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const dir = "apps/desktop/build";
const svg = (name) => readFileSync(join(dir, "icon-src", name), "utf8");
const SOURCES = { large: svg("icon.svg"), small: svg("icon-small.svg"), tray: svg("tray.svg") };

const browser = await chromium.launch();
const page = await browser.newPage();

/** Renders an SVG to a transparent PNG of size×size pixels. */
async function render(source, size) {
  const inner = source.replace(/<svg ([^>]*?)width="\d+" height="\d+"/, `<svg $1width="${size}" height="${size}"`);
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${inner}</body></html>`);
  return page.locator("svg").screenshot({ omitBackground: true });
}

/** Packs PNG images into one .ico file (PNG-compressed entries, supported since Windows Vista). */
function ico(entries) {
  const header = Buffer.alloc(6 + 16 * entries.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = header.length;
  entries.forEach(({ size, png }, i) => {
    const o = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, o);
    header.writeUInt8(size >= 256 ? 0 : size, o + 1);
    header.writeUInt16LE(1, o + 4);
    header.writeUInt16LE(32, o + 6);
    header.writeUInt32LE(png.length, o + 8);
    header.writeUInt32LE(offset, o + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...entries.map((e) => e.png)]);
}

const appSizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
const appEntries = [];
for (const size of appSizes) appEntries.push({ size, png: await render(size <= 40 ? SOURCES.small : SOURCES.large, size) });
writeFileSync(join(dir, "icon.ico"), ico(appEntries));

const trayEntries = [];
for (const size of [16, 20, 24, 32, 40, 48]) trayEntries.push({ size, png: await render(SOURCES.tray, size) });
writeFileSync(join(dir, "tray.ico"), ico(trayEntries));

writeFileSync(join(dir, "icon.png"), await render(SOURCES.large, 1024));

// Preview sheet: the big icon, then every shipped size on dark and light backgrounds.
const tile = (png, size) => `<img src="data:image/png;base64,${png.toString("base64")}" width="${size}" height="${size}" style="image-rendering:pixelated">`;
const row = (bg, fg) => `<div style="display:flex;gap:24px;align-items:flex-end;padding:22px 26px;background:${bg};border-radius:18px;color:${fg}">
  ${appEntries.filter((e) => e.size <= 128).map((e) => `<div style="text-align:center">${tile(e.png, e.size)}<div style="font:12px Segoe UI,Arial;opacity:.6;margin-top:6px">${e.size}</div></div>`).join("")}
  <div style="width:1px;align-self:stretch;background:${fg};opacity:.15"></div>
  <div style="text-align:center">${tile(trayEntries[0].png, 16)}<div style="font:12px Segoe UI,Arial;opacity:.6;margin-top:6px">tray</div></div>
</div>`;
const big = await render(SOURCES.large, 420);
await page.setViewportSize({ width: 1500, height: 560 });
await page.setContent(`<html><body style="margin:0;background:#0b0c10;font-family:Segoe UI,Arial">
  <div id="sheet" style="display:flex;gap:40px;align-items:center;padding:48px;width:fit-content">
    <img src="data:image/png;base64,${big.toString("base64")}" width="420" height="420">
    <div style="display:flex;flex-direction:column;gap:22px">
      <div style="color:#eceef2;font-size:30px;font-weight:600">Social Intel</div>
      ${row("#16171c", "#eceef2")}
      ${row("#eef0f4", "#16171c")}
    </div>
  </div></body></html>`);
writeFileSync(join(dir, "icon-preview.png"), await page.locator("#sheet").screenshot());

await browser.close();
console.log("Wrote icon.png, icon.ico, tray.ico and icon-preview.png in", dir);
