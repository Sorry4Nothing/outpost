// Der Faktor aus der Auflösung; braucht eine POSIX-Shell
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const skript = fileURLToPath(new URL("kiosk-start.sh", import.meta.url)).replaceAll("\\", "/");
const ordner = mkdtempSync(join(tmpdir(), "outpost-drm-"));
const anschluss = join(ordner, "card0-Virtual-1");
mkdirSync(anschluss);
afterAll(() => rmSync(ordner, { recursive: true, force: true }));

function faktor(aufloesung, { status = "connected", fest = "" } = {}) {
  writeFileSync(join(anschluss, "status"), `${status}\n`);
  writeFileSync(join(anschluss, "modes"), `${aufloesung}\n640x480\n`);
  const env = { ...process.env, OUTPOST_DRM: ordner.replaceAll("\\", "/"), OUTPOST_SKALIERUNG: fest };
  return execFileSync("sh", [skript, "--faktor"], { env, encoding: "utf8" }).trim();
}

describe.skipIf(spawnSync("sh", ["-c", "true"]).status !== 0)("Skalierung des Kiosks", () => {
  it.each([
    ["2880x1800", "2"],
    ["1440x900", "1"],
    ["1920x1080", "1.2"],
    ["1280x800", "0.8888"],
    ["1024x768", "0.7111"],
  ])("%s gibt %s", (aufloesung, erwartet) => {
    expect(faktor(aufloesung)).toBe(erwartet);
    // Nie weniger als 1440×900 CSS-Pixel
    const [b, h] = aufloesung.split("x").map(Number);
    expect(Math.min(b / Number(erwartet) / 1440, h / Number(erwartet) / 900)).toBeGreaterThanOrEqual(1);
  });

  it("nimmt die Vorgabe aus kiosk.env", () => expect(faktor("1280x800", { fest: "1.5" })).toBe("1.5"));
  it("rät ohne Bildschirm nichts", () => expect(faktor("1280x800", { status: "disconnected" })).toBe(""));
});
