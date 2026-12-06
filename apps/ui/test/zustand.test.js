// Ablauf der Anmeldung in der Oberfläche, mit nachgestellten Antworten des Servers
import { afterEach, describe, expect, it, vi } from "vitest";
import { abfragen, zustand } from "../js/zustand.js";

let aufrufe = [];

function server(finger, antwort) {
  aufrufe = [];
  vi.stubGlobal("fetch", async (pfad) => {
    aufrufe.push(pfad);
    if (pfad === "/api/koffer/status") return Response.json({ finger });
    if (pfad === "/api/koffer/ich") return Response.json({ code: "NICHT_ANGEMELDET" }, { status: 401 });
    return Response.json(antwort[1], { status: antwort[0] });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Anmeldung in der Oberfläche", () => {
  it("liest den Sensor nur, wenn ein Finger aufliegt", async () => {
    server(false);
    await abfragen();
    expect(aufrufe).not.toContain("/api/koffer/finger");
  });

  it("zeigt «Kein Zugang» und räumt die Meldung wieder weg", async () => {
    vi.useFakeTimers();
    server(true, [403, { code: "KEIN_ZUGANG", meldung: "Biber, kein Zugang." }]);
    await abfragen();
    expect(zustand.anmeldung).toMatchObject({ code: "KEIN_ZUGANG", meldung: "Biber, kein Zugang." });
    server(false);
    await abfragen();
    expect(zustand.anmeldung).not.toBeNull();
    vi.advanceTimersByTime(20_000);
    await abfragen();
    expect(zustand.anmeldung).toBeNull();
  });

  it("meldet an und behandelt einen verschwundenen Finger nicht als Fehler", async () => {
    server(true, [409, { code: "KEIN_FINGER" }]);
    await abfragen();
    expect(zustand).toMatchObject({ person: null, anmeldung: null, verbunden: true });
    server(true, [200, { name: "Fuchs" }]);
    await abfragen();
    expect(zustand.person).toEqual({ name: "Fuchs" });
  });

  it("gilt bei einem Serverfehler als nicht angemeldet", async () => {
    server(true, [500, { code: "INTERN" }]);
    await abfragen();
    expect(zustand).toMatchObject({ person: null, verbunden: false });
  });
});
