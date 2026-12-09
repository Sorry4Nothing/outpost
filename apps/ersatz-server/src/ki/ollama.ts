// Ollama auf demselben Rechner statt der Beispielantworten, nur wenn OUTPOST_OLLAMA gesetzt ist
// (z. B. http://127.0.0.1:11434; Modell: OUTPOST_OLLAMA_MODELL, sonst qwen3:30b-a3b-instruct-2507-q4_K_M). deploy/ollama.sh richtet beides ein.
import { z } from "zod";
import type { Antwortgeber } from "./antworten.ts";

const MAX_ZEICHEN = 4000;
// Das Modell bekommt keine Lagerdaten: Nach Rechten gefiltertes Nachschlagen mit Quellen macht erst das Backend
const AUFTRAG =
  "Du bist Outpost, ein Helfer für ein Jugendlager. Antworte kurz auf Deutsch in Schweizer Schreibweise (ss statt ß), " +
  "in reinem Text ohne Formatierung. Du hast keinen Zugriff auf Programm, Personen oder andere Daten des Lagers. " +
  "Wenn danach gefragt wird, sag das, statt etwas zu erfinden.";

const zeile = z.union([
  z.object({ error: z.string() }),
  z.object({ message: z.object({ content: z.string() }).optional(), done: z.boolean() }),
]);

// Fragen dürfen den Koffer nie verlassen: nur Adressen auf dem eigenen Rechner
export function ollamaAdresse(wert: string) {
  const u = new URL(wert);
  if (u.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) || u.username || u.password) {
    throw new Error("OUTPOST_OLLAMA muss eine Adresse auf localhost sein, z. B. http://127.0.0.1:11434");
  }
  return new URL("/api/chat", u);
}

async function* stuecke(ziel: URL, modell: string, messages: object[], signal: AbortSignal) {
  const antwort = await fetch(ziel, {
    method: "POST",
    // Eine Weiterleitung könnte vom Rechner wegführen
    redirect: "error",
    signal,
    headers: { "Content-Type": "application/json" },
    // think: false für den Fall, dass ein Modell mit Denkphase gesetzt wird (qwen3:30b-a3b ignoriert es und liefert Denktext in content, darum die Instruct-Ausgabe); keep_alive: -1, das Modell bleibt geladen
    body: JSON.stringify({ model: modell, messages, stream: true, think: false, keep_alive: -1, options: { num_predict: 600 } }),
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
      if (daten.done) return;
    }
  }
  throw new Error("Ollama: Antwort endet zu früh");
}

export function ollama(adresse: string, modell = "qwen3:30b-a3b-instruct-2507-q4_K_M"): Antwortgeber {
  const ziel = ollamaAdresse(adresse);
  return (frage, bisher, signal) => {
    const messages = [
      { role: "system", content: AUFTRAG },
      ...bisher.slice(-4).flatMap((b) => [
        { role: "user", content: b.frage },
        { role: "assistant", content: b.antwort },
      ]),
      { role: "user", content: frage },
    ];
    return { quellen: [], teile: stuecke(ziel, modell, messages, signal) };
  };
}
