import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { simulation } from "../src/simulation.ts";
import { anmelden, JSON_KOPF } from "./helfer.ts";

type App = ReturnType<typeof app>;
const post = (a: App, pfad: string, cookie = "", body?: unknown) =>
  a.request(pfad, { method: "POST", headers: { ...JSON_KOPF, Cookie: cookie }, body: JSON.stringify(body) });
const ich = async (a: App, cookie: string) => (await a.request("/api/koffer/ich", { headers: { Cookie: cookie } })).status;

afterEach(() => vi.useRealTimers());

describe("Abmelden", () => {
  it("beendet die Sitzung im Server und löscht das Cookie", async () => {
    const sim = simulation();
    const a = app(sim);
    const cookie = await anmelden(a, sim, "fuchs");
    const antwort = await post(a, "/api/koffer/abmelden", cookie);
    expect(antwort.headers.get("Set-Cookie")).toMatch(/^sitzung=; Max-Age=0; Path=\//);
    expect(await ich(a, cookie)).toBe(401);
  });

  it("läuft ohne Eingabe nach der Frist ab, Abfragen verlängert nichts", async () => {
    vi.useFakeTimers();
    const sim = simulation();
    const a = app(sim);
    const cookie = await anmelden(a, sim, "fuchs");
    vi.advanceTimersByTime(119_000);
    expect(await ich(a, cookie)).toBe(200);
    vi.advanceTimersByTime(1000);
    expect(await ich(a, cookie)).toBe(401);
    // Zu spät gemeldete Eingaben beleben die Sitzung nicht
    expect((await post(a, "/api/koffer/aktiv", cookie)).status).toBe(401);
    expect(sim.alles().angemeldet).toBeNull();
  });

  it("meldet nach 2 Minuten ab und nimmt andere Zeiten aus der Umgebung, Unsinn nicht", () => {
    expect(simulation().status()).toMatchObject({ schwarzNach: 120, verschiebenNach: 60 });
    expect(simulation().alles()).toMatchObject({ abmeldenNach: 120 });
    vi.stubEnv("OUTPOST_SCHWARZ_SEKUNDEN", "300");
    vi.stubEnv("OUTPOST_ABMELDEN_SEKUNDEN", "0");
    expect(simulation().alles()).toMatchObject({ abmeldenNach: 120, schwarzNach: 300 });
    vi.unstubAllEnvs();
  });

  it("beginnt die Frist bei jeder Eingabe neu und lässt sie abkürzen", async () => {
    vi.useFakeTimers();
    const sim = simulation();
    const a = app(sim);
    sim.ausfuehren({ art: "zeiten", abmelden: 10, schwarz: 20 });
    expect(sim.status().schwarzNach).toBe(20);
    const cookie = await anmelden(a, sim, "fuchs");
    vi.advanceTimersByTime(8000);
    await post(a, "/api/koffer/aktiv", cookie);
    vi.advanceTimersByTime(8000);
    expect(await ich(a, cookie)).toBe(200);
    vi.advanceTimersByTime(2000);
    expect(await ich(a, cookie)).toBe(401);
  });
});

describe("WLAN", () => {
  const verbinden = async (a: App, body: unknown) => {
    const antwort = await post(a, "/api/netz/verbinden", "", body);
    return [antwort.status, await antwort.json()];
  };

  it("verbindet nur mit bekanntem Netz und richtigem Passwort", async () => {
    const sim = simulation();
    const a = app(sim);
    expect(await verbinden(a, { ssid: "Pfarreiheim" })).toMatchObject([422, { code: "PASSWORT_FALSCH" }]);
    expect(await verbinden(a, { ssid: "Pfarreiheim", passwort: "falsch-falsch" })).toMatchObject([422, {}]);
    expect(await verbinden(a, { ssid: "Nirgends" })).toMatchObject([404, {}]);
    for (const body of [null, {}, { ssid: "x".repeat(33) }, { ssid: "Pfarreiheim", passwort: "kurz" }, { ssid: "a", extra: 1 }]) {
      expect(await verbinden(a, body), JSON.stringify(body)).toMatchObject([400, { code: "EINGABE" }]);
    }
    expect(sim.status().netz).toBe("keins");
    expect(await verbinden(a, { ssid: "Pfarreiheim", passwort: "lagerfeuer" })).toEqual([200, { netz: "wlan", ssid: "Pfarreiheim" }]);
    expect(sim.status().netz).toBe("wlan");
  });

  it("lässt dem Kabel den Vorrang", () => {
    const sim = simulation();
    sim.ausfuehren({ art: "netz", netz: "kabel" });
    sim.setzeWlan("Gast-WLAN Gemeinde");
    expect(sim.netzStand()).toEqual({ netz: "kabel", ssid: "Gast-WLAN Gemeinde" });
    sim.ausfuehren({ art: "netz", netz: "keins" });
    expect(sim.netzStand()).toEqual({ netz: "keins", ssid: null });
  });
});

describe("Module", () => {
  it("bekommen Knöpfe unter /sim und erfahren vom Wegfall des Lagers", () => {
    const sim = simulation();
    let gedrueckt = 0;
    let geloescht = 0;
    sim.module.push({
      name: "probe",
      routen() {},
      knoepfe: { Drücken: () => gedrueckt++ },
      lagerWeg: () => geloescht++,
    });
    expect(sim.alles().module).toContainEqual({ name: "probe", knoepfe: ["Drücken"], stand: "" });
    sim.ausfuehren({ art: "modul", modul: "probe", knopf: "Drücken" });
    for (const knopf of ["constructor", "fehlt"]) sim.ausfuehren({ art: "modul", modul: "probe", knopf });
    sim.ausfuehren({ art: "lager", geladen: false });
    sim.ausfuehren({ art: "lager", geladen: true });
    expect([gedrueckt, geloescht]).toEqual([1, 1]);
  });
});
