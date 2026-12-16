import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { SCHRITT_MS } from "../src/rueckgabe/routen.ts";
import { simulation } from "../src/simulation.ts";
import { anmelden, JSON_KOPF } from "./helfer.ts";

let sim: ReturnType<typeof simulation>;
let a: ReturnType<typeof app>;
let cookie: string;

type Daten = { eintraege?: unknown[]; abgaben?: unknown[]; personen?: unknown[] };

const senden = (methode: string, pfad: string, body?: unknown, wer = cookie) =>
  a.request(pfad, { method: methode, headers: { ...JSON_KOPF, Cookie: wer }, body: JSON.stringify(body) });
const rufe = async (methode: string, pfad: string, body?: unknown, wer = cookie) => {
  const antwort = await senden(methode, pfad, body, wer);
  return { ...((await antwort.json()) as Daten), status: antwort.status };
};
const zurueckgeben = () => rufe("POST", "/api/lager/zurueckgeben");
const lauf = () => rufe("GET", "/api/lager/zurueckgeben/lauf", undefined, "");
const spaeter = () => rufe("POST", "/api/lager/zurueckgeben/abbrechen", undefined, "");
const lager = () => sim.status().lager;
const warte = (schritte: number) => vi.advanceTimersByTimeAsync(schritte * SCHRITT_MS);
const netz = (art: "wlan" | "keins") => sim.ausfuehren({ art: "netz", netz: art });
const abgabe = () =>
  rufe("POST", "/api/wissen/abgaben", {
    teilnehmer: "t1",
    medikament: "beispiramol",
    menge: "1 Tablette",
    uhrzeit: "11:00",
    grund: "Kopfschmerzen",
  });

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date("2027-07-05T12:00:00") });
  sim = simulation();
  a = app(sim);
  netz("wlan");
  cookie = await anmelden(a, sim, "fuchs");
});
afterEach(() => vi.useRealTimers());

describe("Lager zurückgeben", () => {
  it("löscht Lagerdaten, Abgaben und KI-Verläufe, behält Fingerabdrücke und gibt die Sync-Taste frei", async () => {
    expect((await abgabe()).status).toBe(201);
    const strom = (await senden("POST", "/api/ki/frage", { frage: "Reis?" })).text();
    await vi.advanceTimersByTimeAsync(2000);
    await strom;
    await rufe("GET", "/api/wissen/erste-hilfe/blutung");
    expect(await rufe("GET", "/api/wissen/teilnehmende/t1/gesundheit")).toMatchObject({ status: 200 });
    const finger = await rufe("GET", "/api/finger");
    expect((await rufe("GET", "/api/ki/verlauf")).eintraege).toHaveLength(1);

    expect(await zurueckgeben()).toMatchObject({ status: 202, phase: "laeuft", aenderungen: 1284 });
    expect(await zurueckgeben()).toMatchObject({ status: 409, code: "LAEUFT" });
    expect(await abgabe()).toMatchObject({ status: 409, code: "RUECKGABE" });
    await warte(4.5);
    // Noch nicht aufgeräumt: nichts gelöscht
    expect(lager()).not.toBeNull();
    // Ohne dass jemand fragt, läuft es im Server zu Ende
    await warte(1);
    expect(lager()).toBeNull();
    expect(await lauf()).toMatchObject({ phase: "fertig", prozent: 100, lager: "Sommerlager 2027" });
    expect((await rufe("GET", "/api/koffer/ich")).status).toBe(401);

    sim.ausfuehren({ art: "sync" });
    expect(await rufe("GET", "/api/lager-holen/auswahl", undefined, "")).toMatchObject({ status: 200 });

    // Mit neu geladenem Lager ist nichts vom alten da
    sim.ausfuehren({ art: "lager", geladen: true });
    cookie = await anmelden(a, sim, "fuchs");
    expect((await rufe("GET", "/api/wissen/abgaben")).abgaben).toEqual([]);
    expect((await rufe("GET", "/api/ki/verlauf")).eintraege).toEqual([]);
    expect((await rufe("GET", "/api/wissen/zuletzt")).eintraege).toEqual([]);
    expect((await rufe("GET", "/api/finger")).personen).toEqual(finger.personen);
    expect(await lauf()).toMatchObject({ phase: "keine" });
    // Das Zugriffsprotokoll bleibt absichtlich
    expect(sim.zugriffe).toHaveLength(1);
  });

  it("ist ohne Netz, ohne Recht und ohne Lager gesperrt", async () => {
    netz("keins");
    expect(await zurueckgeben()).toMatchObject({ status: 409, code: "KEIN_NETZ" });
    netz("wlan");
    expect((await rufe("POST", "/api/lager/zurueckgeben", undefined, "")).status).toBe(401);
    const luchs = await anmelden(a, sim, "luchs");
    expect((await rufe("POST", "/api/lager/zurueckgeben", undefined, luchs)).status).toBe(403);
    sim.ausfuehren({ art: "lager", geladen: false });
    cookie = await anmelden(a, sim, "dachs");
    expect(await zurueckgeben()).toMatchObject({ status: 409, code: "KEIN_LAGER" });
    expect(await lauf()).toMatchObject({ phase: "keine", lager: null, schritte: [] });
  });

  it("behält bei einem Abbruch alles und beginnt mit Netz selbst von vorne", async () => {
    await zurueckgeben();
    await warte(2.5);
    netz("keins");
    await warte(200);
    expect(await lauf()).toMatchObject({ phase: "unterbrochen", prozent: 40 });
    expect(sim.led()).toBe("fehler");
    expect(lager()).not.toBeNull();
    netz("wlan");
    await warte(0.5);
    expect(await lauf()).toMatchObject({ phase: "laeuft" });
    await warte(6);
    expect(lager()).toBeNull();
  });

  it.each([
    ["eine neue Anmeldung", async () => void (cookie = await anmelden(a, sim, "fuchs"))],
    ["die Sync-Taste", async () => sim.ausfuehren({ art: "sync" })],
  ])("versucht es nicht mehr von selbst, nachdem %s den Koffer wieder benutzt hat", async (_was, benutzen) => {
    await zurueckgeben();
    netz("keins");
    await warte(1);
    await benutzen();
    expect(await lauf()).toMatchObject({ phase: "keine" });
    netz("wlan");
    await warte(20);
    expect(lager()).not.toBeNull();
    // Das Lager ist normal benutzbar
    cookie = await anmelden(a, sim, "fuchs");
    expect((await abgabe()).status).toBe(201);
  });

  it("räumt nach der Bestätigung auch ohne Netz auf", async () => {
    await zurueckgeben();
    await warte(3.5);
    netz("keins");
    await warte(2);
    expect(await lauf()).toMatchObject({ phase: "fertig" });
    expect(lager()).toBeNull();
  });

  it("verschiebt mit «Später» ohne zu löschen, aber nie während des Laufs", async () => {
    await zurueckgeben();
    expect(await spaeter()).toMatchObject({ status: 409, code: "LAEUFT" });
    netz("keins");
    expect(await spaeter()).toMatchObject({ status: 200, phase: "keine" });
    netz("wlan");
    await warte(20);
    expect(lager()).not.toBeNull();
  });

  it("löscht beim Herunterfahren nur, was die Cloud schon bestätigt hat", async () => {
    await zurueckgeben();
    await warte(1);
    sim.herunterfahren();
    await warte(20);
    expect(lager()).not.toBeNull();

    sim.ausfuehren({ art: "strom" });
    cookie = await anmelden(a, sim, "fuchs");
    await zurueckgeben();
    await warte(3.5);
    sim.herunterfahren();
    expect(lager()).toBeNull();
  });
});
