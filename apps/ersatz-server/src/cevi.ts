// Cevi OS, Schnittstelle für den Koffer: Personen, Lager und wer darin welche Rolle hat. Nur lesen.
import { z } from "zod";

// Der Geräte-Schlüssel geht nur über HTTPS und folgt keiner Weiterleitung
export async function ceviHolen(url: string, schluessel: string, pfad: string, holen = fetch) {
  const ziel = new URL(pfad, url);
  if (ziel.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(ziel.hostname)) {
    throw new Error("Cevi OS nur über https");
  }
  const r = await holen(ziel, {
    headers: { Authorization: `Bearer ${schluessel}` },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`Cevi OS antwortet mit ${r.status}`);
  return (await r.json()) as unknown;
}

const tag = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
// Freier Text aus Cevi OS, nie vertrauenswürdig: Steuerzeichen weg, gekürzt; was nicht passt, gilt als fehlend
const text = (max: number) =>
  z
    .string()
    // eslint-disable-next-line no-control-regex
    .transform((s) => s.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) || null)
    .nullish()
    .catch(null);
const lager = z
  .array(
    z.object({
      id: z.string().min(1).max(40),
      titel: z.string().min(1).max(200),
      von: tag,
      bis: tag,
      // Lagerort und Adresse liefert Cevi OS demnächst; bis dahin fehlen sie
      ort: text(100),
      adresse: text(200),
    }),
  )
  .max(200);
const mitglieder = z
  .array(
    z.object({
      personId: z.string().min(1).max(64),
      rolle: z.enum(["lagerleitung", "leitung", "team", "lesen"]),
      sanitaet: z.boolean(),
    }),
  )
  .max(500);

export type CeviLager = z.infer<typeof lager>[number];
export type Mitglied = z.infer<typeof mitglieder>[number];
export type Cevi = ReturnType<typeof ceviZugang>;

export function ceviZugang(url: string, schluessel: string, holen = fetch) {
  return {
    lager: async () => lager.parse(await ceviHolen(url, schluessel, "/api/v1/koffer/lager", holen)),
    mitglieder: async (id: string) =>
      mitglieder.parse(await ceviHolen(url, schluessel, `/api/v1/koffer/lager/${encodeURIComponent(id)}/mitglieder`, holen)),
  };
}
