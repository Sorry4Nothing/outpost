// Ablauf der Anmeldung in der Oberfläche, mit nachgestellten Antworten des Servers
import { afterEach, describe, expect, it, vi } from "vitest";
import { EBENEN } from "../js/bildschirmtastatur.js";
import { finde, seitenwahl } from "../js/router.js";
import { abfragen, beobachten, eingabe, zustand } from "../js/zustand.js";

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

describe("Seitenwahl", () => {
  const wahl = (seite, angemeldet, personGewechselt) =>
    seitenwahl(seite, { angemeldet, personGewechselt, start: "start", sperre: "sperre", offen: new Set(["wlan"]) });

  it("zeigt den Sperrbildschirm, wenn die Sitzung auf einer offenen Seite endet", () => {
    expect(wahl("wlan", false, true)).toBe("sperre");
  });

  it("lässt ohne Person nur offene Seiten zu und führt nach der Anmeldung zur Startseite", () => {
    expect(wahl("start", false, false)).toBe("sperre");
    expect(wahl("wlan", false, false)).toBe("wlan");
    expect(wahl("wlan", true, true)).toBe("start");
    expect(wahl("wlan", true, false)).toBe("wlan");
  });
});

describe("Eingaben", () => {
  it("meldet dem Server nur echte Eingaben und nur mit Anmeldung", async () => {
    const aktiv = () => aufrufe.filter((p) => p === "/api/koffer/aktiv").length;
    server(false);
    zustand.person = null;
    eingabe();
    await abfragen();
    expect(aktiv()).toBe(0);

    zustand.person = { name: "Fuchs" };
    await abfragen();
    expect(aktiv()).toBe(1);

    server(false);
    zustand.person = { name: "Fuchs" };
    await abfragen();
    expect(aktiv()).toBe(0);
  });
});

describe("Bildschirmtastatur", () => {
  it("erreicht jedes druckbare ASCII-Zeichen, also jedes gewöhnliche WLAN-Passwort", () => {
    const zeichen = new Set(Object.values(EBENEN).flat().join(""));
    // Das Leerzeichen hat eine eigene Taste
    for (let code = 33; code <= 126; code++) expect(zeichen, String.fromCharCode(code)).toContain(String.fromCharCode(code));
  });
});

describe("Adressen", () => {
  it("nimmt die längste eingetragene und gibt den Rest weiter", () => {
    const seiten = { "/": "start", "/wissen": "wissen", "/wissen/erste-hilfe": "hilfe" };
    expect(finde(seiten, "")).toEqual({ seite: "start", teile: [] });
    expect(finde(seiten, "/wissen")).toEqual({ seite: "wissen", teile: [] });
    expect(finde(seiten, "/wissen/medikamente/12")).toEqual({ seite: "wissen", teile: ["medikamente", "12"] });
    expect(finde(seiten, "/wissen/erste-hilfe/blutung")).toEqual({ seite: "hilfe", teile: ["blutung"] });
    expect(finde(seiten, "/nichts")).toMatchObject({ seite: "start" });
  });
});

// Zuletzt: Der werfende Hörer bleibt für den Rest der Datei gesetzt
describe("Abfragen", () => {
  it("läuft weiter, auch wenn das Zeichnen scheitert", async () => {
    vi.useFakeTimers();
    server(false);
    // Die Runde meldet den Fehler als abgewiesenes Promise; im Test wird er hier abgefangen
    const fehler = vi.fn();
    process.on("unhandledRejection", fehler);
    zustand.status = null;
    beobachten(() => {
      throw new Error("Zeichnen");
    });
    server(true, [403, { code: "KEIN_ZUGANG", meldung: "Nein." }]);
    await vi.advanceTimersByTimeAsync(2500);
    expect(aufrufe.filter((p) => p === "/api/koffer/status").length).toBeGreaterThan(1);
    vi.useRealTimers();
    await new Promise((weiter) => setImmediate(weiter));
    process.off("unhandledRejection", fehler);
    expect(fehler).toHaveBeenCalled();
  });
});
