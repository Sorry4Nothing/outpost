// Jedes Bild, das das Skript anfordert, muss es geben (fehlt eines, bleibt der Start schwarz)
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { describe, expect, it } from "vitest";

const datei = (name) => fileURLToPath(new URL(`outpost/${name}`, import.meta.url));
const skript = readFileSync(datei("outpost.script"), "utf8");

describe("Startanimation", () => {
  it.each([
    ["intro", 60],
    ["loop", 72],
    ["sweep0", 27],
    ["sweep1", 27],
    ["sweep2", 27],
    ["sweep3", 27],
    ["outro", 108],
  ])("%s hat %i Bilder", (name, anzahl) => {
    for (let i = 0; i < anzahl; i++) {
      expect(existsSync(datei(`${name}-${String(i).padStart(3, "0")}.png`)), `${name} ${i}`).toBe(true);
    }
  });

  it("hat die Bilder für das Passphrase-Feld", () => {
    for (const [, bild] of skript.matchAll(/Image\("([a-z-]+\.png)"\)/g)) expect(existsSync(datei(bild)), bild).toBe(true);
  });
});
