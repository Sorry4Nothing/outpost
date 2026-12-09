// Die Medikamentendatenbank (SQLite, vom Import geschrieben, hier nur gelesen): Swissmedic AIPS und OGD
import { DatabaseSync } from "node:sqlite";

export const DB_PFAD = "/opt/outpost/daten/medikamente.db";
// Der Name kommt nur aus der Umgebung des Servers, nie aus einer Anfrage
export const medikamentePfad = () => process.env.OUTPOST_MEDIKAMENTE ?? DB_PFAD;

export const SCHEMA = `
CREATE TABLE meta (schluessel TEXT PRIMARY KEY, wert TEXT NOT NULL);
CREATE TABLE medikament (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  wirkstoff TEXT,
  abgabe TEXT NOT NULL,
  anwendung TEXT,
  such TEXT NOT NULL,
  patienten TEXT NOT NULL,
  fach TEXT NOT NULL
) WITHOUT ROWID;
`;

export type MedAbschnitt = { titel: string; text: string; warnung: boolean };
export type Medikament = {
  id: string;
  name: string;
  wirkstoff?: string;
  abgabe: string;
  stand: string;
  abschnitte: MedAbschnitt[];
  fachtext: MedAbschnitt[];
};
// Was die Suche braucht: «such» ist klein geschrieben und enthält Name, Wirkstoff und Anwendungsgebiet
export type MedKurz = { id: string; name: string; wirkstoff?: string; anwendung?: string; such: string };
export type MedQuelle = { liste(): MedKurz[]; finden(id: string): Medikament | null };

const datum = (iso: string) => iso.split("-").reverse().join(".");

// Fehlt die Datei oder ist sie kaputt, gibt es null: Dann gilt «noch nicht angebunden» (Echtbetrieb) oder das Beispiel
export function medikamenteDb(pfad: string): MedQuelle | null {
  try {
    const db = new DatabaseSync(pfad, { readOnly: true });
    const meta = new Map(db.prepare("SELECT schluessel, wert FROM meta").all().map((r) => [r.schluessel, r.wert] as const));
    const stand = `Quelle: Swissmedic AIPS, Stand ${datum(String(meta.get("stand")))}`;
    const einzeln = db.prepare("SELECT * FROM medikament WHERE id = ?");
    const alle = db.prepare("SELECT id, name, wirkstoff, anwendung, such FROM medikament ORDER BY name");
    return {
      liste: () =>
        alle.all().map((r) => ({
          id: String(r.id),
          name: String(r.name),
          ...(r.wirkstoff ? { wirkstoff: String(r.wirkstoff) } : {}),
          ...(r.anwendung ? { anwendung: String(r.anwendung) } : {}),
          such: String(r.such),
        })),
      finden(id) {
        const r = einzeln.get(id);
        if (!r) return null;
        return {
          id: String(r.id),
          name: String(r.name),
          ...(r.wirkstoff ? { wirkstoff: String(r.wirkstoff) } : {}),
          abgabe: String(r.abgabe),
          stand,
          abschnitte: JSON.parse(String(r.patienten)),
          fachtext: JSON.parse(String(r.fach)),
        };
      },
    };
  } catch (e) {
    if ((e as { code?: string }).code !== "ERR_SQLITE_ERROR" || !/unable to open/.test((e as Error).message)) {
      console.warn("Medikamentendatenbank nicht lesbar:", (e as Error).message);
    }
    return null;
  }
}
