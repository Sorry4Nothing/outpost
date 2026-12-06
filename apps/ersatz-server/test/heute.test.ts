// Lager heute: Lesen der eCamp-Daten, «Jetzt», Vorschau und Aktualisieren
import { describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { reinerText } from "../src/heute/ecamp.ts";
import { simulation } from "../src/simulation.ts";
import { anmelden, JSON_KOPF } from "./helfer.ts";

async function angemeldet(person = "fuchs") {
  const sim = simulation();
  const a = app(sim);
  const Cookie = await anmelden(a, sim, person);
  const holen = async (pfad: string, methode = "GET") => {
    const antwort = await a.request(pfad, { method: methode, headers: { ...JSON_KOPF, Cookie } });
    return { status: antwort.status, daten: await antwort.json() };
  };
  const knopf = (name: string) => sim.ausfuehren({ art: "modul", modul: "heute", knopf: name });
  return { sim, holen, knopf };
}

describe("Lager heute", () => {
  it("macht aus dem HTML von eCamp reinen Text", () => {
    expect(reinerText("<p>Eins &amp; zwei</p><ul><li>drei</li></ul><img src=x onerror=alert(1)>")).toBe(
      "Eins & zwei\n• drei",
    );
    expect(reinerText("<p>&amp;lt;b&amp;gt;</p>")).toBe("&lt;b&gt;");
    expect(reinerText(undefined)).toBe("");
  });

  it("zeigt heute nach Zeit sortiert und markiert, was läuft", async () => {
    const { holen } = await angemeldet();
    const { daten } = await holen("/api/lager/heute");
    expect(daten.tag).toBe("2027-07-05");
    expect(daten.tage).toHaveLength(10);
    expect(daten.tagesverantwortlich).toBe("Luchs");
    expect(daten.punkte.map((p: { von: string }) => p.von)).toEqual(["08:00", "09:30", "12:00", "14:00", "18:30", "20:00"]);
    expect(daten.punkte.filter((p: { jetzt: boolean }) => p.jetzt).map((p: { titel: string }) => p.titel)).toEqual([
      "Postenlauf Gruppen A–D",
    ]);
    const anderer = (await holen("/api/lager/heute?tag=2027-07-06")).daten;
    expect(anderer.punkte.some((p: { jetzt: boolean }) => p.jetzt)).toBe(false);
  });

  it("weist falsche und fremde Tage ab", async () => {
    const { holen } = await angemeldet();
    expect((await holen("/api/lager/heute?tag=morgen")).status).toBe(400);
    expect((await holen("/api/lager/heute?tag=2027-08-01")).status).toBe(404);
    expect((await holen("/api/lager/programm/gibt-es-nicht")).status).toBe(404);
  });

  it("liefert den Programmpunkt mit Inhalten aus eCamp", async () => {
    const { holen } = await angemeldet();
    const { daten } = await holen("/api/lager/programm/se-3-postenlauf-0930");
    expect(daten).toMatchObject({
      bis: "11:45",
      verantwortlich: ["Luchs", "Fuchs"],
      fortschritt: "geplant",
      material: ["6 Postenblätter", "Kompass", "Seil 20 m", "Erste-Hilfe-Tasche"],
    });
    expect(daten.abschnitte.map((s: { titel: string }) => s.titel)).toEqual(["Ziele", "Ablauf", "Sicherheit"]);
    expect(daten.abschnitte[1].zeilen[0]).toEqual({ zeit: "09:30", text: "Einstieg, Gruppen bilden", wer: "Luchs" });
  });

  it("nimmt für die Vorschau dieselben Daten: was läuft und was kommt", async () => {
    const { holen, knopf } = await angemeldet();
    const titel = async () => (await holen("/api/lager/vorschau")).daten.punkte.map((p: { titel: string }) => p.titel);
    expect(await titel()).toEqual(["Postenlauf Gruppen A–D", "Mittagessen", "Bachstauen"]);
    knopf("Uhrzeit 12:30");
    expect(await titel()).toEqual(["Mittagessen", "Bachstauen", "Abendessen"]);
  });

  it("aktualisiert nur mit Internet und eCamp-Anmeldung, ohne die Dienste anzufassen", async () => {
    const { sim, holen, knopf } = await angemeldet();
    const neu = () => holen("/api/lager/programm/aktualisieren", "POST");
    const vorher = (await holen("/api/lager/heute")).daten;
    expect((await neu()).daten.code).toBe("KEIN_INTERNET");
    sim.ausfuehren({ art: "netz", netz: "wlan" });
    expect((await neu()).daten.code).toBe("ECAMP_ANMELDUNG");
    knopf("eCamp angemeldet");
    expect((await neu()).status).toBe(200);
    const nachher = (await holen("/api/lager/heute")).daten;
    expect(nachher.stand).not.toBe(vorher.stand);
    expect(nachher.dienste).toEqual(vorher.dienste);
  });

  it("teilt die eCamp-Anmeldung mit Lager holen: gleicher Fehlerschalter, gilt für einen Abruf", async () => {
    const { sim, holen } = await angemeldet();
    sim.ausfuehren({ art: "netz", netz: "wlan" });
    const anmeldung = () => holen("/api/lager/programm/ecamp-anmeldung", "POST");
    const neu = () => holen("/api/lager/programm/aktualisieren", "POST");
    const schalter = () => sim.ausfuehren({ art: "modul", modul: "lager-holen", knopf: "eCamp schlägt fehl" });
    schalter();
    expect((await anmeldung()).status).toBe(422);
    expect((await neu()).daten.code).toBe("ECAMP_ANMELDUNG");
    schalter();
    expect((await anmeldung()).status).toBe(200);
    expect((await neu()).status).toBe(200);
    expect((await neu()).daten.code).toBe("ECAMP_ANMELDUNG");
  });

  it("zeigt nichts, wenn das Lager ohne Programm geholt wurde", async () => {
    const { sim, holen } = await angemeldet();
    sim.setzeLager({ ...sim.status().lager!, programm: false });
    expect((await holen("/api/lager/heute")).daten.punkte).toEqual([]);
    expect((await holen("/api/lager/vorschau")).daten.punkte).toEqual([]);
    expect((await holen("/api/lager/programm/se-3-postenlauf-0930")).status).toBe(404);
    expect((await holen("/api/lager/programm/aktualisieren", "POST")).daten.code).toBe("KEIN_PROGRAMM");
  });

  it("verweigert das Aktualisieren ohne Recht, auch wenn alles bereit ist", async () => {
    const { sim, holen, knopf } = await angemeldet("specht");
    sim.ausfuehren({ art: "netz", netz: "wlan" });
    knopf("eCamp angemeldet");
    expect((await holen("/api/lager/programm/aktualisieren", "POST")).status).toBe(403);
  });
});
