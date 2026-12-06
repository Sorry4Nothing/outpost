// Liest die HAL-Antworten von eCamp und gibt nur heraus, was die Oberfläche zeigt.
// Texte aus eCamp sind fremde Eingaben: HTML wird zu reinem Text, Farben werden geprüft.
import type { Ecamp, Hal, Sammlung } from "./daten.ts";

const alle = (s: Sammlung) => s._embedded.items;
const ziel = (h: Hal, name: string) => h._links[name]?.href;
const eintrag = (s: Sammlung, href?: string) => alle(s).find((h) => h._links.self!.href === href);
const mit = (s: Sammlung, link: string, href?: string) => alle(s).filter((h) => ziel(h, link) === href);

const ENTITAETEN: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

export function reinerText(html: unknown): string {
  return String(html ?? "")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<br\s*\/?>|<\/(p|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name) => ENTITAETEN[name])
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const person = (e: Ecamp, h: Hal) =>
  eintrag(e.camp_collaborations, ziel(h, "campCollaboration"))?._embedded?.user?.displayName;
const personen = (e: Ecamp, liste: Hal[]) => liste.map((h) => person(e, h)).filter((n) => n !== undefined);

function kategorie(e: Ecamp, aktivitaet: Hal) {
  const k = eintrag(e.categories, ziel(aktivitaet, "category"));
  const farbe = String(k?.color);
  return {
    name: String(k?.name ?? ""),
    kuerzel: String(k?.short ?? ""),
    farbe: /^#[0-9a-f]{6}$/i.test(farbe) ? farbe : "#6E716C",
  };
}

// «2027-07-05T09:30»: eCamp meint damit die Ortszeit, also nie in eine Zeitzone umrechnen
const minute = (wert: unknown) => String(wert).slice(0, 16);

export const lagertage = (e: Ecamp) => alle(e.days).map((d) => String(d.start).slice(0, 10)).sort();

// jetzt: «2027-07-05T10:00»
export function tagesprogramm(e: Ecamp, datum: string, jetzt: string) {
  const tag = alle(e.days).find((d) => String(d.start).startsWith(datum));
  if (!tag) return null;
  const self = tag._links.self!.href;
  const punkte = mit(e.schedule_entries, "day", self)
    .sort((a, b) => minute(a.start).localeCompare(minute(b.start)))
    .map((s) => {
      const a = eintrag(e.activities, ziel(s, "activity"))!;
      const k = kategorie(e, a);
      return {
        id: s.id,
        von: minute(s.start).slice(11),
        bis: minute(s.end).slice(11),
        titel: String(a.title),
        ort: String(a.location ?? ""),
        kategorie: k,
        jetzt: minute(s.start) <= jetzt && jetzt < minute(s.end),
      };
    });
  const verantwortlich = personen(e, mit(e.day_responsibles, "day", self)).join(", ");
  return { tagesverantwortlich: verantwortlich || null, punkte };
}

const ABSCHNITTE: Record<string, string> = {
  LearningObjectives: "Ziele",
  LearningTopics: "Lerninhalte",
  Storyboard: "Ablauf",
  SafetyConsiderations: "Sicherheit",
  SafetyConcept: "Sicherheitskonzept",
  Notes: "Notizen",
};

type Zeile = { zeit: string; text: string; wer: string };
type Daten = {
  html?: string;
  sections?: Record<string, { column1: string; column2Html: string; column3: string; position: number }>;
} | null;

function ablauf(daten: Daten): Zeile[] {
  return Object.values(daten?.sections ?? {})
    .sort((a, b) => a.position - b.position)
    .map((s) => ({ zeit: reinerText(s.column1), text: reinerText(s.column2Html), wer: reinerText(s.column3) }));
}

export function programmpunkt(e: Ecamp, id: string) {
  const s = eintrag(e.schedule_entries, `/api/schedule_entries/${id}`);
  if (!s) return null;
  const a = eintrag(e.activities, ziel(s, "activity"))!;
  const bausteine = mit(e.content_nodes, "root", ziel(a, "rootContentNode")).sort(
    (x, y) => Number(x.position) - Number(y.position),
  );
  const abschnitte = bausteine.flatMap((b) => {
    const titel = ABSCHNITTE[String(b.contentTypeName)];
    if (!titel) return [];
    const daten = b.data as Daten;
    const inhalt = { titel, text: reinerText(daten?.html), zeilen: ablauf(daten) };
    return inhalt.text || inhalt.zeilen.length ? [inhalt] : [];
  });
  const material = bausteine
    .flatMap((b) => mit(e.material_items, "materialNode", b._links.self!.href))
    .map((m) => [m.quantity, m.unit, m.article].filter((w) => w !== null && w !== undefined && w !== "").join(" "));
  const fortschritt = eintrag(e.activity_progress_labels, ziel(a, "progressLabel"))?.title;
  return {
    id: s.id,
    titel: String(a.title),
    kategorie: kategorie(e, a),
    datum: minute(s.start).slice(0, 10),
    von: minute(s.start).slice(11),
    bis: minute(s.end).slice(11),
    ort: String(a.location ?? ""),
    verantwortlich: personen(e, mit(e.activity_responsibles, "activity", a._links.self!.href)),
    material,
    fortschritt: fortschritt === undefined ? null : String(fortschritt),
    abschnitte,
  };
}
