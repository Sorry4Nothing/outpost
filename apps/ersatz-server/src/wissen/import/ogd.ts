// Swissmedic OGD (Open Government Data): welche Präparate rezeptfrei sind und welche Wirkstoffe sie enthalten.
// Abgabekategorien (OGD-User-Defined-Codes, SUPL_CATEGORY): A, A+, B, B/D = ärztliche Verschreibung nötig;
// D = Abgabe nach Fachberatung, E = Abgabe ohne Fachberatung. Rezeptfrei sind nur D und E.
import { datensaetze, feld, oeffnen } from "./quellen.ts";

export type Praeparat = { name: string; atc: string | null; anwendung: string | null; kategorie: string };
export type Auswahl = {
  // Präparat nach Zulassungsnummer (5 Stellen)
  praeparate: Map<string, Praeparat>;
  // Zulassungsnummer oder «Nummer/Sequenz» -> Abgabekategorien der zugelassenen Packungen
  kategorien: Map<string, Set<string>>;
  // Zulassungsnummer oder «Nummer/Sequenz» -> Wirkstoffe in der Reihenfolge der Deklaration
  stoffe: Map<string, string[]>;
};

const REZEPTFREI = new Set(["D", "E"]);
const ZUGELASSEN = "Z";

const sammeln = <T>(m: Map<string, T[]>, k: string, v: T) => {
  const l = m.get(k);
  if (!l) m.set(k, [v]);
  else if (!l.includes(v)) l.push(v);
};

export async function ogdLesen(pfad: string): Promise<Auswahl> {
  const praeparate = new Map<string, Praeparat>();
  for await (const p of datensaetze(oeffnen(pfad, "OGD-Praeparate.XML"), "PRAEPARAT")) {
    const nr = feld(p, "ZULASSUNGSNUMMER");
    const name = feld(p, "PRAEPARATENAME");
    // Nur Humanarzneimittel (HAM), zugelassen, rezeptfrei
    if (!nr || !name || praeparate.has(nr)) continue;
    if (feld(p, "VERWENDUNG") !== "HAM" || feld(p, "ZULASSUNGSSTATUS") !== ZUGELASSEN) continue;
    const kategorie = feld(p, "ABGABEKATEGORIE") ?? "";
    if (!REZEPTFREI.has(kategorie)) continue;
    praeparate.set(nr, { name, atc: feld(p, "ATC_CODE"), anwendung: feld(p, "ANWENDUNGSGEBIET"), kategorie });
  }

  // Die Kategorie kann je Packung abweichen: Wer nur eine verschreibungspflichtige Packung hat, fliegt später raus
  const kategorien = new Map<string, Set<string>>();
  for await (const p of datensaetze(oeffnen(pfad, "OGD-Packungen.XML"), "PACKUNG")) {
    const nr = feld(p, "ZULASSUNGSNUMMER");
    if (!nr || !praeparate.has(nr) || feld(p, "ZULASSUNGSSTATUS") !== ZUGELASSEN) continue;
    const kat = feld(p, "ABGABEKATEGORIE");
    if (!kat) continue;
    for (const k of [nr, `${nr}/${Number(feld(p, "SEQUENZNUMMER"))}`]) {
      (kategorien.get(k) ?? kategorien.set(k, new Set()).get(k)!).add(kat);
    }
  }

  const ids = new Map<string, string[]>();
  for await (const d of datensaetze(oeffnen(pfad, "OGD-Deklarationen.XML"), "DEKLARATION")) {
    const nr = feld(d, "ZULASSUNGSNUMMER");
    const stoff = feld(d, "STOFF_ID");
    if (!nr || !stoff || !praeparate.has(nr) || feld(d, "STOFFKATEGORIE") !== "WIRKS") continue;
    sammeln(ids, nr, stoff);
    sammeln(ids, `${nr}/${Number(feld(d, "SEQUENZNUMMER"))}`, stoff);
  }

  // Namen der Stoffe: lateinische Bezeichnung («LN»), bei mehreren die erste
  const gebraucht = new Set([...ids.values()].flat());
  const namen = new Map<string, { nr: number; name: string }>();
  for await (const s of datensaetze(oeffnen(pfad, "OGD-Stoff-Synonyme.XML"), "SYNONYME")) {
    const id = feld(s, "STOFF_ID");
    const name = feld(s, "STOFFSYNONYM");
    if (!id || !name || !gebraucht.has(id) || feld(s, "SYNONYM_CODE") !== "LN") continue;
    const nr = Number(feld(s, "LAUFENDE_NR"));
    if (!namen.has(id) || nr < namen.get(id)!.nr) namen.set(id, { nr, name });
  }
  const stoffe = new Map<string, string[]>();
  for (const [k, liste] of ids) {
    // Ohne sauberen Namen kein Wirkstoff: lieber weglassen als raten
    const n = liste.map((id) => namen.get(id)?.name).filter((x): x is string => !!x);
    if (n.length === liste.length) stoffe.set(k, n.map((x) => x[0].toUpperCase() + x.slice(1)));
  }
  return { praeparate, kategorien, stoffe };
}

// «43838001» ist Zulassungsnummer 43838, Sequenz 1; «46206» die ganze Zulassung
export function zulassung(id: string, o: Auswahl) {
  const nr = id.slice(0, 5);
  const praeparat = o.praeparate.get(nr);
  if (!praeparat || !/^\d{5}(\d{3})?$/.test(id)) return null;
  const schluessel = id.length === 8 ? `${nr}/${Number(id.slice(5))}` : nr;
  // Gibt es zur Sequenz keine eigene Angabe, gilt die der ganzen Zulassung
  const kats = o.kategorien.get(schluessel) ?? o.kategorien.get(nr) ?? new Set([praeparat.kategorie]);
  // Im Zweifel die strengere: Eine einzige Packung mit Rezept schliesst das Präparat aus
  if ([...kats].some((k) => !REZEPTFREI.has(k))) return null;
  const kategorie = kats.has("D") ? "D" : kats.has("E") ? "E" : null;
  if (!kategorie) return null;
  return { ...praeparat, kategorie, wirkstoffe: o.stoffe.get(schluessel) ?? o.stoffe.get(nr) ?? [] };
}
