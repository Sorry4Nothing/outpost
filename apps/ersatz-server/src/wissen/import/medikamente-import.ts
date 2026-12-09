// Baut die Medikamentendatenbank aus Swissmedic AIPS (Verzeichnis der Dokumente) und OGD (Rezeptfreiheit, Wirkstoffe).
// Die Texte holt der Import als öffentliche HTML-Dateien, gedrosselt und mit Wiederaufnahme. Läuft einmal, nicht im Betrieb:
//   sudo node medikamente-import.ts --aips <AIPS-Zip oder XML> --ogd <OGD-Zip oder Ordner> [--ziel <Datei>] [--nur a,b] [--max n]
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { DB_PFAD, type MedAbschnitt, SCHEMA } from "../medikamente-db.ts";
import { abschnitte, type Abschnitt, unbekannt } from "./html.ts";
import { ogdLesen, zulassung } from "./ogd.ts";
import { aipsOeffnen, datensaetze, feld } from "./quellen.ts";

// Nur diese Adressen holt der Import, was auch im Verzeichnis steht
const ADRESSE = /^https:\/\/files\.refdata\.ch\/simis-public-prod\/MedicinalDocuments\/([0-9a-f]{16,64})-de\.html$/;
const MAX_BYTES = 8_000_000;
const AGENT = "Outpost-Import/1.0";

type Dok = { url: string; name: string };
type Eintrag = { id: string; name: string; pil: Dok; fach: Dok | null };

export type Optionen = {
  aips: string;
  ogd: string;
  ziel?: string;
  nur?: string[];
  max?: number;
  // Abstand zwischen zwei Abrufen und Wartezeit nach einem Fehler, in ms
  pause?: number;
  wartezeit?: number;
  // So viele Dokumente in Folge dürfen fehlschlagen, danach bricht der Import ab
  fehlerMax?: number;
  holen?: typeof fetch;
  log?: (s: string) => void;
  // Für den Server: abbrechen, und wie weit der Import ist (Einträge fertig, Einträge gesamt)
  signal?: AbortSignal;
  fortschritt?: (fertig: number, gesamt: number) => void;
};

// «Wann dürfen … nicht eingenommen werden?»: echte Überschriften der Patienteninformation, nichts Abgeleitetes
export const istWarnung = (titel: string) =>
  /\bnicht\b.*\b(eingenommen|angewendet|angewandt|verwendet|gebraucht|genommen|einzunehmen|anzuwenden|verabreicht)\b/i.test(titel);

// Manche Namen enden auf «(Zul.-Nr: 46206)»: Das gehört nicht in die Anzeige
const sauber = (n: string) => n.replace(/\s*\(Zul\.?-?\s*Nr\.?:?\s*\d+\)/i, "").replace(/\s+/g, " ").trim();

// Der erste Abschnitt ist oft nur der Kopf (Name, Firma, «Lesen Sie diese Packungsbeilage …») und keine Frage wie «Was ist X?»
const istKopf = (a: Abschnitt) => !a.titel.endsWith("?") && a.text.length < 700;

// Die Fachinformation beginnt mit «Zusammensetzung»; steht davor nur ein Kopf (Name, Firma), fällt er weg
const ohneKopfFach = (a: Abschnitt[]) => (a.length > 1 && !/^Zusammensetzung/i.test(a[0].titel) && a.some((x) => /^Zusammensetzung/i.test(x.titel)) ? a.slice(1) : a);

async function verzeichnis(aips: string) {
  const dokumente = new Map<string, { PIL?: Dok; SmPC?: Dok }>();
  let stand = "";
  for await (const b of datensaetze(aipsOeffnen(aips), "MedicinalDocumentsBundle")) {
    if (feld(b, "Domain") !== "Human") continue;
    const typ = feld(b, "Type");
    const id = /<RegulatedAuthorization>\s*<Identifier>(\d+)<\/Identifier>/.exec(b)?.[1];
    const de = /<AttachedDocument>\s*<Language>de<\/Language>([\s\S]*?)<\/AttachedDocument>/.exec(b)?.[1];
    const url = de && /<ContentType>text\/html<\/ContentType>\s*<Url>([^<]*)<\/Url>/.exec(de)?.[1];
    if (!id || (typ !== "PIL" && typ !== "SmPC") || !url || !ADRESSE.test(url)) continue;
    const eintrag = dokumente.get(id) ?? dokumente.set(id, {}).get(id)!;
    eintrag[typ] = { url, name: sauber(feld(de, "Description") ?? "") };
    stand = [stand, feld(b, "Date")?.slice(0, 10) ?? ""].sort().at(-1)!;
  }
  return { dokumente, stand };
}

export async function importieren(o: Optionen) {
  const log = o.log ?? console.log;
  const ziel = o.ziel ?? DB_PFAD;
  const ogd = await ogdLesen(o.ogd);
  log(`OGD: ${ogd.praeparate.size} rezeptfreie Humanpräparate (D, E)`);
  const { dokumente, stand } = await verzeichnis(o.aips);
  if (!stand) throw new Error("Im AIPS-Verzeichnis steht kein Datum");

  const eintraege: (Eintrag & NonNullable<ReturnType<typeof zulassung>>)[] = [];
  let ohnePil = 0;
  for (const [id, d] of dokumente) {
    const z = zulassung(id, ogd);
    if (!z) continue;
    if (!d.PIL) {
      ohnePil++;
      continue;
    }
    // Die Fachinformation steht beim selben Eintrag oder bei der ganzen Zulassung
    const fach =
      d.SmPC ?? dokumente.get(id.slice(0, 5))?.SmPC ?? [...dokumente].find(([k, v]) => k.startsWith(id.slice(0, 5)) && v.SmPC)?.[1].SmPC ?? null;
    eintraege.push({ ...z, id, name: d.PIL.name || z.name, pil: d.PIL, fach });
  }
  eintraege.sort((a, b) => a.name.localeCompare(b.name, "de"));
  const nur = (o.nur ?? []).map((n) => n.toLowerCase());
  const auswahl = eintraege.filter((e) => !nur.length || nur.some((n) => e.name.toLowerCase().includes(n))).slice(0, o.max ?? Infinity);
  log(`AIPS: ${eintraege.length} rezeptfreie Einträge mit Patienteninformation (ohne sie: ${ohnePil}), Stand ${stand}; geholt werden ${auswahl.length}`);

  const cacheDir = `${ziel}.cache`;
  mkdirSync(cacheDir, { recursive: true });
  const holen = o.holen ?? fetch;
  let letzter = 0;
  let fehlerfolge = 0;
  let abgerufen = 0;
  const pause = o.pause ?? 220;
  const wartezeit = o.wartezeit ?? 3000;

  // Ein Dokument aus dem Zwischenspeicher oder aus dem Netz; null, wenn es das Dokument nicht (mehr) gibt
  async function dokument(d: Dok): Promise<Abschnitt[] | null> {
    const datei = join(cacheDir, `${ADRESSE.exec(d.url)![1]}.json`);
    if (existsSync(datei)) return JSON.parse(readFileSync(datei, "utf8"));
    for (let versuch = 0; ; versuch++) {
      const warten = letzter + pause - Date.now();
      if (warten > 0) await new Promise((r) => setTimeout(r, warten));
      letzter = Date.now();
      try {
        const r = await holen(d.url, { headers: { "User-Agent": AGENT }, redirect: "error", signal: AbortSignal.timeout(30_000) });
        if (r.status === 404 || r.status === 410) return null;
        if (!r.ok) throw new Error(`Antwort ${r.status}`);
        const roh = Buffer.from(await r.arrayBuffer());
        if (roh.length > MAX_BYTES) throw new Error("Dokument zu gross");
        const teile = abschnitte(roh.toString("utf8")).filter((a) => a.text);
        if (!teile.length) throw new Error("Kein Abschnitt gefunden");
        writeFileSync(datei, JSON.stringify(teile));
        fehlerfolge = 0;
        abgerufen++;
        if (abgerufen % 25 === 0) log(`${abgerufen} Dokumente geholt`);
        return teile;
      } catch (e) {
        if (versuch >= 2) {
          // Wiederholte Fehler: Der Dienst ist weg oder sperrt uns, nicht weitermachen
          if (++fehlerfolge >= (o.fehlerMax ?? 5)) throw new Error(`Abbruch nach ${fehlerfolge} Fehlern in Folge: ${(e as Error).message}`, { cause: e });
          log(`Übersprungen (${(e as Error).message}): ${d.name}`);
          return null;
        }
        await new Promise((r) => setTimeout(r, wartezeit * (versuch + 1)));
      }
    }
  }

  const neu = `${ziel}.neu`;
  mkdirSync(dirname(ziel), { recursive: true });
  rmSync(neu, { force: true });
  const db = new DatabaseSync(neu);
  let angelegt = 0;
  try {
    db.exec("PRAGMA journal_mode = DELETE");
    db.exec(SCHEMA);
    const einfuegen = db.prepare(
      "INSERT INTO medikament (id, name, wirkstoff, abgabe, anwendung, such, patienten, fach) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const mit = (a: Abschnitt[], warnen: boolean): MedAbschnitt[] => a.map((x) => ({ ...x, warnung: warnen && istWarnung(x.titel) }));
    db.exec("BEGIN");
    let nr = 0;
    for (const e of auswahl) {
      if (o.signal?.aborted) throw new Error("Abgebrochen");
      o.fortschritt?.(nr++, auswahl.length);
      const pil = await dokument(e.pil);
      if (!pil) continue;
      const fach = e.fach ? await dokument(e.fach) : null;
      const patienten = mit(pil.filter((a, i) => i > 0 || !istKopf(a)), true);
      const wirkstoff = e.wirkstoffe.length ? e.wirkstoffe.slice(0, 6).join(", ") + (e.wirkstoffe.length > 6 ? " u. a." : "") : null;
      const abgabe =
        e.kategorie === "E" ? "Rezeptfrei, Abgabe ohne Fachberatung (E)" : "Rezeptfrei, Abgabe nach Fachberatung (D)";
      const such = [e.name, wirkstoff, e.anwendung].filter(Boolean).join(" ").toLowerCase().replace(/[®™]/g, "");
      einfuegen.run(e.id, e.name, wirkstoff, abgabe, e.anwendung, such, JSON.stringify(patienten), JSON.stringify(mit(ohneKopfFach(fach ?? []), false)));
      angelegt++;
    }
    db.exec("COMMIT");
    const meta = db.prepare("INSERT INTO meta (schluessel, wert) VALUES (?, ?)");
    meta.run("stand", stand);
    meta.run("anzahl", String(angelegt));
    db.exec("VACUUM");
  } catch (e) {
    db.close();
    rmSync(neu, { force: true });
    throw e;
  }
  db.close();
  // Lesbar für den Dienst, geschrieben nur von root; erst fertig, dann an die Stelle der alten Datei
  chmodSync(neu, 0o644);
  renameSync(neu, ziel);
  rmSync(cacheDir, { recursive: true, force: true });
  if (unbekannt.size) log(`Unbekannte Zeichenkürzel im Text (stehen unverändert da): ${[...unbekannt].join(" ")}`);
  log(`Fertig: ${angelegt} Medikamente nach ${ziel}`);
  return { angelegt, stand };
}

if (process.argv[1]?.endsWith("medikamente-import.ts")) {
  const { values: v } = parseArgs({
    options: {
      aips: { type: "string" },
      ogd: { type: "string" },
      ziel: { type: "string" },
      nur: { type: "string" },
      max: { type: "string" },
    },
  });
  if (!v.aips || !v.ogd) {
    console.error("Aufruf: node medikamente-import.ts --aips <AIPS-Zip oder XML> --ogd <OGD-Zip oder Ordner> [--ziel <Datei>] [--nur a,b] [--max n]");
    process.exit(2);
  }
  importieren({ aips: v.aips, ogd: v.ogd, ziel: v.ziel, nur: v.nur?.split(","), max: v.max ? Number(v.max) : undefined }).catch((e: Error) => {
    console.error(`Import fehlgeschlagen: ${e.message}`);
    process.exit(1);
  });
}
