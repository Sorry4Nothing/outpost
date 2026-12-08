// Personen und ihre Fingerabdrücke, dauerhaft auf dem Koffer. Rollen stehen nie hier: Die kommen mit dem Lager.
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";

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

export function personenSpeicher(datei = ":memory:") {
  const db = new DatabaseSync(datei);
  db.exec(`CREATE TABLE IF NOT EXISTS person (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, cevi_name TEXT,
    entwickler INTEGER NOT NULL, finger INTEGER NOT NULL DEFAULT 0)`);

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
    finden(id: string) {
      const zeile = db.prepare(`${SPALTEN} WHERE id = ?`).get(id);
      return zeile ? lesen(zeile) : undefined;
    },
    fingerSpeichern(id: string) {
      db.prepare("UPDATE person SET finger = 1 WHERE id = ?").run(id);
    },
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

// Holt die Personen aus Cevi OS. Der Geräte-Schlüssel geht nur über HTTPS und folgt keiner Weiterleitung.
export async function abgleichen(speicher: Speicher, url: string, schluessel: string, holen = fetch) {
  const ziel = new URL("/api/v1/koffer/personen", url);
  if (ziel.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(ziel.hostname)) {
    throw new Error("Cevi OS nur über https");
  }
  const r = await holen(ziel, {
    headers: { Authorization: `Bearer ${schluessel}` },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`Cevi OS antwortet mit ${r.status}`);
  const { personen } = antwort.parse(await r.json());
  speicher.abgleichen(personen);
  return personen.length;
}
