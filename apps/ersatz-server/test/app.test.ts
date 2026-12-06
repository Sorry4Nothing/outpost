import { describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { simulation } from "../src/simulation.ts";

const JSON_KOPF = { "Content-Type": "application/json" };
const aktion = (a: ReturnType<typeof app>, body: unknown) =>
  a.request("/sim/api", { method: "POST", headers: JSON_KOPF, body: JSON.stringify(body) });

describe("Simulation", () => {
  it("meldet je nach Finger an oder verweigert", () => {
    const sim = simulation();
    sim.ausfuehren({ art: "finger", person: "fuchs" });
    expect(sim.person()?.name).toBe("Fuchs");
    sim.ausfuehren({ art: "finger", person: "unbekannt" });
    expect(sim.person()).toBeNull();
    expect(sim.status().ereignis).toEqual({ nr: 1, art: "nicht_erkannt" });
    sim.ausfuehren({ art: "finger", person: "biber" });
    expect(sim.person()).toBeNull();
    expect(sim.status().ereignis).toEqual({ nr: 2, art: "kein_zugang" });
  });

  it("lässt ohne Lager nur Entwickler hinein", () => {
    const sim = simulation();
    sim.ausfuehren({ art: "lager", geladen: false });
    sim.ausfuehren({ art: "finger", person: "fuchs" });
    expect(sim.person()).toBeNull();
    sim.ausfuehren({ art: "finger", person: "dachs" });
    expect(sim.person()?.name).toBe("Dachs");
  });

  it("reagiert ausgeschaltet nicht auf Finger", async () => {
    const sim = simulation();
    await app(sim).request("/api/system/herunterfahren", { method: "POST", headers: JSON_KOPF });
    sim.ausfuehren({ art: "finger", person: "dachs" });
    expect(sim.status().eingeschaltet).toBe(false);
    expect(sim.person()).toBeNull();
  });

  it("weist unbekannte Aktionen und Felder ab", async () => {
    const a = app();
    expect((await aktion(a, { art: "finger", person: "niemand" })).status).toBe(400);
    expect((await aktion(a, { art: "sync", extra: 1 })).status).toBe(400);
    expect((await aktion(a, null)).status).toBe(400);
  });

  it("simuliert Fehler der API", async () => {
    const a = app();
    await aktion(a, { art: "fehler", an: true });
    expect((await a.request("/api/koffer/status")).status).toBe(500);
    await aktion(a, { art: "fehler", an: false });
    expect((await a.request("/api/koffer/status")).status).toBe(200);
  });
});

describe("Schutz und Auslieferung", () => {
  it("weist fremde Hosts und fremde Formulare ab", async () => {
    const a = app();
    expect((await a.request("http://boese.example/api/koffer/status")).status).toBe(403);
    const formular = await a.request("/api/system/herunterfahren", {
      method: "POST",
      headers: { "Content-Type": "text/plain", Origin: "http://boese.example" },
    });
    expect(formular.status).toBe(403);
  });

  it("liefert die Oberfläche mit strenger CSP aus", async () => {
    const a = app();
    const seite = await a.request("/");
    expect(seite.headers.get("Content-Security-Policy")).toContain("script-src 'self';");
    expect(await seite.text()).toContain("/sim/tasten.js");
    for (const pfad of ["/js/app.js", "/css/tokens.css", "/symbole.svg", "/sim", "/sim/sim.js"]) {
      expect((await a.request(pfad)).status, pfad).toBe(200);
    }
  });

  it("gibt keine Dateien ausserhalb von Oberfläche und Simulation heraus", async () => {
    for (const pfad of ["/src/app.ts", "/package.json", "/sim/../src/app.ts", "/..%2fersatz-server%2fsrc%2fapp.ts"]) {
      expect((await app().request(pfad)).status, pfad).toBe(404);
    }
  });
});
