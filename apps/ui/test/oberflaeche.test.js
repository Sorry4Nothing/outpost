// Prüft die Regeln, die ohne Browser prüfbar sind: Rechte, offline, CSP, vorhandene Symbole
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { darf } from "../js/rechte.js";

const wurzel = fileURLToPath(new URL("..", import.meta.url));
const quellen = readdirSync(wurzel, { recursive: true })
  .map((p) => p.replaceAll("\\", "/"))
  .filter((p) => /\.(html|css|js)$/.test(p) && !p.startsWith("test/"))
  .map((p) => [p, readFileSync(`${wurzel}/${p}`, "utf8")]);

describe("Rechte", () => {
  it("zeigt nur, was der Server erlaubt", () => {
    const person = { rechte: ["koffer.zugang"] };
    expect(darf(person, "koffer.zugang")).toBe(true);
    expect(darf(person, "gesundheit.lesen")).toBe(false);
    expect(darf(null, "koffer.zugang")).toBe(false);
    expect(darf({}, "koffer.zugang")).toBe(false);
  });
});

describe("Offline und CSP", () => {
  it.each(quellen)("%s", (_pfad, text) => {
    // Erlaubt ist nur die Namensraum-Kennung von SVG
    expect(text.replaceAll("http://www.w3.org/2000/svg", "")).not.toMatch(/https?:\/\//);
    expect(text).not.toMatch(/\sstyle=|<style|\.innerHTML|insertAdjacentHTML|setAttribute\("style"/);
    expect(text).not.toMatch(/<script(?![^>]*\ssrc=)/);
  });

  it("verwendet nur Symbole, die es im Sprite gibt", () => {
    const sprite = readFileSync(`${wurzel}/symbole.svg`, "utf8");
    const namen = quellen.flatMap(([, text]) =>
      [...text.matchAll(/(?:symbolName: |symbol\()"([a-z-]+)"/g)].map((m) => m[1]),
    );
    expect(namen.length).toBeGreaterThan(5);
    for (const name of namen) expect(sprite, name).toContain(`id="${name}"`);
  });
});
