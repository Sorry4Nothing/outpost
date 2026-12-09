// Personen und ihre Fingerabdrücke, dauerhaft auf dem Koffer. Rollen stehen nie hier: Die kommen mit dem Lager.
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { ceviHolen, type CeviLager, type Mitglied } from "./cevi.ts";

const person = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(100),
  ceviName: z.string().max(100).nullable(),
  entwickler: z.boolean(),
});
export type Person = z.infer<typeof person>;

// Antwort von GET /api/v1/koffer/personen. Sie enthält immer alle Entwickler: Eine Liste ohne ist kaputt und
// würde alle aussperren.
const antwort = z.object({
  personen: z.array(person).max(5000).refine((l) => l.some((p) => p.entwickler), "kein Entwickler in der Liste"),
});

export type Speicher = ReturnType<typeof personenSpeicher>;
// Das Lager auf dem Koffer, samt Rollen: bleibt über einen Neustart und gilt offline
export type GeholtesLager = CeviLager & { geholt: string; mitglieder: Mitglied[] };

// Echte und erfundene Personen nie in derselben Datei. Ohne STATE_DIRECTORY (Entwicklung) nur im Speicher.
export function ablage(env = process.env) {
  const echt = Boolean(env.OUTPOST_CEVI_URL && env.OUTPOST_CEVI_SCHLUESSEL);
  const datei = env.STATE_DIRECTORY && join(env.STATE_DIRECTORY, echt ? "personen.db" : "beispiel.db");
  return { echt, datei };
}

export function personenSpeicher(datei = ":memory:") {
  const db = new DatabaseSync(datei);
  db.exec(`CREATE TABLE IF NOT EXISTS person (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, cevi_name TEXT,
    entwickler INTEGER NOT NULL, finger INTEGER NOT NULL DEFAULT 0, vorlage BLOB)`);
  db.exec("CREATE TABLE IF NOT EXISTS lager (daten TEXT NOT NULL)");

  const SPALTEN = "SELECT id, name, cevi_name AS ceviName, entwickler, finger FROM person";
  const lesen = (z: Record<string, unknown>) => ({
    id: z.id as string,
    name: z.name as string,
    ceviName: z.ceviName as string | null,
    entwickler: z.entwickler === 1,
    finger: z.finger === 1,
  });

  return {
    alle: () => db.prepare(`${SPALTEN} ORDER BY rowid`).all().map(lesen),
    lager(): GeholtesLager | null {
      const zeile = db.prepare("SELECT daten FROM lager").get();
      return zeile ? (JSON.parse(zeile.daten as string) as GeholtesLager) : null;
    },
    lagerSpeichern(lager: GeholtesLager | null) {
      db.exec("DELETE FROM lager");
      if (lager) db.prepare("INSERT INTO lager (daten) VALUES (?)").run(JSON.stringify(lager));
    },
    finden(id: string) {
      const zeile = db.prepare(`${SPALTEN} WHERE id = ?`).get(id);
      return zeile ? lesen(zeile) : undefined;
    },
    // «vorlage» ist der Abdruck vom Sensor; die Simulation hat keinen
    fingerSpeichern(id: string, vorlage: Buffer | null = null) {
      db.prepare("UPDATE person SET finger = 1, vorlage = COALESCE(?, vorlage) WHERE id = ?").run(vorlage, id);
    },
    fingerLoeschen(id: string) {
      db.prepare("UPDATE person SET finger = 0, vorlage = NULL WHERE id = ?").run(id);
    },
    vorlage(id: string) {
      const zeile = db.prepare("SELECT vorlage FROM person WHERE id = ?").get(id);
      return zeile?.vorlage ? Buffer.from(zeile.vorlage as Uint8Array) : null;
    },
    vorlagen: () =>
      db
        .prepare("SELECT id, vorlage FROM person WHERE vorlage IS NOT NULL")
        .all()
        .map((z) => ({ id: z.id as string, vorlage: Buffer.from(z.vorlage as Uint8Array) })),
    // Die Liste ist vollständig. Wer fehlt, bleibt nur mit Fingerabdruck, und nie als Entwickler.
    abgleichen(liste: Person[]) {
      const ein = db.prepare(`INSERT INTO person (id, name, cevi_name, entwickler) VALUES (?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET name = excluded.name, cevi_name = excluded.cevi_name, entwickler = excluded.entwickler`);
      db.exec("BEGIN");
      try {
        const da = new Set(liste.map((p) => p.id));
        for (const p of db.prepare("SELECT id FROM person").all()) {
          if (!da.has(p.id as string)) db.prepare("UPDATE person SET entwickler = 0 WHERE id = ?").run(p.id as string);
        }
        for (const p of db.prepare("SELECT id FROM person WHERE finger = 0").all()) {
          if (!da.has(p.id as string)) db.prepare("DELETE FROM person WHERE id = ?").run(p.id as string);
        }
        for (const p of liste) ein.run(p.id, p.name, p.ceviName, p.entwickler ? 1 : 0);
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

// Holt die Personen aus Cevi OS
export async function abgleichen(speicher: Speicher, url: string, schluessel: string, holen = fetch) {
  const { personen } = antwort.parse(await ceviHolen(url, schluessel, "/api/v1/koffer/personen", holen));
  speicher.abgleichen(personen);
  return personen.length;
}
