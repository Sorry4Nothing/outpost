// Zeichnet die Bilder für das Passphrase-Feld der Startanimation (doppelte Auflösung des 1440×900-Rasters).
// Als Bild, damit im initramfs keine Schrift und kein Textmodul nötig ist.
// Aufruf: npm install --no-save playwright-core && node scripts/startbild-feld.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const pfad = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const schrift = (gewicht) =>
  `@font-face{font-family:B;font-weight:${gewicht};src:url(data:font/woff2;base64,${readFileSync(
    pfad(`apps/ui/schrift/barlow-latin-${gewicht}-normal.woff2`),
    "base64",
  )})}`;

const seite = (inhalt) => `<style>${schrift(400)}${schrift(600)}
  html,body{margin:0;background:transparent;font-family:B;color:#e8e8e6;text-align:center}
  #feld{width:560px;height:150px;position:relative}
  h1{margin:0;font-size:24px;font-weight:600;line-height:32px}
  .rahmen{position:absolute;left:40px;top:44px;width:476px;height:60px;border:2px solid #6e716c;border-radius:8px}
  p{position:absolute;margin:0;top:122px;width:100%;font-size:17px;color:#a2a49f}
  #punkt{width:14px;height:14px}
  #punkt div{width:12px;height:12px;margin:1px;border-radius:6px;background:#f2701d}</style>${inhalt}`;

const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({ viewport: { width: 600, height: 200 }, deviceScaleFactor: 2 });
for (const [name, inhalt] of [
  ["feld", '<div id="feld"><h1>Passphrase eingeben</h1><div class="rahmen"></div><p>Mit Enter bestätigen</p></div>'],
  ["punkt", '<div id="punkt"><div></div></div>'],
]) {
  await p.setContent(seite(inhalt));
  await p.evaluate(() => document.fonts.ready);
  await p.locator(`#${name}`).screenshot({ path: pfad(`deploy/plymouth/outpost/passwort-${name}.png`), omitBackground: true });
}
await browser.close();
