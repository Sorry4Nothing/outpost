import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { kartenquelle } from "../src/karten/kacheln.ts";
import {
  anzahl,
  type Gebiet,
  herunterladen,
  kachelX,
  kachelY,
  kacheln,
  ortFinden,
  pruefen,
  schaetzMegabyte,
  tmsZeile,
  umriss,
} from "../src/karten/herunterladen.ts";

// Bern, ein Ort mit bekannten Kachelnummern
const BERN: Gebiet = { lat: 46.9546, lon: 7.4207, radiusKm: 10, minzoom: 10, maxzoom: 16 };
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

let ordner = "";
beforeEach(() => {
  ordner = mkdtempSync(join(tmpdir(), "outpost-herunterladen-"));
});
afterEach(() => {
  try {
    rmSync(ordner, { recursive: true, force: true });
  } catch {
    // Windows: kartenquelle hält die Datei offen
  }
});
const ziel = () => join(ordner, "karte.mbtiles");
const ohnePause = { pauseMs: 0, wiederholenMs: 0 };
const bild = (status = 200, daten: Uint8Array = JPEG) => new Response(status === 200 ? Buffer.from(daten) : null, { status });

describe("Kachelnummern", () => {
  it("rechnet Länge und Breite in x und y um", () => {
    // Bern liegt in Zoom 12 auf 2132/1441, also in Zoom 14 auf 8529/5765 (x = (lon + 180) / 360 * 2^z)
    expect([kachelX(7.4207, 14), kachelY(46.9546, 14)]).toEqual([8529, 5765]);
    expect([kachelX(0, 1), kachelY(0, 1)]).toEqual([1, 1]);
    expect([kachelX(-180, 3), kachelY(85, 3)]).toEqual([0, 0]);
  });

  it("dreht die Zeile für MBTiles um", () => {
    expect(tmsZeile(14, 5762)).toBe(2 ** 14 - 1 - 5762);
    expect(tmsZeile(0, 0)).toBe(0);
  });

  it("gibt dem Gebiet etwa die Grösse von 2 x Radius", () => {
    const [west, sued, ost, nord] = umriss(BERN);
    expect((nord - sued) * 111.32).toBeCloseTo(20, 1);
    expect((ost - west) * 111.32 * Math.cos((BERN.lat * Math.PI) / 180)).toBeCloseTo(20, 1);
  });

  it("zählt die Kacheln wie es sie liefert, rund 3000 für 20 x 20 km in Zoom 10 bis 16", () => {
    const geliefert = [...kacheln(BERN)];
    expect(geliefert.length).toBe(anzahl(BERN));
    expect(anzahl(BERN)).toBeGreaterThan(2800);
    expect(anzahl(BERN)).toBeLessThan(3600);
    expect(new Set(geliefert.map(({ z, x, y }) => `${z}/${x}/${y}`)).size).toBe(geliefert.length);
    expect(schaetzMegabyte(anzahl(BERN))).toBeGreaterThan(60);
    expect(schaetzMegabyte(anzahl(BERN))).toBeLessThan(110);
  });

  it("braucht in Zoom 17 etwa das Vierfache von Zoom 16", () => {
    const nur = (z: number) => anzahl({ ...BERN, minzoom: z, maxzoom: z });
    expect(nur(17) / nur(16)).toBeGreaterThan(3.5);
    expect(nur(17) / nur(16)).toBeLessThan(4.5);
  });
});

describe("Prüfung", () => {
  it.each([
    { lat: 52, lon: 7 },
    { lon: 20 },
    { radiusKm: 0 },
    { radiusKm: 26 },
    { minzoom: 5 },
    { maxzoom: 18 },
    { minzoom: 12, maxzoom: 11 },
    { maxzoom: 10.5 },
    { lat: Number.NaN },
    // Zu viele Kacheln
    { radiusKm: 25, maxzoom: 17 },
  ])("weist %o ab", (abweichung) => {
    expect(() => pruefen({ ...BERN, ...abweichung })).toThrow();
  });

  it("lässt den Standard zu", () => {
    expect(() => pruefen(BERN)).not.toThrow();
  });
});

describe("Ortssuche", () => {
  const antwort = (daten: unknown, status = 200) => (async () => Response.json(daten, { status })) as typeof fetch;

  it("nimmt Breite und Länge der Antwort und codiert den Text", async () => {
    let adresse = "";
    const holen = (async (ziel: URL) => {
      adresse = String(ziel);
      return Response.json({ results: [{ attrs: { lat: 46.95, lon: 7.42 } }] });
    }) as unknown as typeof fetch;
    expect(await ortFinden("Bern & Umgebung\n&limit=99", holen)).toEqual({ lat: 46.95, lon: 7.42 });
    const suche = new URL(adresse).searchParams;
    expect(suche.get("searchText")).toBe("Bern & Umgebung &limit=99");
    expect(suche.get("limit")).toBe("1");
  });

  it("kürzt den Text und lehnt Leeres ab", async () => {
    let text = "";
    const holen = (async (ziel: URL) => {
      text = new URL(ziel).searchParams.get("searchText") ?? "";
      return Response.json({ results: [{ attrs: { lat: 46.95, lon: 7.42 } }] });
    }) as unknown as typeof fetch;
    await ortFinden("x".repeat(500), holen);
    expect(text.length).toBe(100);
    await expect(ortFinden("  \n ", holen)).rejects.toThrow("Kein Ort");
  });

  it("meldet einen unbekannten Ort und Fehler der Gegenstelle", async () => {
    await expect(ortFinden("Nirgendwo", antwort({ results: [] }))).rejects.toThrow("nicht gefunden");
    await expect(ortFinden("Bern", antwort({}, 500))).rejects.toThrow("500");
  });
});

describe("Herunterladen", () => {
  const klein: Gebiet = { ...BERN, radiusKm: 1, minzoom: 12, maxzoom: 13 };

  it("schreibt eine MBTiles-Datei, die kartenquelle liest, ohne Teildatei", async () => {
    const abgerufen: string[] = [];
    const holen = (async (url: string, optionen: RequestInit) => {
      abgerufen.push(url);
      // Nur ein generischer User-Agent, keine Personendaten
      expect(optionen.headers).toEqual({ "User-Agent": expect.stringMatching(/^Outpost-Karten\/1\.0/) });
      return bild();
    }) as unknown as typeof fetch;
    const stand: number[] = [];
    const r = await herunterladen(klein, { ziel: ziel(), holen, ...ohnePause, fortschritt: (n) => stand.push(n) });

    expect(r).toEqual({ kacheln: anzahl(klein), fehlend: 0 });
    expect(abgerufen.length).toBe(anzahl(klein));
    expect(abgerufen[0]).toMatch(/^https:\/\/wmts\.geo\.admin\.ch\/.+\/3857\/12\/\d+\/\d+\.jpeg$/);
    expect(stand.at(-1)).toBe(anzahl(klein));
    expect(existsSync(`${ziel()}.part`)).toBe(false);

    const db = new DatabaseSync(ziel(), { readOnly: true });
    expect(db.prepare("PRAGMA journal_mode").get()).toEqual({ journal_mode: "delete" });
    const meta = Object.fromEntries(db.prepare("SELECT name, value FROM metadata").all().map((m) => [m.name, m.value]));
    expect(meta).toMatchObject({ format: "jpg", minzoom: "12", maxzoom: "13", attribution: "© swisstopo" });
    db.close();

    // Und der Server liest sie: Kachel oben links des Gebiets, Zeile von oben gezählt
    const quelle = kartenquelle(ziel());
    expect(quelle.art).toBe("swisstopo");
    const erste = [...kacheln(klein)][0];
    expect(quelle.kachel(erste.z, erste.x, erste.y)).toEqual({ daten: JPEG, typ: "image/jpeg" });
    expect(quelle.kachel(12, 0, 0)).toBeNull();
    const gebiet = quelle.gebiet();
    expect(gebiet).toMatchObject({ minzoom: 12, maxzoom: 13 });
    expect(gebiet.bounds).toEqual([...umriss(klein)].map((w) => Number(w.toFixed(5))));
  });

  it("überspringt fehlende Kacheln (404) und zählt sie", async () => {
    let n = 0;
    const holen = (async () => (++n === 2 ? bild(404) : bild())) as unknown as typeof fetch;
    expect(await herunterladen(klein, { ziel: ziel(), holen, ...ohnePause })).toEqual({
      kacheln: anzahl(klein) - 1,
      fehlend: 1,
    });
  });

  it("bricht bei zweimal 429 ab und lässt keine Datei zurück", async () => {
    let n = 0;
    const holen = (async () => (++n, bild(429))) as unknown as typeof fetch;
    await expect(herunterladen(klein, { ziel: ziel(), holen, ...ohnePause })).rejects.toThrow("bremst");
    // Keine Wiederholungen: ein Abruf je Kachel
    expect(n).toBe(2);
    expect(existsSync(ziel())).toBe(false);
    expect(existsSync(`${ziel()}.part`)).toBe(false);
  });

  it("bricht nach fünf Fehlern hintereinander ab", async () => {
    const holen = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    await expect(herunterladen({ ...BERN, radiusKm: 5, minzoom: 15, maxzoom: 15 }, { ziel: ziel(), holen, ...ohnePause })).rejects.toThrow("Fünf Kacheln");
    expect(existsSync(`${ziel()}.part`)).toBe(false);
  });

  it("nimmt nur JPEG als Kachel", async () => {
    const holen = (async () => bild(200, new Uint8Array([0x3c, 0x68, 0x74, 0x6d, 0x6c]))) as unknown as typeof fetch;
    await expect(herunterladen(klein, { ziel: ziel(), holen, ...ohnePause })).rejects.toThrow("Fünf Kacheln");
  });

  it("räumt beim Abbruch auf", async () => {
    const stopp = new AbortController();
    const holen = (async () => {
      stopp.abort();
      return bild();
    }) as unknown as typeof fetch;
    await expect(herunterladen(klein, { ziel: ziel(), holen, signal: stopp.signal, ...ohnePause })).rejects.toThrow("Abgebrochen");
    expect(existsSync(ziel())).toBe(false);
    expect(existsSync(`${ziel()}.part`)).toBe(false);
  });

  it("ersetzt eine vorhandene Karte erst am Ende", async () => {
    const holen = (async () => bild()) as unknown as typeof fetch;
    await herunterladen(klein, { ziel: ziel(), holen, ...ohnePause });
    const vorher = kartenquelle(ziel());
    // Zweiter Lauf scheitert: die erste Karte bleibt
    await expect(herunterladen(klein, { ziel: ziel(), holen: (async () => bild(429)) as unknown as typeof fetch, ...ohnePause })).rejects.toThrow();
    expect(kartenquelle(ziel()).art).toBe(vorher.art);
    expect(existsSync(ziel())).toBe(true);
  });
});
