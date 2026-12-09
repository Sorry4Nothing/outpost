// «Lager holen» frischt im Echtbetrieb Karte, Medikamente und den Wikipedia-Stand auf. Alles mit Stubs und erfundenen
// Mustern: kein Aufruf ins Netz, nichts gegen die echten Seiten von Swissmedic, swisstopo oder Kiwix.
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Ajv2020 } from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { app } from "../src/app.ts";
import { ceviZugang } from "../src/cevi.ts";
import { auffrischungen } from "../src/lager-holen/auffrischen.ts";
import { aipsHolen, formular, ogdHolen } from "../src/lager-holen/swissmedic.ts";
import { personenSpeicher } from "../src/personen.ts";
import { simulation } from "../src/simulation.ts";
import { JSON_KOPF } from "./helfer.ts";
import { zip } from "./zip.ts";

const LAGER = "6f1d2c3a-0000-4000-8000-000000000001";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const DOK = "https://files.refdata.ch/simis-public-prod/MedicinalDocuments/11111111111111111111111111111111-de.html";
const WIKIPEDIA = "wikipedia_de_all_maxi_2026-10";

// --- erfundene Quellen ---

const praeparat = "<PRAEPARAT><VERWENDUNG>HAM</VERWENDUNG><ZULASSUNGSNUMMER>11111</ZULASSUNGSNUMMER><PRAEPARATENAME>Testin 500</PRAEPARATENAME><ZULASSUNGSSTATUS>Z</ZULASSUNGSSTATUS><ABGABEKATEGORIE>D</ABGABEKATEGORIE><ANWENDUNGSGEBIET>Schmerzen</ANWENDUNGSGEBIET></PRAEPARAT>";
const OGD = zip({
  "OGD-Praeparate.XML": praeparat,
  "OGD-Packungen.XML": "<PACKUNG><ZULASSUNGSNUMMER>11111</ZULASSUNGSNUMMER><SEQUENZNUMMER>1</SEQUENZNUMMER><ZULASSUNGSSTATUS>Z</ZULASSUNGSSTATUS><ABGABEKATEGORIE>D</ABGABEKATEGORIE></PACKUNG>",
  "OGD-Deklarationen.XML": "<x/>",
  "OGD-Stoff-Synonyme.XML": "<x/>",
});
const AIPS = zip({
  "AipsDownload_20261201.xml": `<MedicinalDocumentsBundle><Date>2026-11-30T10:00:00</Date><Domain>Human</Domain><Type>PIL</Type>
    <RegulatedAuthorization><Identifier>11111</Identifier></RegulatedAuthorization>
    <AttachedDocument><Language>de</Language><Description>Testin 500</Description><DocumentReference><ContentType>text/html</ContentType><Url>${DOK}</Url></DocumentReference></AttachedDocument>
  </MedicinalDocumentsBundle>`,
});
const PIL = "<html><body><p id=\"section2\"><span>Was ist Testin?</span></p><p>Gegen Schmerzen.</p></body></html>";

const SEITE1 = `<form method="post" action="./Accept.aspx?ReturnUrl=%2f" id="Form1">
  <input type="hidden" name="__VIEWSTATE" id="__VIEWSTATE" value="eins+/=" />
  <input type="submit" name="ctl00$MainContent$btnOK" value="Ja, ich akzeptiere" id="MainContent_btnOK" />
  <input type="submit" name="ctl00$MainContent$btnNOK" value="Nein" /></form>`;
const SEITE2 = `<form method="post" action="./Accept.aspx?Schritt=2" id="Form1">
  <input type="hidden" name="__VIEWSTATE" value="zwei" />
  <input type="submit" name="ctl00$MainContent$BtnYes" value="Ja, herunterladen" /></form>`;

const html = (inhalt: string, status = 200) => new Response(inhalt, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
const zipAntwort = (b: Buffer) => new Response(new Uint8Array(b), { headers: { "Content-Type": "application/x-zip-compressed" } });

// Die Seite von Swissmedic nachgebaut: Sitzungs-Cookie, ViewState wandert mit, zuerst Bedingungen, dann Download.
// Gefragt wird nach dem Cookie und den Knöpfen; wer eins davon weglässt, bekommt den Zip nicht.
function aipsSeite(bedingungen: string[] = []) {
  return async (url: URL, init?: RequestInit) => {
    const post = init?.method === "POST" ? new URLSearchParams(String(init.body)) : null;
    const cookie = (init?.headers as Record<string, string>)?.Cookie;
    bedingungen.push(`${init?.method ?? "GET"} ${url.pathname}${url.search}`);
    if (!post) {
      if (url.search.includes("Schritt=2")) return cookie === "ASP.NET_SessionId=abc" ? html(SEITE2) : html("keine Sitzung", 403);
      return new Response(SEITE1, { headers: { "Content-Type": "text/html", "Set-Cookie": "ASP.NET_SessionId=abc; path=/; HttpOnly" } });
    }
    if (cookie !== "ASP.NET_SessionId=abc") return html("keine Sitzung", 403);
    if (post.get("__VIEWSTATE") === "eins+/=" && post.get("ctl00$MainContent$btnOK") === "Ja, ich akzeptiere" && !post.has("ctl00$MainContent$btnNOK")) {
      return new Response(null, { status: 302, headers: { Location: "/Accept.aspx?Schritt=2" } });
    }
    if (post.get("__VIEWSTATE") === "zwei" && post.get("ctl00$MainContent$BtnYes")) return zipAntwort(AIPS);
    return html("falsch", 400);
  };
}

type Stub = { karte?: boolean; aips?: (url: URL, init?: RequestInit) => Promise<Response>; kiwix?: () => Response; anrufe: string[] };
function netz(o: Stub): typeof fetch {
  return (async (ziel: URL | string, init?: RequestInit) => {
    const url = new URL(String(ziel));
    o.anrufe.push(`${url.hostname}${url.pathname}`);
    if (url.hostname === "api3.geo.admin.ch") return Response.json({ results: [{ attrs: { lat: 46.9561, lon: 8.6624 } }] });
    if (url.hostname === "wmts.geo.admin.ch") return new Response(Buffer.from(JPEG));
    if (url.hostname === "ogd.swissmedic.cloud") return zipAntwort(OGD);
    if (url.hostname === "download.swissmedicinfo.ch") return (o.aips ?? aipsSeite())(url, init);
    if (url.hostname === "files.refdata.ch") return html(PIL);
    if (url.hostname === "download.kiwix.org") return new Response(null, { status: 301, headers: { Location: "https://lb.download.kiwix.org/zim/wikipedia/" } });
    if (url.hostname === "lb.download.kiwix.org") {
      return (
        o.kiwix?.() ??
        html(`<pre><a href="wikipedia_de_all_maxi_2026-01.zim">x</a> <a href="wikipedia_de_all_maxi_2026-10.zim">x</a>
          <a href="wikipedia_de_all_maxi_2026-12.zim">x</a> <a href="wikipedia_de_all_nopic_2027-03.zim">x</a> <a href="wikipedia_fr_all_maxi_2027-01.zim">x</a>`)
      );
    }
    return new Response("", { status: 404 });
  }) as typeof fetch;
}

// --- Aufbau ---

let ordner = "";
beforeEach(() => {
  ordner = mkdtempSync(join(tmpdir(), "outpost-auffrischen-"));
  vi.stubEnv("OUTPOST_KARTEN", join(ordner, "karte.mbtiles"));
  vi.stubEnv("OUTPOST_MEDIKAMENTE", join(ordner, "medikamente.db"));
  vi.stubEnv("OUTPOST_AIPS_BEDINGUNGEN", "akzeptiert");
  vi.stubEnv("OUTPOST_KIWIX_WIKIPEDIA", WIKIPEDIA);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  try {
    rmSync(ordner, { recursive: true, force: true });
  } catch {
    // Windows: Eine geöffnete Datenbank lässt sich nicht löschen
  }
});

function aufbau(stub: Stub, lager: Record<string, unknown> = { ort: "Musterdorf", adresse: "Musterweg 1, Musterdorf" }) {
  const cevi = ceviZugang("https://cevi.example", "schluessel", (async (ziel: URL) =>
    Response.json(
      ziel.pathname.endsWith("/mitglieder")
        ? [{ personId: "e", rolle: "lagerleitung", sanitaet: false }]
        : [{ id: LAGER, titel: "Herbstlager", von: "2027-10-09", bis: "2027-10-15", ...lager }],
    )) as typeof fetch);
  const personen = personenSpeicher();
  personen.abgleichen([{ id: "e", name: "e", ceviName: null, entwickler: true }]);
  personen.fingerSpeichern("e");
  const sim = simulation({
    personen,
    cevi,
    netz: () => "kabel",
    auffrischen: auffrischungen({ holen: netz(stub), karteTempo: { pauseMs: 0, wiederholenMs: 0 },
    // Klein, damit der Test schnell bleibt
    karteGebiet: { radiusKm: 1, minzoom: 10, maxzoom: 12 }, importTempo: { pause: 0, wartezeit: 0 } }),
  });
  const a = app(sim, false);
  const ruf = (methode: string, pfad: string, cookie = "", body?: unknown) =>
    a.request(pfad, { method: methode, headers: { ...JSON_KOPF, Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { sim, ruf };
}

type Lauf = { phase: string; schritte: { titel: string; kurz: string; text: string; zustand: string }[]; hinweise: { titel: string; text: string }[]; prozent: number };

const ajv = new Ajv2020({ strict: false });
const yaml = (pfad: string) => parse(readFileSync(new URL(pfad, import.meta.url), "utf8"));
ajv.addSchema({ components: { schemas: { ...yaml("../../../openapi.yaml").components.schemas, ...yaml("../../../openapi/lager-holen.yaml").components.schemas } } }, "v");

// «vorher» läuft nach dem Aufbau: Unter Windows lässt sich eine Karte nicht ersetzen, die der Server schon offen hält
async function holen(stub: Stub, lager?: Record<string, unknown>, vorher?: () => void) {
  const { sim, ruf } = aufbau(stub, lager);
  vorher?.();
  sim.ausfuehren({ art: "sync" });
  const start = (await (await ruf("POST", "/api/lager-holen/start", "", { lager: LAGER })).json()) as Lauf;
  expect(start.phase).toBe("laeuft");
  let lauf = start;
  await vi.waitFor(async () => {
    lauf = (await (await ruf("GET", "/api/lager-holen/lauf")).json()) as Lauf;
    expect(lauf.phase).toBe("fertig");
  }, { timeout: 20_000, interval: 25 });
  expect(ajv.validate("v#/components/schemas/LagerLauf", lauf), ajv.errorsText()).toBe(true);
  return { sim, ruf, lauf, start };
}
const zustaende = (l: Lauf) => Object.fromEntries(l.schritte.map((s) => [s.kurz, s.zustand]));

describe("Lager holen frischt auf", () => {
  it("holt Karte und Medikamente selbst, nennt die neuere Wikipedia und öffnet die neuen Dateien", async () => {
    const stub: Stub = { anrufe: [] };
    const { sim, ruf, lauf, start } = await holen(stub);
    // Gleich nach dem Start ist das Lager geladen, die übrigen Schritte laufen noch
    expect(start.schritte.map((s) => s.kurz)).toEqual(["Mitglieder", "Karten", "Medikamente", "Wikipedia"]);
    expect(zustaende(lauf)).toEqual({ Mitglieder: "fertig", Karten: "fertig", Medikamente: "fertig", Wikipedia: "fertig" });
    expect(lauf.schritte.find((s) => s.kurz === "Medikamente")!.text).toBe("1 Medikamente, Stand 30.11.2026");
    expect(lauf.schritte.find((s) => s.kurz === "Wikipedia")!.text).toBe("Stand Oktober 2026, neuere Ausgabe vom Dezember 2026 verfügbar");
    // Nur die neuere Wikipedia ist ein Hinweis; die Datei lädt der Server nie selbst
    expect(lauf.hinweise).toEqual([{ titel: "Wikipedia (Deutsch)", text: expect.stringContaining("kiwix.sh update") }]);
    expect(lauf.prozent).toBe(100);
    expect(sim.status().lager).toMatchObject({ name: "Herbstlager" });
    expect(stub.anrufe.some((a) => a.includes("wmts.geo.admin.ch"))).toBe(true);

    // Die Dateien sind für alle lesbar, und der Server hat sie neu geöffnet
    if (process.platform !== "win32") {
      for (const d of ["karte.mbtiles", "medikamente.db"]) expect(statSync(join(ordner, d)).mode & 0o777, d).toBe(0o644);
    }
    for (const d of ["karte.mbtiles.part", "medikamente.db.neu", "medikamente.db.cache", "medikamente.db.aips.zip", "medikamente.db.ogd.zip"]) {
      expect(existsSync(join(ordner, d)), d).toBe(false);
    }
    expect(sim.status().offen).not.toContain("karten");
    sim.ausfuehren({ art: "finger", person: "e" });
    const anmeldung = await ruf("POST", "/api/koffer/finger");
    const cookie = anmeldung.headers.get("Set-Cookie")?.split(";")[0] ?? "";
    expect(((await (await ruf("GET", "/api/karten/gebiet", cookie)).json()) as { karte: string }).karte).toBe("swisstopo");
    const med = await ruf("GET", "/api/wissen/medikamente/11111", cookie);
    expect(med.status).toBe(200);
    expect(await med.json()).toMatchObject({ name: "Testin 500" });
  });

  it("lässt das Lager geladen, wenn Schritte übersprungen werden oder scheitern, und nennt den Grund", async () => {
    vi.stubEnv("OUTPOST_AIPS_BEDINGUNGEN", "");
    const stub: Stub = { anrufe: [], kiwix: () => html("kaputt", 503) };
    const { sim, lauf } = await holen(stub, {});
    expect(zustaende(lauf)).toEqual({ Mitglieder: "fertig", Karten: "uebersprungen", Medikamente: "uebersprungen", Wikipedia: "fehler" });
    expect(lauf.schritte.find((s) => s.kurz === "Karten")!.text).toBe("Lagerort fehlt in Cevi OS");
    expect(lauf.schritte.find((s) => s.kurz === "Medikamente")!.text).toBe("AIPS-Bedingungen nicht bestätigt, Datei von Hand einspielen mit medikamente.sh");
    expect(lauf.hinweise.map((h) => h.titel)).toEqual(["Karten Schweiz", "Medikamente (Swissmedic)", "Wikipedia (Deutsch)"]);
    expect(sim.status().lager).toMatchObject({ name: "Herbstlager" });
    // Nichts wurde heruntergeladen: weder von swisstopo noch von Swissmedic
    expect(stub.anrufe.filter((a) => /swissmedic|wmts|refdata/.test(a))).toEqual([]);
    expect(existsSync(join(ordner, "karte.mbtiles"))).toBe(false);
  });

  it("nennt «aktuell», wenn Karte und Medikamente noch passen, und holt dann nichts", async () => {
    // Karte desselben Gebiets
    const karte = new DatabaseSync(join(ordner, "karte.mbtiles"));
    karte.exec("CREATE TABLE metadata (name TEXT, value TEXT); INSERT INTO metadata VALUES ('bounds', '8.51,46.86,8.81,47.05'), ('minzoom', '10'), ('maxzoom', '16')");
    karte.close();
    writeFileSync(join(ordner, "medikamente.db"), "Muster");
    const stub: Stub = { anrufe: [], kiwix: () => html('<a href="wikipedia_de_all_maxi_2026-10.zim">x</a>') };
    const { lauf } = await holen(stub);
    expect(lauf.schritte.map((s) => [s.kurz, s.zustand])).toEqual([["Mitglieder", "fertig"], ["Karten", "uebersprungen"], ["Medikamente", "uebersprungen"], ["Wikipedia", "fertig"]]);
    expect(lauf.schritte.find((s) => s.kurz === "Karten")!.text).toMatch(/^aktuell/);
    expect(lauf.schritte.find((s) => s.kurz === "Medikamente")!.text).toMatch(/^aktuell/);
    expect(lauf.schritte.find((s) => s.kurz === "Wikipedia")!.text).toBe("Stand Oktober 2026, aktuell");
    // «aktuell» ist kein Hinweis
    expect(lauf.hinweise).toEqual([]);
    expect(stub.anrufe.some((a) => /wmts|ogd\.|swissmedicinfo/.test(a))).toBe(false);
  });

  it("holt die Karte neu, wenn das Gebiet ein anderes ist", async () => {
    const { lauf } = await holen({ anrufe: [] }, { ort: "Musterdorf" }, () => {
      const karte = new DatabaseSync(join(ordner, "karte.mbtiles"));
      karte.exec("CREATE TABLE metadata (name TEXT, value TEXT); INSERT INTO metadata VALUES ('bounds', '7.3,46.9,7.5,47.0'), ('minzoom', '10'), ('maxzoom', '16')");
      karte.close();
    });
    expect(lauf.schritte.find((s) => s.kurz === "Karten")).toMatchObject({ zustand: "fertig" });
    const neu = new DatabaseSync(join(ordner, "karte.mbtiles"), { readOnly: true });
    expect(neu.prepare("SELECT value FROM metadata WHERE name = 'bounds'").get()!.value).toMatch(/^8\./);
    neu.close();
  });

  it("lässt die alten Medikamente stehen, wenn der Download scheitert", async () => {
    const alt = join(ordner, "medikamente.db");
    writeFileSync(alt, "alte Daten");
    const vor = new Date(Date.now() - 60 * 86_400_000);
    utimesSync(alt, vor, vor);
    // Swissmedic hat die Seite geändert: kein Ja-Knopf mehr
    const stub: Stub = { anrufe: [], aips: async (_u, init) => (init?.method === "POST" ? html(SEITE1) : new Response(SEITE1, { headers: { "Content-Type": "text/html" } })) };
    const { lauf } = await holen(stub, { ort: "" });
    const med = lauf.schritte.find((s) => s.kurz === "Medikamente")!;
    expect(med.zustand).toBe("fehler");
    expect(med.text).toContain("die alten bleiben");
    expect(readFileSync(alt, "utf8")).toBe("alte Daten");
    expect(lauf.hinweise.map((h) => h.titel)).toContain("Medikamente (Swissmedic)");
    expect(existsSync(`${alt}.aips.zip`) || existsSync(`${alt}.ogd.zip`) || existsSync(`${alt}.neu`)).toBe(false);
  });

  it("bricht den Lauf mit «Abbrechen» ab und vergisst das Lager nicht in der Datenbank", async () => {
    const { sim, ruf } = aufbau({ anrufe: [] });
    sim.ausfuehren({ art: "sync" });
    await ruf("POST", "/api/lager-holen/start", "", { lager: LAGER });
    const r = (await (await ruf("POST", "/api/lager-holen/abbrechen")).json()) as Lauf;
    expect(r.phase).toBe("keine");
    expect(sim.status().lager).toMatchObject({ name: "Herbstlager" });
    // Der abgebrochene Lauf darf nichts mehr an die Oberfläche schreiben
    await new Promise((fertig) => setTimeout(fertig, 50));
    expect(((await (await ruf("GET", "/api/lager-holen/lauf")).json()) as Lauf).schritte).toEqual([]);
  });
});

describe("Swissmedic", () => {
  const holenAus = (o: Stub) => netz(o);
  it("bestätigt die Bedingungen in zwei Schritten wie die Seite und speichert die Zip-Datei", async () => {
    const ablauf: string[] = [];
    const datei = join(ordner, "aips.zip");
    await aipsHolen(datei, { holen: holenAus({ anrufe: [], aips: aipsSeite(ablauf) }) });
    expect(ablauf).toEqual(["GET /Accept.aspx?ReturnUrl=%2f", "POST /Accept.aspx?ReturnUrl=%2f", "GET /Accept.aspx?Schritt=2", "POST /Accept.aspx?Schritt=2"]);
    expect(readFileSync(datei).equals(AIPS)).toBe(true);
  });

  it("bricht ab, wenn der Ablauf anders ist: kein Knopf, keine Zip-Datei, fremde Adresse, zu gross", async () => {
    const datei = join(ordner, "aips.zip");
    const fehler = (aips: Stub["aips"], bytes?: number) => aipsHolen(datei, { holen: holenAus({ anrufe: [], aips }), maxBytes: bytes });
    await expect(fehler(async () => html("<p>Wartungsarbeiten</p>"))).rejects.toThrow(/Formular fehlt/);
    await expect(fehler(async (u, i) => (i?.method === "POST" ? html(SEITE1) : html(SEITE1)))).rejects.toThrow(/BtnYes fehlt/);
    const mitZiel = (ende: () => Response): Stub["aips"] => async (u, i) => (!i?.method || i.method === "GET" ? (u.search.includes("Schritt") ? html(SEITE2) : html(SEITE1)) : u.search.includes("Schritt") ? ende() : new Response(null, { status: 302, headers: { Location: "/Accept.aspx?Schritt=2" } }));
    await expect(fehler(mitZiel(() => html("<p>Fehler</p>")))).rejects.toThrow(/Seite/);
    await expect(fehler(mitZiel(() => new Response("kein Zip", { headers: { "Content-Type": "application/zip" } })))).rejects.toThrow(/Keine Zip-Datei/);
    await expect(fehler(mitZiel(() => zipAntwort(AIPS)), 10)).rejects.toThrow(/zu gross/);
    await expect(fehler(async () => new Response(null, { status: 302, headers: { Location: "https://fremd.example/x" } }))).rejects.toThrow(/ausserhalb/);
    await expect(fehler(async () => new Response(null, { status: 302, headers: { Location: "http://download.swissmedicinfo.ch/x" } }))).rejects.toThrow(/ausserhalb/);
  });

  it("liest versteckte Felder und den gewünschten Knopf aus dem Formular", () => {
    const f = formular(SEITE1, "ctl00$MainContent$btnOK");
    expect(f.aktion).toBe("./Accept.aspx?ReturnUrl=%2f");
    expect(Object.fromEntries(f.felder)).toEqual({ __VIEWSTATE: "eins+/=", "ctl00$MainContent$btnOK": "Ja, ich akzeptiere" });
  });

  it("holt OGD und lehnt Antworten ab, die keine Zip-Datei sind", async () => {
    const datei = join(ordner, "ogd.zip");
    await ogdHolen(datei, { holen: holenAus({ anrufe: [] }) });
    expect(readFileSync(datei).equals(OGD)).toBe(true);
    await expect(ogdHolen(datei, { holen: (async () => new Response("<html>")) as unknown as typeof fetch })).rejects.toThrow(/Keine Zip-Datei/);
    await expect(ogdHolen(datei, { holen: (async () => new Response("", { status: 503 })) as unknown as typeof fetch })).rejects.toThrow(/503/);
  });
});

describe("Lagerort aus Cevi OS", () => {
  it("nimmt Ort und Adresse als begrenzten Text, fehlend oder falsch gilt als leer", async () => {
    const lager = async (zusatz: Record<string, unknown>) =>
      ceviZugang("https://cevi.example", "k", (async () => Response.json([{ id: "a", titel: "T", von: "2027-07-03", bis: "2027-07-12", ...zusatz }])) as unknown as typeof fetch).lager();
    expect((await lager({ ort: "Musterdorf\u0000\n", adresse: "x".repeat(500) }))[0]).toMatchObject({ ort: "Musterdorf", adresse: "x".repeat(200) });
    expect((await lager({}))[0].ort).toBeUndefined();
    expect((await lager({ ort: null, adresse: 5 }))[0]).toMatchObject({ ort: null, adresse: null });
    expect((await lager({ ort: "   " }))[0].ort).toBeNull();
  });
});
