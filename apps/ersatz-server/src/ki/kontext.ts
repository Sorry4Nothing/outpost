// Was das Modell über das Lager erfährt. Der Server baut es vor dem Aufruf aus dem, was diese Person in den
// Bildschirmen sehen darf: Jedes Modul entscheidet in seinem «ki»-Haken nach denselben Rechten wie seine Routen.
// Das Modell prüft nichts. Was die Person nicht sehen darf, steht nie im Auftrag.
import type { Ich } from "../rechte.ts";
import type { Kern } from "../simulation.ts";
import type { Kontext, Quelle } from "./antworten.ts";
import { istZahlfrage } from "./frage.ts";

// Wie viel Text höchstens als Ausschnitt mitgeht: Die Prompt-Auswertung der CPU kostet rund eine Sekunde je 75 Tokens
const MAX_AUSSCHNITTE = 1200;
const MAX_QUELLEN = 4;

// Was im Echtbetrieb noch fehlt, in Worten für das Modell (Schlüssel aus anbindung.ts)
const FEHLT: Record<string, string> = { heute: "Programm", notfallblatt: "Gesundheitsangaben", abgaben: "Gesundheitsangaben", nachschlagen: "Unterlagen" };

// Wie viele Personen der Koffer im Lager kennt: Leitung und Team mit Zugang. Ohne Entwickler, die nur zum Einrichten da sind.
const teamZahl = (sim: Kern) => sim.personen.alle().filter((p) => !p.entwickler && sim.ich(p.id)).length;
const personen = (n: number) => (n === 1 ? "eine Person" : `${n} Personen`);

// Die Antwort auf «Wie viele Personen sind im Lager?» aus den Zahlen des Koffers. Im Echtbetrieb sind die Teilnehmenden
// (noch) nicht angebunden, dann sagt sie das und nennt trotzdem, was der Koffer weiss.
export function zahlAntwort(sim: Kern) {
  const team = teamZahl(sim);
  const teilnehmende = sim.status().lager!.teilnehmende;
  return teilnehmende > 0
    ? `Im Lager sind ${teilnehmende} Teilnehmende und ${team} in Leitung und Team, zusammen ${personen(teilnehmende + team)}.`
    : `Im Lager sind ${personen(team)} in Leitung und Team mit Zugang zum Koffer. Die Teilnehmenden sind im Koffer noch nicht erfasst, ihre Zahl kenne ich nicht.`;
}

// Der feste Teil: ändert sich nur mit Lager, Tag und Person, nicht mit der Frage. Ollama kann ihn zwischen Fragen im Zwischenspeicher halten.
export function uebersicht(sim: Kern, person: Ich) {
  const lager = sim.status().lager!;
  const fehlt = new Set(sim.offen.flatMap((k) => FEHLT[k] ?? []));
  if (lager.programm === false) fehlt.add("Programm");
  const team = teamZahl(sim);
  return [
    `Lager: ${lager.name}, Tag ${lager.tag} von ${lager.tage}.`,
    `Personen im Lager, die der Koffer kennt: ${team} in Leitung und Team mit Zugang zum Koffer.`,
    // Im Echtbetrieb kennt der Koffer die Zahl noch nicht (0)
    lager.teilnehmende > 0 ? `Teilnehmende: ${lager.teilnehmende}.` : "Die Teilnehmenden sind im Koffer noch nicht erfasst, ihre Zahl ist unbekannt.",
    `Du sprichst mit ${person.name} (${person.funktion}).`,
    fehlt.size ? `Noch nicht angebunden: ${[...fehlt].join(", ")}. Dazu weisst du nichts und sagst das.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function kontext(sim: Kern, person: Ich, frage: string, signal: AbortSignal): Promise<Kontext> {
  // Zahlen nennt der Koffer selbst: ohne Modell, ohne Wartezeit
  if (istZahlfrage(frage)) {
    return { lager: uebersicht(sim, person), ausschnitte: "", quellen: [{ titel: "Einstellungen, Lager", pfad: "/einstellungen" }], direkt: zahlAntwort(sim) };
  }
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
