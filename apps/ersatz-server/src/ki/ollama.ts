// Ollama auf demselben Rechner statt der Beispielantworten, nur wenn OUTPOST_OLLAMA gesetzt ist
// (z. B. http://127.0.0.1:11434; Modell: OUTPOST_OLLAMA_MODELL, sonst qwen3:30b-a3b-instruct-2507-q4_K_M). deploy/ollama.sh richtet beides ein.
import { z } from "zod";
import { type Antwortgeber, woerter } from "./antworten.ts";

const MAX_ZEICHEN = 2000;
// Auf der CPU kostet jedes Token rund 75 ms: drei Sätze, nicht mehr
const MAX_TOKEN = 180;
// Mehr Verlauf kostet nur Prompt-Auswertung
const MAX_VERLAUF = 2;
// Die Rechte prüft der Server (kontext.ts); das Modell bekommt nur, was die Person sehen darf, und hält sich daran
const AUFTRAG =
  "Du bist Outpost, ein Helfer für ein Jugendlager. Antworte auf Deutsch in Schweizer Schreibweise (ss statt ß), " +
  "in reinem Text ohne Formatierung, höchstens drei kurze Sätze. " +
  "Fragen zum Lager, zu Personen, Programm und Gesundheit beantwortest du nur aus den Angaben zum Lager und den Ausschnitten. " +
  "Steht dort etwas nicht, sag ehrlich, dass du es nicht weisst oder nicht nennen darfst, und erfinde nichts. " +
  "Allgemeine Fragen beantwortest du aus deinem Wissen. Bei Medikamenten nennst du keine Dosierung, sondern verweist auf die Quelle.";

const zeit = z.number().nonnegative().optional();
const zeile = z.union([
  z.object({ error: z.string() }),
  z.object({
    message: z.object({ content: z.string() }).optional(),
    done: z.boolean(),
    // Nur im letzten Stück, in Nanosekunden
    load_duration: zeit,
    prompt_eval_count: zeit,
    prompt_eval_duration: zeit,
    eval_count: zeit,
    eval_duration: zeit,
  }),
]);

// Fragen dürfen den Koffer nie verlassen: nur Adressen auf dem eigenen Rechner
export function ollamaAdresse(wert: string) {
  const u = new URL(wert);
  if (u.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) || u.username || u.password) {
    throw new Error("OUTPOST_OLLAMA muss eine Adresse auf localhost sein, z. B. http://127.0.0.1:11434");
  }
  return new URL("/api/chat", u);
}

async function* stuecke(ziel: URL, modell: string, messages: object[], signal: AbortSignal, messwerte: Record<string, number>) {
  const antwort = await fetch(ziel, {
    method: "POST",
    // Eine Weiterleitung könnte vom Rechner wegführen
    redirect: "error",
    signal,
    headers: { "Content-Type": "application/json" },
    // think: false für den Fall, dass ein Modell mit Denkphase gesetzt wird (qwen3:30b-a3b ignoriert es und liefert Denktext in content, darum die Instruct-Ausgabe); keep_alive: -1, das Modell bleibt geladen
    body: JSON.stringify({ model: modell, messages, stream: true, think: false, keep_alive: -1, options: { num_predict: MAX_TOKEN, temperature: 0.3 } }),
  });
  if (!antwort.ok || !antwort.body) throw new Error(`Ollama antwortet mit ${antwort.status}`);
  const entziffern = new TextDecoder();
  let rest = "";
  let zeichen = 0;
  for await (const roh of antwort.body) {
    const zeilen = (rest + entziffern.decode(roh, { stream: true })).split("\n");
    rest = zeilen.pop()!;
    if (rest.length > 65_536) throw new Error("Ollama: Zeile zu lang");
    for (const z of zeilen) {
      const daten = zeile.parse(JSON.parse(z));
      if ("error" in daten) throw new Error("Ollama meldet einen Fehler");
      const text = daten.message?.content ?? "";
      zeichen += text.length;
      if (zeichen > MAX_ZEICHEN) throw new Error("Ollama: Antwort zu lang");
      if (text) yield text;
      if (daten.done) {
        const ms = (ns = 0) => Math.round(ns / 1e6);
        Object.assign(messwerte, {
          ladenMs: ms(daten.load_duration),
          promptToken: daten.prompt_eval_count ?? 0,
          promptMs: ms(daten.prompt_eval_duration),
          ausgabeToken: daten.eval_count ?? 0,
          ausgabeMs: ms(daten.eval_duration),
        });
        return;
      }
    }
  }
  throw new Error("Ollama: Antwort endet zu früh");
}

export function ollama(adresse: string, modell = "qwen3:30b-a3b-instruct-2507-q4_K_M"): Antwortgeber {
  const ziel = ollamaAdresse(adresse);
  return async (frage, bisher, signal, _mitProgramm, kontext) => {
    const { lager, ausschnitte, quellen, direkt } = await kontext();
    if (direkt) return { quellen, teile: woerter(direkt, signal) };
    // Reihenfolge für den Zwischenspeicher: Auftrag und Übersicht bleiben gleich, der Verlauf wächst nur hinten,
    // die Ausschnitte (ändern sich je Frage) stehen ganz am Ende
    const messages = [
      { role: "system", content: AUFTRAG },
      { role: "system", content: `Angaben zum Lager:\n${lager}` },
      ...bisher.slice(-MAX_VERLAUF).flatMap((b) => [
        { role: "user", content: b.frage },
        { role: "assistant", content: b.antwort },
      ]),
      { role: "user", content: ausschnitte ? `Ausschnitte:\n${ausschnitte}\n\nFrage: ${frage}` : frage },
    ];
    const messwerte: Record<string, number> = {};
    return { quellen, messwerte, teile: stuecke(ziel, modell, messages, signal, messwerte) };
  };
}

// Lädt das Modell und den festen Anfang des Auftrags, bevor die erste Frage kommt: Sonst wartet die erste Person
// auf das Laden des Modells. Ollama läuft beim Start oft noch nicht, darum ein paar Versuche; Fehler sind egal.
export async function vorwaermen(adresse: string, modell = "qwen3:30b-a3b-instruct-2507-q4_K_M", versuche = 8) {
  const ziel = ollamaAdresse(adresse);
  for (let i = 0; i < versuche; i++) {
    try {
      const r = await fetch(ziel, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(300_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: modell, messages: [{ role: "system", content: AUFTRAG }], stream: false, think: false, keep_alive: -1, options: { num_predict: 1 } }),
      });
      if (r.ok) return true;
    } catch {
      // noch nicht bereit
    }
    await new Promise((fertig) => setTimeout(fertig, 15_000).unref());
  }
  return false;
}
