// Medikamente aus Swissmedic AIPS und OGD: Import, Datenbank und Routen. Alle Daten sind kleine erfundene Muster.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { ceviZugang } from "../src/cevi.ts";
import { personenSpeicher } from "../src/personen.ts";
import { simulation } from "../src/simulation.ts";
import { medikamenteDb } from "../src/wissen/medikamente-db.ts";
import { abschnitte, text } from "../src/wissen/import/html.ts";
import { importieren, istWarnung } from "../src/wissen/import/medikamente-import.ts";
import { JSON_KOPF } from "./helfer.ts";

const URL_ = "https://files.refdata.ch/simis-public-prod/MedicinalDocuments";
const HASH = (n: number) => String(n).repeat(32).slice(0, 32);
const adresse = (n: number) => `${URL_}/${HASH(n)}-de.html`;

const bundle = (domain: string, typ: string, id: string, n: number, name: string) => `
  <MedicinalDocumentsBundle>
    <Date>2026-11-30T10:00:00</Date>
    <Domain>${domain}</Domain>
    <Type>${typ}</Type>
    <RegulatedAuthorization><Identifier>${id}</Identifier></RegulatedAuthorization>
    <Holder><Identifier>7601001375901</Identifier><Name>Muster AG</Name></Holder>
    <AttachedDocument>
      <Language>de</Language>
      <Description>${name}</Description>
      <DocumentReference><ContentType>application/pdf</ContentType><Url>${URL_}/${HASH(n)}-de.pdf</Url></DocumentReference>
      <DocumentReference><ContentType>text/html</ContentType><Url>${adresse(n)}</Url></DocumentReference>
    </AttachedDocument>
    <AttachedDocument><Language>fr</Language><Description>${name} fr</Description></AttachedDocument>
  </MedicinalDocumentsBundle>`;

const AIPS = `<?xml version="1.0" encoding="utf-8"?>
<MedicinalDocumentsBundles generatedOn="2026-12-01T00:30:28Z" xmlns="https://simisinfo.refdata.ch/MedicinalDocuments/1.0/">
${[
  bundle("Human", "PIL", "11111", 1, "Testin® 500 mg &amp; Mehr, Tabletten (Zul.-Nr: 11111)"),
  bundle("Human", "SmPC", "11111", 2, "Testin®"),
  bundle("Human", "PIL", "22222", 3, "Rezeptin Tabletten"),
  bundle("Human", "PIL", "33333001", 4, "Sirupin Kinder"),
  bundle("Human", "SmPC", "33333", 5, "Sirupin"),
  bundle("Veterinary", "PL", "44444", 6, "Tierin"),
  bundle("Human", "PIL", "55555", 7, "Gemischtin"),
  bundle("Human", "PIL", "66666", 8, "Nurpil"),
  bundle("Human", "SmPC", "77777", 9, "Ohnepil"),
].join("")}
</MedicinalDocumentsBundles>`;

const praeparat = (nr: string, name: string, kat: string, verwendung = "HAM") =>
  `<PRAEPARAT><VERWENDUNG>${verwendung}</VERWENDUNG><ZULASSUNGSNUMMER>${nr}</ZULASSUNGSNUMMER><PRAEPARATENAME>${name}</PRAEPARATENAME><ATC_CODE>N02BE</ATC_CODE><ZULASSUNGSSTATUS>Z</ZULASSUNGSSTATUS><ABGABEKATEGORIE>${kat}</ABGABEKATEGORIE><ANWENDUNGSGEBIET>Schmerzen</ANWENDUNGSGEBIET></PRAEPARAT>`;
const packung = (nr: string, seq: number, kat: string, status = "Z") =>
  `<PACKUNG><ZULASSUNGSNUMMER>${nr}</ZULASSUNGSNUMMER><SEQUENZNUMMER>${seq}</SEQUENZNUMMER><ZULASSUNGSSTATUS>${status}</ZULASSUNGSSTATUS><ABGABEKATEGORIE>${kat}</ABGABEKATEGORIE></PACKUNG>`;
const deklaration = (nr: string, seq: number, stoff: string, kat = "WIRKS") =>
  `<DEKLARATION><ZULASSUNGSNUMMER>${nr}</ZULASSUNGSNUMMER><SEQUENZNUMMER>${seq}</SEQUENZNUMMER><STOFF_ID>${stoff}</STOFF_ID><STOFFKATEGORIE>${kat}</STOFFKATEGORIE></DEKLARATION>`;
const synonym = (stoff: string, name: string, code = "LN") =>
  `<SYNONYME><STOFF_ID>${stoff}</STOFF_ID><SYNONYM_CODE>${code}</SYNONYM_CODE><LAUFENDE_NR>001</LAUFENDE_NR><STOFFSYNONYM>${name}</STOFFSYNONYM></SYNONYME>`;

const OGD: Record<string, string> = {
  "OGD-Praeparate.XML": [
    praeparat("11111", "Testin 500", "D"),
    praeparat("22222", "Rezeptin", "B"),
    praeparat("33333", "Sirupin", "E"),
    praeparat("44444", "Tierin", "D", "TAM"),
    // Eine Packung mit Rezept schliesst das ganze Präparat aus
    praeparat("55555", "Gemischtin", "D"),
    praeparat("66666", "Nurpil", "D"),
    praeparat("77777", "Ohnepil", "D"),
  ].join(""),
  "OGD-Packungen.XML": [
    packung("11111", 1, "D"),
    packung("11111", 2, "A", "D"),
    packung("33333", 1, "E"),
    packung("55555", 1, "D"),
    packung("55555", 2, "B"),
    packung("66666", 1, "D"),
  ].join(""),
  "OGD-Deklarationen.XML": [
    deklaration("11111", 1, "S1"),
    deklaration("11111", 1, "S2"),
    deklaration("11111", 1, "H1", "HILFS"),
    deklaration("33333", 1, "S3"),
    // Ohne sauberen Namen kein Wirkstoff
    deklaration("66666", 1, "S9"),
  ].join(""),
  "OGD-Stoff-Synonyme.XML": [synonym("S1", "paracetamolum"), synonym("S2", "coffeinum"), synonym("S3", "ibuprofenum"), synonym("H1", "talcum"), synonym("S9", "xyz", "DE")].join(""),
};

const rahmen = (inhalt: string) => `<html><head><title>x</title><style>p{}</style></head><body>${inhalt}</body></html>`;
const PIL = rahmen(`
<p id="section1"><span>Information f&uuml;r Patientinnen und Patienten</span></p><p>Lesen Sie diese Packungsbeilage.</p>
<p id="section2"><span>Was ist Testin und wann wird es angewendet?</span></p><p>Gegen Schmerzen.</p>
<p id="section3"><span>Wann darf Testin nicht eingenommen werden?</span></p><p><span>&middot;</span>Bei Allergie.</p><p>&bull; Bei Leberschaden.</p>
<p id="section4"><span>Wie verwenden Sie Testin?</span></p><p>Erwachsene: 1&nbsp;Tablette, h&ouml;chstens 4 pro Tag.</p>
<table><tbody><tr><td><p>Alter<br />(Jahre)</p></td><td><p>Dosis</p></td></tr><tr><td><p>6-9</p></td><td><p>&frac12; Tablette &gt;3 Tage</p></td></tr></tbody></table>
<p id="section5"><span>Leer</span></p>
<script>alert(1)</script><p>Zum Schluss <b onclick="x()">fett</b> &foo; &#174;</p>`);
const SMPC = rahmen(`<p id="section1">Zusammensetzung</p><p>Paracetamol.</p><p id="section2">Dosierung/Anwendung</p><p>Siehe Tabelle.</p>`);

const dokumente = new Map([
  [adresse(1), PIL],
  [adresse(2), SMPC],
  [adresse(4), PIL],
  [adresse(5), SMPC],
  [adresse(8), PIL],
]);

// Zip mit einer Datei je Name, damit auch dieser Weg geprüft ist
function zip(dateien: Record<string, string>) {
  const lokal: Buffer[] = [];
  const verzeichnis: Buffer[] = [];
  let versatz = 0;
  for (const [name, inhalt] of Object.entries(dateien)) {
    const roh = Buffer.from(inhalt);
    const gepackt = deflateRawSync(roh);
    const n = Buffer.from(name);
    const kopf = Buffer.alloc(30);
    kopf.writeUInt32LE(0x04034b50, 0);
    kopf.writeUInt16LE(8, 8);
    kopf.writeUInt32LE(crc32(roh), 14);
    kopf.writeUInt32LE(gepackt.length, 18);
    kopf.writeUInt32LE(roh.length, 22);
    kopf.writeUInt16LE(n.length, 26);
    const eintrag = Buffer.alloc(46);
    eintrag.writeUInt32LE(0x02014b50, 0);
    eintrag.writeUInt16LE(8, 10);
    eintrag.writeUInt32LE(crc32(roh), 16);
    eintrag.writeUInt32LE(gepackt.length, 20);
    eintrag.writeUInt32LE(roh.length, 24);
    eintrag.writeUInt16LE(n.length, 28);
    eintrag.writeUInt32LE(versatz, 42);
    lokal.push(kopf, n, gepackt);
    verzeichnis.push(eintrag, n);
    versatz += 30 + n.length + gepackt.length;
  }
  const dir = Buffer.concat(verzeichnis);
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0);
  ende.writeUInt16LE(Object.keys(dateien).length, 10);
  ende.writeUInt32LE(dir.length, 12);
  ende.writeUInt32LE(versatz, 16);
  return Buffer.concat([...lokal, dir, ende]);
}

let ordner = "";
let aips = "";
let ogd = "";
beforeEach(() => {
  ordner = mkdtempSync(join(tmpdir(), "outpost-med-"));
  aips = join(ordner, "AipsDownload_20261201.xml");
  ogd = join(ordner, "ogd");
  mkdirSync(ogd);
  writeFileSync(aips, AIPS);
  for (const [n, x] of Object.entries(OGD)) writeFileSync(join(ogd, n), `<?xml version="1.0"?><n0:X xmlns:n0="u">${x}</n0:X>`);
});
afterEach(() => {
  vi.unstubAllEnvs();
  // Windows: Eine geöffnete Datenbank lässt sich nicht löschen
  try {
    rmSync(ordner, { recursive: true, force: true });
  } catch {
    // egal, liegt im Temp-Ordner
  }
});

const holerMit = (karte = dokumente) =>
  vi.fn(async (url: string | URL | Request) => {
    const t = karte.get(String(url));
    return t === undefined ? new Response("", { status: 404 }) : new Response(t);
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
const still = { log: () => {}, pause: 0, wartezeit: 0 };

describe("Import", () => {
  it("nimmt nur rezeptfreie Humanpräparate mit Patienteninformation, im Zweifel die strengere Kategorie", async () => {
    const holen = holerMit();
    const ziel = join(ordner, "medikamente.db");
    const r = await importieren({ aips, ogd, ziel, holen, ...still });
    expect(r).toEqual({ angelegt: 3, stand: "2026-11-30" });

    const db = medikamenteDb(ziel)!;
    // 22222 hat Rezept, 44444 ist ein Tierarzneimittel, 55555 hat eine Packung mit Rezept, 77777 hat keine Patienteninformation
    expect(db.liste().map((m) => m.id)).toEqual(["66666", "33333001", "11111"]);
    const testin = db.finden("11111")!;
    expect(testin).toMatchObject({
      name: "Testin® 500 mg & Mehr, Tabletten",
      // Hilfsstoffe zählen nicht
      wirkstoff: "Paracetamolum, Coffeinum",
      abgabe: "Rezeptfrei, Abgabe nach Fachberatung (D)",
      stand: "Quelle: Swissmedic AIPS, Stand 30.11.2026",
    });
    expect(db.finden("33333001")).toMatchObject({ wirkstoff: "Ibuprofenum", abgabe: "Rezeptfrei, Abgabe ohne Fachberatung (E)" });
    // Fachinformation der ganzen Zulassung; ohne sauberen Stoffnamen kein Wirkstoff
    expect(db.finden("33333001")!.fachtext.map((a) => a.titel)).toEqual(["Zusammensetzung", "Dosierung/Anwendung"]);
    const nurPil = db.finden("66666")!;
    expect(nurPil.wirkstoff).toBeUndefined();
    expect(nurPil.fachtext).toEqual([]);
    expect(db.finden("22222")).toBeNull();

    // Warnung nur bei der echten Überschrift «… nicht eingenommen werden?»
    expect(testin.abschnitte.map((a) => [a.titel, a.warnung])).toEqual([
      ["Was ist Testin und wann wird es angewendet?", false],
      ["Wann darf Testin nicht eingenommen werden?", true],
      ["Wie verwenden Sie Testin?", false],
      ["Leer", false],
    ]);
    // Fünf verschiedene Dokumente, jedes nur einmal geholt
    expect(holen).toHaveBeenCalledTimes(5);
  });

  it("macht aus dem Dokument reinen Text, auch aus Tabellen, und lässt kein HTML durch", async () => {
    const ziel = join(ordner, "medikamente.db");
    await importieren({ aips, ogd, ziel, holen: holerMit(), ...still });
    const t = medikamenteDb(ziel)!.finden("11111")!.abschnitte;
    expect(t[1].text).toBe("• Bei Allergie.\n• Bei Leberschaden.");
    const dosierung = t[2].text;
    expect(dosierung).toContain("Erwachsene: 1 Tablette, höchstens 4 pro Tag.");
    expect(dosierung).toContain("Alter (Jahre) | Dosis\n6-9 | ½ Tablette >3 Tage");
    // Skript und Tags sind weg; was die Quelle sagt, aber das Programm nicht kennt, bleibt sichtbar
    expect(dosierung).not.toMatch(/alert|<|onclick/);
    expect(JSON.stringify(t)).toContain("Zum Schluss fett &foo; ®");
  });

  it("nimmt eine Auswahl nach Namen und liest aus Zip-Dateien", async () => {
    const aipsZip = join(ordner, "aips.zip");
    const ogdZip = join(ordner, "ogd.zip");
    writeFileSync(aipsZip, zip({ "AipsDownload_20261201.xml": AIPS }));
    writeFileSync(ogdZip, zip(Object.fromEntries(Object.entries(OGD).map(([n, x]) => [`OGD/${n}`, `<a>${x}</a>`]))));
    const ziel = join(ordner, "auswahl.db");
    const holen = holerMit();
    expect((await importieren({ aips: aipsZip, ogd: ogdZip, ziel, nur: ["sirup"], holen, ...still })).angelegt).toBe(1);
    expect(medikamenteDb(ziel)!.liste().map((m) => m.id)).toEqual(["33333001"]);
    expect(holen).toHaveBeenCalledTimes(2);
  });

  it("bricht nach wiederholten Fehlern ab und macht danach mit den geholten Dokumenten weiter", async () => {
    const ziel = join(ordner, "medikamente.db");
    // Die ersten zwei Dokumente gehen, danach fällt der Dienst aus
    const geht = new Set([adresse(8), adresse(4)]);
    const holen = vi.fn(async (url: string | URL | Request) =>
      geht.has(String(url)) ? new Response(PIL) : new Response("", { status: 503 }),
    ) as unknown as typeof fetch;
    await expect(importieren({ aips, ogd, ziel, holen, fehlerMax: 2, ...still })).rejects.toThrow(/Abbruch/);
    // Keine halbe Datenbank an der Stelle der richtigen
    expect(medikamenteDb(ziel)).toBeNull();
    expect(medikamenteDb(`${ziel}.neu`)).toBeNull();

    const nochmals = holerMit();
    expect((await importieren({ aips, ogd, ziel, holen: nochmals, ...still })).angelegt).toBe(3);
    // Zwei Dokumente standen schon im Zwischenspeicher
    expect(nochmals).toHaveBeenCalledTimes(3);
  });
});

describe("Abschnitte", () => {
  it("zerlegt nach den Überschriften mit id und kennt Warnungen nur aus Überschriften", () => {
    expect(abschnitte(PIL).map((a) => a.titel)).toEqual([
      "Information für Patientinnen und Patienten",
      "Was ist Testin und wann wird es angewendet?",
      "Wann darf Testin nicht eingenommen werden?",
      "Wie verwenden Sie Testin?",
      "Leer",
    ]);
    expect(text("<p>a&nbsp;&amp;&lt;b</p><p>c</p>")).toBe("a &<b\nc");
    expect(istWarnung("Wann dürfen Dafalgan Brausetabletten nicht eingenommen werden?")).toBe(true);
    expect(istWarnung("Wann ist bei der Einnahme von X Vorsicht geboten?")).toBe(false);
    expect(istWarnung("Wie verwenden Sie X?")).toBe(false);
  });
});

// Echtbetrieb wie in echtbetrieb.test.ts: Lager aus Cevi OS, kein Beispiel
async function echt() {
  const personen = personenSpeicher();
  personen.abgleichen([{ id: "e", name: "e", ceviName: null, entwickler: true }]);
  personen.fingerSpeichern("e");
  const sim = simulation({ personen, cevi: ceviZugang("https://cevi.example", "schluessel", (async () => Response.json([])) as typeof fetch), netz: () => "kabel" });
  const a = app(sim, false);
  sim.ausfuehren({ art: "finger", person: "e" });
  const cookie = (await a.request("/api/koffer/finger", { method: "POST", headers: JSON_KOPF })).headers.get("Set-Cookie")!.split(";")[0];
  return { sim, holen: (pfad: string) => a.request(pfad, { headers: { Cookie: cookie } }) };
}

describe("Medikamente im Echtbetrieb", () => {
  it("liest aus der Datenbank, sucht nach Name, Wirkstoff und Anwendung und zeigt nie Beispiele", async () => {
    const ziel = join(ordner, "medikamente.db");
    await importieren({ aips, ogd, ziel, holen: holerMit(), ...still });
    vi.stubEnv("OUTPOST_MEDIKAMENTE", ziel);
    const { sim, holen } = await echt();
    expect(sim.status().offen).not.toContain("wissen");

    const treffer = async (q: string) => (await (await holen(`/api/wissen/suche?q=${encodeURIComponent(q)}&in=medikamente`)).json()).treffer;
    expect((await treffer("testin"))[0]).toEqual({
      art: "medikamente",
      titel: "Testin® 500 mg & Mehr, Tabletten",
      text: "Paracetamolum, Coffeinum",
      ziel: "/wissen/medikamente/11111",
    });
    expect((await treffer("COFFEINUM")).map((t: { ziel: string }) => t.ziel)).toEqual(["/wissen/medikamente/11111"]);
    expect((await treffer("schmerzen")).length).toBe(3);
    // Die Beispielmedikamente und die Beispieldokumente gibt es hier nicht
    expect(await treffer("muster")).toEqual([]);
    const alle = (await (await holen("/api/wissen/suche?q=grundlagen")).json()).treffer;
    expect(alle).toEqual([]);

    const m = await (await holen("/api/wissen/medikamente/11111")).json();
    expect(m.abschnitte).toHaveLength(4);
    expect((await holen("/api/wissen/medikamente/22222")).status).toBe(404);
    expect((await (await holen("/api/wissen/zuletzt")).json()).eintraege[0].titel).toBe("Testin® 500 mg & Mehr, Tabletten");
    // Gesundheitsdaten und die Beispieldokumente bleiben zu
    for (const pfad of ["/api/wissen/abgaben", "/api/wissen/teilnehmende", "/api/wissen/wiki", "/api/wissen/dokumente/grundlagen"]) {
      expect((await holen(pfad)).status, pfad).toBe(501);
    }
    expect((await holen("/api/wissen/erste-hilfe/blutung")).status).toBe(200);
  });

  it("antwortet ohne Datenbank mit «nicht angebunden», nur Erste Hilfe geht", async () => {
    vi.stubEnv("OUTPOST_MEDIKAMENTE", join(ordner, "gibt-es-nicht.db"));
    const { holen } = await echt();
    const r = await holen("/api/wissen/medikamente/beispiramol");
    expect(r.status).toBe(501);
    expect((await r.json()).code).toBe("NICHT_ANGEBUNDEN");
    expect((await (await holen("/api/wissen/suche?q=muster")).json()).treffer).toEqual([]);
    expect((await holen("/api/wissen/erste-hilfe")).status).toBe(200);
  });
});
