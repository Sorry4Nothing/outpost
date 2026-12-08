import { describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { wlanText } from "../src/einstellungen/routen.ts";
import { simulation } from "../src/simulation.ts";
import { anmelden, JSON_KOPF } from "./helfer.ts";

async function koffer(person: string) {
  const sim = simulation();
  const a = app(sim);
  const cookie = await anmelden(a, sim, person);
  const ruf = async (methode: string, pfad: string, body?: unknown) => {
    const antwort = await a.request(pfad, {
      method: methode,
      headers: { ...JSON_KOPF, Cookie: cookie },
      body: JSON.stringify(body),
    });
    return { status: antwort.status, daten: await antwort.json() };
  };
  const finger = (wer = person) => sim.ausfuehren({ art: "finger", person: wer });
  return { sim, a, ruf, finger };
}
const ids = (r: { daten: { personen: { id: string }[] } }) => r.daten.personen.map((p) => p.id);

describe("WLAN des Koffers", () => {
  it("maskiert Sonderzeichen im QR-Inhalt", () => {
    expect(wlanText("Out;post", 'a\\b,c:d"e')).toBe('WIFI:T:WPA;S:Out\\;post;P:a\\\\b\\,c\\:d\\"e;;');
  });

  it("gibt das Passwort nie ohne Anmeldung heraus", async () => {
    const a = app();
    for (const pfad of ["/api/netz", "/api/netz/wlans", "/api/koffer/status"]) {
      expect(await (await a.request(pfad)).text()).not.toContain("lager-waldegg");
    }
    expect((await a.request("/api/netz/ap")).status).toBe(401);
  });

  it("ändert das Passwort, trennt die Geräte und weist Ungültiges ab", async () => {
    const { ruf } = await koffer("dachs");
    const vorher = (await ruf("GET", "/api/netz/ap")).daten;
    for (const passwort of ["kurz", "mit-ümlaut-drin", "x".repeat(64)]) {
      expect((await ruf("PUT", "/api/netz/ap", { passwort })).status).toBe(400);
    }
    const nachher = (await ruf("PUT", "/api/netz/ap", { passwort: "ganz neues Passwort" })).daten;
    expect(nachher).toMatchObject({ passwort: "ganz neues Passwort", geraete: 0 });
    expect(nachher.qr).not.toBe(vorher.qr);
  });
});

describe("Fingerabdrücke", () => {
  const erfassen = async (k: Awaited<ReturnType<typeof koffer>>, person: string, aufnahme: number) => {
    k.finger();
    return k.ruf("POST", "/api/finger/erfassen", { person, aufnahme });
  };

  it("speichert erst nach drei Aufnahmen in der richtigen Reihenfolge", async () => {
    const k = await koffer("fuchs");
    const reh = async () =>
      (await k.ruf("GET", "/api/finger")).daten.personen.find((p: { id: string }) => p.id === "reh").finger;
    expect((await k.ruf("POST", "/api/finger/erfassen", { person: "reh", aufnahme: 1 })).daten.code).toBe("KEIN_FINGER");
    expect((await erfassen(k, "reh", 3)).daten.code).toBe("REIHENFOLGE");
    for (const n of [1, 2]) expect((await erfassen(k, "reh", n)).daten).toMatchObject({ fertig: false });
    expect(await reh()).toBe(false);
    expect((await erfassen(k, "reh", 3)).daten).toEqual({ aufnahme: 3, von: 3, fertig: true });
    expect(await reh()).toBe(true);
  });

  it("löscht einen Abdruck, aber nie den eigenen", async () => {
    const k = await koffer("fuchs");
    expect((await k.ruf("DELETE", "/api/finger/fuchs")).daten.code).toBe("EIGENER");
    // Entwickler sieht und löscht nur ein Entwickler
    expect((await k.ruf("DELETE", "/api/finger/dachs")).status).toBe(404);
    expect((await k.ruf("DELETE", "/api/finger/reh")).status).toBe(404);
    expect((await k.ruf("DELETE", "/api/finger/luchs")).status).toBe(200);
    expect(await anmelden(k.a, k.sim, "luchs")).toBe("");
  });

  it("gibt weiter, was der echte Sensor meldet", async () => {
    const k = await koffer("fuchs");
    const gerufen: string[] = [];
    const meldet = ["ok", "nochmals", "belegt", "zeit"] as const;
    let nr = 0;
    k.sim.sensor = {
      aufnahme: async () => meldet[nr++],
      loeschen: async (person: string) => void gerufen.push(person),
      abbrechen: async () => void gerufen.push("abbrechen"),
      erkennen: async () => null,
      fuellen: async () => {},
    };
    const erste = () => k.ruf("POST", "/api/finger/erfassen", { person: "reh", aufnahme: 1 });
    expect((await erste()).status).toBe(200);
    expect((await erste()).daten.code).toBe("NOCHMALS");
    expect((await erste()).daten.code).toBe("BELEGT");
    expect((await erste()).daten.code).toBe("REIHENFOLGE");
    await k.ruf("DELETE", "/api/finger/erfassen");
    await k.ruf("DELETE", "/api/finger/luchs");
    expect(gerufen).toEqual(["abbrechen", "luchs"]);
  });

  it("mischt keine Aufnahmen zweier Personen", async () => {
    const k = await koffer("fuchs");
    await erfassen(k, "specht", 1);
    expect((await erfassen(k, "biber", 2)).status).toBe(409);
  });

  it("lässt nur Entwickler an die Abdrücke von Entwicklern", async () => {
    const leitung = await koffer("fuchs");
    expect(ids(await leitung.ruf("GET", "/api/finger"))).not.toContain("dachs");
    expect(ids(await leitung.ruf("GET", "/api/finger/konten?q=dachs"))).toEqual([]);
    expect((await erfassen(leitung, "dachs", 1)).status).toBe(404);

    const entwickler = await koffer("dachs");
    expect(ids(await entwickler.ruf("GET", "/api/finger"))).toContain("dachs");
    expect((await erfassen(entwickler, "dachs", 1)).status).toBe(200);
  });

  it("sucht alle Personen ohne Netz, auch nach dem Cevi-Namen", async () => {
    const k = await koffer("fuchs");
    expect(k.sim.status().netz).toBe("keins");
    expect((await k.ruf("GET", "/api/finger/konten?q=kondor")).daten.personen).toEqual([
      { id: "kondor", name: "Konrad Muster «Kondor»", angabe: "nicht im Lager", finger: false },
    ]);
    expect(ids(await k.ruf("GET", "/api/finger/konten?q=muster"))).toEqual(["kondor", "otter"]);
    expect((await k.ruf("GET", "/api/finger/konten?q=k")).status).toBe(400);
  });

  it("verliert die Rechte der Lagerleitung mit dem Lager", async () => {
    const k = await koffer("fuchs");
    k.sim.setzeLager(null);
    expect((await k.ruf("GET", "/api/finger")).status).toBe(401);
  });
});

describe("System", () => {
  it("sucht Updates nicht, solange ein Lager geladen ist", async () => {
    const { ruf } = await koffer("dachs");
    expect((await ruf("POST", "/api/system/update")).daten.code).toBe("LAGER_GELADEN");
  });

  it("startet den Entwicklermodus nur mit dem eigenen Finger", async () => {
    const k = await koffer("dachs");
    const start = () => k.ruf("POST", "/api/system/entwicklermodus");
    expect((await start()).daten.code).toBe("KEIN_FINGER");
    for (const fremd of ["fuchs", "unbekannt"]) {
      k.finger(fremd);
      expect((await start()).daten.code).toBe("FALSCHER_FINGER");
    }
    k.finger();
    expect((await start()).status).toBe(202);
    expect((await k.ruf("GET", "/api/koffer/ich")).status).toBe(401);
  });

  it("behält beim Neustart das Lager", async () => {
    const k = await koffer("fuchs");
    expect((await k.ruf("POST", "/api/system/neustart")).status).toBe(202);
    expect(k.sim.status().lager).not.toBeNull();
    expect((await k.ruf("GET", "/api/system")).status).toBe(401);
  });
});
