// Was das Modell über das Lager erfährt. Der Server baut es vor dem Aufruf aus dem, was diese Person in den
// Bildschirmen sehen darf: Jedes Modul entscheidet in seinem «ki»-Haken nach denselben Rechten wie seine Routen.
// Das Modell prüft nichts. Was die Person nicht sehen darf, steht nie im Auftrag.
import type { Ich } from "../rechte.ts";
import type { Kern } from "../simulation.ts";
import type { Kontext, Quelle } from "./antworten.ts";

// Wie viel Text höchstens als Ausschnitt mitgeht: Die Prompt-Auswertung der CPU kostet rund eine Sekunde je 75 Tokens
const MAX_AUSSCHNITTE = 1800;
const MAX_QUELLEN = 4;

// Was im Echtbetrieb noch fehlt, in Worten für das Modell (Schlüssel aus anbindung.ts)
const FEHLT: Record<string, string> = { heute: "Programm", notfallblatt: "Gesundheitsangaben", abgaben: "Gesundheitsangaben", nachschlagen: "Unterlagen" };

// Der feste Teil: ändert sich nur mit Lager, Tag und Person, nicht mit der Frage. Ollama kann ihn zwischen Fragen im Zwischenspeicher halten.
export function uebersicht(sim: Kern, person: Ich) {
  const lager = sim.status().lager!;
  const fehlt = new Set(sim.offen.flatMap((k) => FEHLT[k] ?? []));
  if (lager.programm === false) fehlt.add("Programm");
  const team = sim.personen.alle().filter((p) => !p.entwickler && sim.ich(p.id)).length;
  return [
    `Lager: ${lager.name}, Tag ${lager.tag} von ${lager.tage}.`,
    // Im Echtbetrieb kennt der Koffer die Zahl noch nicht (0)
    `Teilnehmende: ${lager.teilnehmende > 0 ? lager.teilnehmende : "Zahl nicht bekannt"}.`,
    `Leitung und Team mit Zugang zum Koffer: ${team}.`,
    `Du sprichst mit ${person.name} (${person.funktion}).`,
    fehlt.size ? `Noch nicht angebunden: ${[...fehlt].join(", ")}. Dazu weisst du nichts und sagst das.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function kontext(sim: Kern, person: Ich, frage: string, signal: AbortSignal): Promise<Kontext> {
  const listen = await Promise.all(
    sim.module.map(async (m) => {
      try {
        return (await m.ki?.(person, frage, signal)) ?? [];
      } catch {
        // Ein Modul, das nichts liefert, bremst die Antwort nicht. Kein Grund ins Log: er könnte Fragetext enthalten.
        console.error(`KI: ${m.name} lieferte nichts`);
        return [];
      }
    }),
  );
  const quellen: Quelle[] = [];
  const stuecke: string[] = [];
  let laenge = 0;
  for (const { text, quelle } of listen.flat()) {
    if (text && laenge + text.length > MAX_AUSSCHNITTE) continue;
    if (text) stuecke.push(text);
    laenge += text.length;
    if (quelle && quellen.length < MAX_QUELLEN && !quellen.some((q) => q.pfad === quelle.pfad && q.titel === quelle.titel)) quellen.push(quelle);
  }
  return { lager: uebersicht(sim, person), ausschnitte: stuecke.join("\n"), quellen };
}
