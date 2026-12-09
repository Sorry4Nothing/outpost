import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { ceviZugang } from "../src/cevi.ts";
import { personenSpeicher } from "../src/personen.ts";
import { simulation } from "../src/simulation.ts";
import { JSON_KOPF } from "./helfer.ts";

afterEach(() => vi.unstubAllEnvs());

const LAGER = "6f1d2c3a-0000-4000-8000-000000000001";
const holen = (async (ziel: URL) =>
  Response.json(
    ziel.pathname.endsWith("/mitglieder")
      ? [{ personId: "l", rolle: "lagerleitung", sanitaet: false }]
      : [{ id: LAGER, titel: "Herbstlager", von: "2027-10-09", bis: "2027-10-15" }],
  )) as typeof fetch;

function aufbau() {
  vi.stubEnv("OUTPOST_KARTEN", process.env.OUTPOST_KARTEN ?? "");
  const personen = personenSpeicher();
  personen.abgleichen(
    ["e", "l", "x"].map((id) => ({ id, name: id, ceviName: null, entwickler: id === "e" })),
  );
  for (const id of ["e", "l", "x"]) personen.fingerSpeichern(id);
  const sim = simulation({ personen, cevi: ceviZugang("https://cevi.example", "schluessel", holen), netz: () => "kabel" });
  const a = app(sim, false);
  const ruf = (methode: string, pfad: string, cookie = "", body?: unknown) =>
    a.request(pfad, { method: methode, headers: { ...JSON_KOPF, Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  const anmelden = async (person: string) => {
    sim.ausfuehren({ art: "finger", person });
    const r = await ruf("POST", "/api/koffer/finger");
    return { status: r.status, cookie: r.headers.get("Set-Cookie")?.split(";")[0] ?? "" };
  };
  return { sim, ruf, anmelden };
}

describe("Echtbetrieb", () => {
  it("lässt die Kartenkacheln frei, sobald eine Kartendatei da ist, Orte und Touren nicht", async () => {
    const ordner = mkdtempSync(join(tmpdir(), "outpost-echt-"));
    try {
      const datei = join(ordner, "karte.mbtiles");
      const db = new DatabaseSync(datei);
      db.exec("CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB)");
      db.exec("CREATE TABLE metadata (name TEXT, value TEXT)");
      db.exec("INSERT INTO metadata VALUES ('bounds', '7.3,46.9,7.5,47.0'), ('minzoom', '10'), ('maxzoom', '16')");
      db.prepare("INSERT INTO tiles VALUES (14, 8529, ?, ?)").run(2 ** 14 - 1 - 5765, new Uint8Array([0xff, 0xd8, 0xff]));
      db.close();
      vi.stubEnv("OUTPOST_KARTEN", datei);
      const { sim, ruf, anmelden } = aufbau();
      const { cookie } = await anmelden("e");
      expect(sim.status().offen).not.toContain("karten");
      expect(sim.status().offen).toContain("kartenorte");
      const kachel = await ruf("GET", "/api/karten/tiles/14/8529/5765", cookie);
      expect([kachel.status, kachel.headers.get("Content-Type")]).toEqual([200, "image/jpeg"]);
      expect((await ruf("GET", "/api/karten/tiles/14/8529/5766", cookie)).status).toBe(404);
      expect(await (await ruf("GET", "/api/karten/gebiet", cookie)).json()).toEqual({
        karte: "swisstopo",
        bounds: [7.3, 46.9, 7.5, 47],
        minzoom: 10,
        maxzoom: 16,
      });
      for (const pfad of ["/api/karten/orte", "/api/karten/touren/1000000001"]) {
        expect((await ruf("GET", pfad, cookie)).status, pfad).toBe(501);
      }
    } finally {
      try {
        rmSync(ordner, { recursive: true });
      } catch {
        // Windows: Der Server hält die Datei offen
      }
    }
  });

  it("zeigt nie Beispielkacheln, auch wenn die Kartendatei nichts taugt", async () => {
    const ordner = mkdtempSync(join(tmpdir(), "outpost-echt-"));
    try {
      const datei = join(ordner, "karte.mbtiles");
      writeFileSync(datei, "keine Datenbank");
      vi.stubEnv("OUTPOST_KARTEN", datei);
      const warnung = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { ruf, anmelden } = aufbau();
      const { cookie } = await anmelden("e");
      expect((await ruf("GET", "/api/karten/tiles/14/8529/5765", cookie)).status).toBe(404);
      expect((await (await ruf("GET", "/api/karten/gebiet", cookie)).json()).karte).toBe("beispiel");
      warnung.mockRestore();
    } finally {
      try {
        rmSync(ordner, { recursive: true, force: true });
      } catch {
        // Windows: Die Datei bleibt offen
      }
    }
  });

  it("holt ein Lager aus Cevi OS und gibt seinen Mitgliedern die Rolle", async () => {
    const { sim, ruf, anmelden } = aufbau();
    expect(sim.status().lager).toBeNull();
    expect((await anmelden("l")).status).toBe(403);
    const { cookie } = await anmelden("e");
    expect((await ruf("POST", "/api/lager-holen/taste", cookie)).status).toBe(200);
    const { lager } = await (await ruf("GET", "/api/lager-holen/auswahl")).json();
    expect(lager).toEqual([{ id: LAGER, name: "Herbstlager", von: "2027-10-09", bis: "2027-10-15", teilnehmende: null, leitende: null }]);
    expect(await (await ruf("POST", "/api/lager-holen/start", "", { lager: LAGER })).json()).toMatchObject({ phase: "fertig" });
    expect(sim.status().lager).toMatchObject({ name: "Herbstlager", tage: 7 });
    expect((await anmelden("l")).status).toBe(200);
    expect((await anmelden("x")).status).toBe(403);
  });

  it("gibt nirgends erfundene Daten heraus", async () => {
    const { sim, ruf, anmelden } = aufbau();
    const { cookie } = await anmelden("e");
    expect(sim.status().offen).toContain("wissen");
    for (const pfad of ["/api/lager/heute", "/api/wissen/erste-hilfe", "/api/karten/orte", "/api/karten/tiles/14/8529/5765", "/api/karten/gebiet", "/api/ki/verlauf", "/api/handys", "/api/system", "/api/netz/ap", "/api/lager/notfallblatt?q=an"]) {
      expect((await ruf("GET", pfad, cookie)).status, pfad).toBe(501);
    }
    expect(await (await ruf("GET", "/api/lager/notfall", cookie)).json()).toEqual({ adresse: null, kontakte: [] });
    expect((await ruf("POST", "/api/system/herunterfahren", cookie)).status).toBe(501);
    expect(sim.status().eingeschaltet).toBe(true);
    expect(simulation().status().offen).toEqual([]);
  });
});
