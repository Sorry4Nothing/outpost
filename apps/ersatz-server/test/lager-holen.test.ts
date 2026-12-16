import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { SCHRITT_MS } from "../src/lager-holen/routen.ts";
import { simulation } from "../src/simulation.ts";
import { anmelden, JSON_KOPF } from "./helfer.ts";

let sim: ReturnType<typeof simulation>;
let a: ReturnType<typeof app>;

type Antwort = { status: number; code?: string; schritte: unknown[]; hinweise: { titel: string }[] };

const rufe = async (methode: string, pfad: string, body?: unknown): Promise<Antwort> => {
  const antwort = await a.request(pfad, { method: methode, headers: JSON_KOPF, body: JSON.stringify(body) });
  return { ...((await antwort.json()) as Antwort), status: antwort.status };
};
const holen = (pfad: string, body?: unknown) => rufe("POST", `/api/lager-holen/${pfad}`, body);
const lauf = () => rufe("GET", "/api/lager-holen/lauf");
const warte = (schritte: number) => vi.advanceTimersByTime(schritte * SCHRITT_MS);
const knopf = (name: string) => sim.ausfuehren({ art: "modul", modul: "lager-holen", knopf: name });
const lager = "sommer-2027";
const los = async (programm = true) => {
  await holen("start", { lager });
  return holen("ecamp-anmeldung", { programm });
};

beforeEach(() => {
  vi.useFakeTimers();
  sim = simulation();
  a = app(sim);
  sim.ausfuehren({ art: "lager", geladen: false });
  sim.ausfuehren({ art: "netz", netz: "wlan" });
  sim.ausfuehren({ art: "sync" });
});
afterEach(() => vi.useRealTimers());

describe("LED der Sync-Taste", () => {
  it("zeigt bereit, läuft, Fehler, gesperrt und aus", async () => {
    expect(sim.led()).toBe("bereit");
    await los();
    expect(sim.led()).toBe("laeuft");
    warte(20);
    await lauf();
    expect(sim.led()).toBe("gesperrt");
    sim.ausfuehren({ art: "lager", geladen: false });
    sim.ausfuehren({ art: "sync" });
    knopf("Verbindung bricht bei Wikipedia ab");
    await los();
    warte(20);
    await lauf();
    expect(sim.led()).toBe("fehler");
    sim.herunterfahren();
    expect(sim.led()).toBe("aus");
  });
});

describe("Lager holen", () => {
  it("beginnt nur nach der Sync-Taste, mit Netz und ohne geladenes Lager", async () => {
    await holen("abbrechen");
    expect(await holen("start", { lager })).toMatchObject({ status: 409, code: "KEINE_TASTE" });
    sim.ausfuehren({ art: "sync" });
    sim.ausfuehren({ art: "netz", netz: "keins" });
    expect(await rufe("GET", "/api/lager-holen/auswahl")).toMatchObject({ code: "KEIN_NETZ" });
    sim.ausfuehren({ art: "netz", netz: "kabel" });
    sim.ausfuehren({ art: "lager", geladen: true });
    sim.ausfuehren({ art: "sync" });
    expect(await holen("start", { lager })).toMatchObject({ code: "GESPERRT" });
  });

  it("lehnt falsche Eingaben ab", async () => {
    for (const body of [null, {}, { lager: 1 }, { lager, extra: 1 }]) {
      expect(await holen("start", body), JSON.stringify(body)).toMatchObject({ status: 400 });
    }
    expect(await holen("start", { lager: "fremd" })).toMatchObject({ status: 404 });
    expect(await holen("ecamp-anmeldung", { programm: true })).toMatchObject({ status: 409 });
    expect(await holen("ecamp-anmeldung", {})).toMatchObject({ status: 400 });
  });

  it("übergibt das Lager erst am Ende", async () => {
    expect(await holen("start", { lager })).toMatchObject({ phase: "ecamp" });
    expect(await holen("ecamp-anmeldung", { programm: true })).toMatchObject({ phase: "laeuft", prozent: 0 });
    warte(3.5);
    expect(await lauf()).toMatchObject({ phase: "laeuft", prozent: 70, geladen: false });
    expect(sim.status().lager).toBeNull();
    warte(2);
    expect(await lauf()).toMatchObject({ phase: "fertig", prozent: 100, geladen: true, hinweise: [] });
    expect(sim.status().lager).toMatchObject({ name: "Sommerlager 2027", tage: 10, programm: true });
  });

  it("lässt beim Abbrechen das Lager in der Cloud", async () => {
    await los();
    warte(4);
    await holen("abbrechen");
    warte(5);
    expect(await lauf()).toMatchObject({ phase: "keine", taste: false });
    expect(sim.status().lager).toBeNull();
  });

  it("holt nach fehlgeschlagener eCamp-Anmeldung ohne Programm und nennt Hinweise", async () => {
    knopf("eCamp schlägt fehl");
    knopf("Tour nicht öffentlich");
    expect(await los()).toMatchObject({ status: 422, code: "ECAMP_FEHLGESCHLAGEN" });
    expect(await holen("ecamp-anmeldung", { programm: false })).toMatchObject({ phase: "laeuft" });
    warte(4);
    const ende = await lauf();
    expect(ende.schritte).toHaveLength(4);
    expect(ende.hinweise.map((h) => h.titel)).toEqual(["Programm aus eCamp", "Tour «Postenlauf Gruppen A–D»"]);
    expect(sim.status().lager).toMatchObject({ programm: false });
  });

  it("behält bei Abbruch bei Wikipedia das Lager und macht auf Wunsch ohne weiter", async () => {
    knopf("Verbindung bricht bei Wikipedia ab");
    await los();
    warte(10);
    expect(await lauf()).toMatchObject({ phase: "abgebrochen", geladen: true });
    expect(sim.status().lager).not.toBeNull();
    expect(await holen("start", { lager })).toMatchObject({ phase: "laeuft" });
    warte(1);
    expect(await lauf()).toMatchObject({ phase: "abgebrochen" });
    expect(await holen("start", { lager, weglassen: true })).toMatchObject({ phase: "laeuft" });
    warte(1);
    const ende = await lauf();
    expect(ende).toMatchObject({ phase: "fertig" });
    expect(ende.hinweise[0].titel).toBe("Wikipedia (Deutsch)");
  });

  it("lädt bei früherem Netzausfall nichts und verlangt eCamp erneut", async () => {
    await los();
    warte(1.5);
    sim.ausfuehren({ art: "netz", netz: "keins" });
    expect(await lauf()).toMatchObject({ phase: "abgebrochen", geladen: false });
    expect(sim.status().lager).toBeNull();
    expect(await holen("start", { lager })).toMatchObject({ code: "KEIN_NETZ" });
    sim.ausfuehren({ art: "netz", netz: "wlan" });
    expect(await holen("start", { lager, weglassen: true })).toMatchObject({ code: "PFLICHT" });
    expect(await holen("start", { lager })).toMatchObject({ phase: "ecamp" });
  });
});

describe("Sync-Taste und Verwerfen", () => {
  const verwerfen = (person?: string) => {
    if (person) sim.ausfuehren({ art: "finger", person });
    return rufe("DELETE", "/api/lager");
  };

  beforeEach(() => sim.ausfuehren({ art: "lager", geladen: true }));

  it("beendet mit der Sync-Taste die Sitzung", async () => {
    const cookie = await anmelden(a, sim, "dachs");
    sim.ausfuehren({ art: "sync" });
    expect((await a.request("/api/koffer/ich", { headers: { Cookie: cookie } })).status).toBe(401);
  });

  it("verwirft nur mit dem Finger eines Entwicklers", async () => {
    sim.ausfuehren({ art: "sync" });
    // Auch eine Entwickler-Sitzung ersetzt den Finger nicht
    const cookie = await anmelden(a, sim, "dachs");
    const ohneFinger = await a.request("/api/lager", { method: "DELETE", headers: { ...JSON_KOPF, Cookie: cookie } });
    expect(ohneFinger.status).toBe(401);
    sim.ausfuehren({ art: "sync" });
    for (const person of ["unbekannt", "fuchs", "specht", "biber"]) {
      expect((await verwerfen(person)).status, person).toBe(person === "unbekannt" ? 401 : 403);
    }
    expect(sim.status().lager).not.toBeNull();
    expect(await verwerfen("dachs")).toMatchObject({ status: 200 });
    expect(sim.status().lager).toBeNull();
    expect(await lauf()).toMatchObject({ taste: true, phase: "keine" });
  });

  it("verwirft nicht ohne Sync-Taste", async () => {
    await holen("abbrechen");
    expect(await verwerfen("dachs")).toMatchObject({ code: "KEINE_TASTE" });
    expect(sim.status().lager).not.toBeNull();
  });
});

describe("Verfall der Sync-Taste", () => {
  const spaeter = (sekunden: number) => vi.advanceTimersByTime(sekunden * 1000);
  const verwerfen = () => {
    sim.ausfuehren({ art: "finger", person: "dachs" });
    return rufe("DELETE", "/api/lager");
  };

  it("verfällt nach der Zeit bis zum schwarzen Bildschirm, auch vor der eCamp-Anmeldung", async () => {
    await holen("start", { lager });
    spaeter(599);
    expect(await lauf()).toMatchObject({ taste: true, phase: "ecamp" });
    spaeter(1);
    expect(await lauf()).toMatchObject({ taste: false, phase: "keine" });
    expect(await holen("start", { lager })).toMatchObject({ code: "KEINE_TASTE" });

    sim.ausfuehren({ art: "lager", geladen: true });
    sim.ausfuehren({ art: "sync" });
    spaeter(600);
    expect(await verwerfen()).toMatchObject({ code: "KEINE_TASTE" });
    expect(sim.status().lager).not.toBeNull();
  });

  it("behält das Ergebnis, erlaubt darüber aber kein Verwerfen", async () => {
    await los();
    spaeter(3600);
    expect(await lauf()).toMatchObject({ taste: true, phase: "fertig" });
    expect(await verwerfen()).toMatchObject({ code: "KEINE_TASTE" });
    expect(sim.status().lager).not.toBeNull();
  });

  it("verfällt bei einer Anmeldung", async () => {
    sim.ausfuehren({ art: "lager", geladen: true });
    sim.ausfuehren({ art: "sync" });
    await anmelden(a, sim, "dachs");
    expect(await verwerfen()).toMatchObject({ code: "KEINE_TASTE" });
    expect(sim.status().lager).not.toBeNull();
  });

  it("verfällt beim Herunterfahren und bricht das Holen ab", async () => {
    await los();
    await rufe("POST", "/api/system/herunterfahren");
    spaeter(3600);
    expect(await lauf()).toMatchObject({ taste: false, phase: "keine" });
    expect(sim.status().lager).toBeNull();
  });
});
