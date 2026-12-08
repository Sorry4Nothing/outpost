import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { abgleichen, type Person, personenSpeicher } from "../src/personen.ts";

const wer = (id: string, entwickler = false): Person => ({ id, name: `Name ${id}`, ceviName: null, entwickler });
const mit = (inhalt: unknown, status = 200) => async () => new Response(JSON.stringify(inhalt), { status });
const URL_CEVI = "https://cevi.example.invalid";

describe("Personen auf dem Koffer", () => {
  it("behält Personen und Abdrücke über einen Neustart", () => {
    const ordner = mkdtempSync(join(tmpdir(), "outpost-"));
    const datei = join(ordner, "personen.db");
    const erster = personenSpeicher(datei);
    erster.abgleichen([wer("a", true)]);
    erster.fingerSpeichern("a");
    expect(personenSpeicher(datei).finden("a")).toMatchObject({ entwickler: true, finger: true });
    // Windows löscht offene Dateien nicht
    try {
      rmSync(ordner, { recursive: true, force: true });
    } catch {
      // bleibt im Temp-Ordner liegen
    }
  });

  it("behält Fehlende nur mit Abdruck, und nie als Entwickler", () => {
    const s = personenSpeicher();
    s.abgleichen([wer("chefin", true), wer("alt", true), wer("weg"), wer("bleibt")]);
    s.fingerSpeichern("alt");
    s.fingerSpeichern("bleibt");
    s.abgleichen([wer("chefin", true), { ...wer("neu"), ceviName: "Neu" }]);
    expect(s.alle().map((p) => p.id)).toEqual(["chefin", "alt", "bleibt", "neu"]);
    expect(s.finden("alt")).toMatchObject({ entwickler: false, finger: true });
  });

  it("holt die Liste mit dem Geräte-Schlüssel und ohne Weiterleitung", async () => {
    const s = personenSpeicher();
    const aufrufe: [string, RequestInit][] = [];
    const holen = async (ziel: unknown, o?: RequestInit) => {
      aufrufe.push([String(ziel), o!]);
      return mit({ stand: "2027-07-01T10:00:00Z", personen: [wer("a", true)] })();
    };
    expect(await abgleichen(s, URL_CEVI, "geheim", holen)).toBe(1);
    expect(aufrufe[0][0]).toBe(`${URL_CEVI}/api/v1/koffer/personen`);
    expect(aufrufe[0][1]).toMatchObject({ headers: { Authorization: "Bearer geheim" }, redirect: "error" });
  });

  it.each([
    ["ohne https", "http://cevi.example.invalid", mit({ personen: [wer("a", true)] })],
    ["mit Fehlerstatus", URL_CEVI, mit({}, 401)],
    ["mit leerer Liste", URL_CEVI, mit({ personen: [] })],
    ["ohne Entwickler", URL_CEVI, mit({ personen: [wer("a")] })],
    ["mit falschen Feldern", URL_CEVI, mit({ personen: [{ id: "a", entwickler: true }] })],
  ])("lässt den Stand %s unverändert", async (_, url, holen) => {
    const s = personenSpeicher();
    s.abgleichen([wer("chefin", true)]);
    await expect(abgleichen(s, url, "geheim", holen)).rejects.toThrow();
    expect(s.alle()).toEqual([{ ...wer("chefin", true), finger: false }]);
  });
});
