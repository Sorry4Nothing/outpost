// KI «Outpost»: ein Verlauf pro Person im Arbeitsspeicher, weg mit dem Lager
import { getCookie } from "hono/cookie";
import { z } from "zod";
import type { ModulBauen } from "../modul.ts";
import { SITZUNG, verlangt } from "../rechte.ts";
import { beispiele, type Quelle } from "./antworten.ts";
import { kontext } from "./kontext.ts";
import { ollama } from "./ollama.ts";

const eingabe = z.strictObject({ frage: z.string().trim().min(1).max(500) });
// CPU ohne Grafikkarte: langsam reicht, hängen nicht
const ZEITLIMIT_MS = 180_000;
const MAX_EINTRAEGE = 100;

type Eintrag = { zeit: string; frage: string; antwort: string; quellen: Quelle[]; stand: "laeuft" | "fertig" | "abgebrochen" };

export const ki: ModulBauen = (sim) => {
  const { OUTPOST_OLLAMA: adresse, OUTPOST_OLLAMA_MODELL: modell } = process.env;
  const antworten = adresse ? ollama(adresse, modell) : beispiele;
  // Schlüssel ist immer die Person aus der Sitzung, nie eine Angabe des Aufrufers
  const verlaeufe = new Map<string, Eintrag[]>();
  const laufend = new Map<string, AbortController>();

  return {
    routen(a) {
      a.get("/api/ki/verlauf", verlangt(sim, "koffer.zugang"), (c) =>
        c.json({ eintraege: verlaeufe.get(c.var.person.id) ?? [] }),
      );

      a.post("/api/ki/frage", verlangt(sim, "koffer.zugang"), async (c) => {
        const geprueft = eingabe.safeParse(await c.req.json().catch(() => null));
        if (!geprueft.success) return c.json({ code: "EINGABE", meldung: "Frag in höchstens 500 Zeichen" }, 400);
        // Ohne Lager gäbe es keine Rückgabe, die den Verlauf löscht
        const lager = sim.status().lager;
        if (!lager) return c.json({ code: "KEIN_LAGER", meldung: "Kein Lager geladen" }, 409);
        const id = c.var.person.id;
        if (laufend.has(id)) return c.json({ code: "LAEUFT", meldung: "Outpost antwortet noch" }, 409);

        const abbruch = new AbortController();
        laufend.set(id, abbruch);
        const frei = () => {
          if (laufend.get(id) === abbruch) laufend.delete(id);
        };
        abbruch.signal.addEventListener("abort", frei);
        const signal = AbortSignal.any([abbruch.signal, AbortSignal.timeout(ZEITLIMIT_MS)]);
        const kennung = getCookie(c, SITZUNG);
        const angemeldet = () => sim.person(kennung)?.id === id;
        // Auch während das Modell schweigt: Mit der Sitzung endet die Antwort
        const waechter = setInterval(() => angemeldet() || abbruch.abort(), 200);

        const { frage } = geprueft.data;
        const verlauf = verlaeufe.get(id) ?? [];
        verlaeufe.set(id, verlauf);
        const person = c.var.person;
        const eintrag: Eintrag = { zeit: new Date().toISOString(), frage, antwort: "", quellen: [], stand: "laeuft" };
        verlauf.push(eintrag);
        if (verlauf.length > MAX_EINTRAEGE) verlauf.shift();

        // Eine JSON-Zeile je Stück, zum Schluss «ende» oder «fehler»
        const kodieren = new TextEncoder();
        const strom = new ReadableStream<Uint8Array>({
          async start(ziel) {
            const sende = (daten: object) => ziel.enqueue(kodieren.encode(`${JSON.stringify(daten)}\n`));
            let fertig = false;
            let quellen: Quelle[] = [];
            let messwerte: Record<string, number> | undefined;
            let kontextMs = 0;
            let erstesMs = 0;
            const beginn = performance.now();
            const vergangen = () => Math.round(performance.now() - beginn);
            // Baut der Server erst den Kontext, kennt die Oberfläche schon den Stand («Outpost schaut nach …»)
            const holen = async () => {
              try {
                return await kontext(sim, person, frage, signal);
              } finally {
                kontextMs = vergangen();
              }
            };
            try {
              if (adresse) sende({ stand: "sucht" });
              const antwort = await antworten(frage, verlauf.filter((e) => e.stand === "fertig"), signal, lager.programm !== false, holen);
              ({ quellen, messwerte } = antwort);
              for await (const text of antwort.teile) {
                if (signal.aborted || !angemeldet()) break;
                erstesMs ||= vergangen();
                eintrag.antwort += text;
                sende({ text });
              }
              fertig = !signal.aborted && angemeldet();
            } catch (e) {
              // Fehlertexte vom Parsen können Teile der Antwort enthalten
              const grund = e instanceof SyntaxError || e instanceof z.ZodError ? "ungültige Antwort" : String(e);
              if (!abbruch.signal.aborted) console.error("KI:", grund);
            }
            clearInterval(waechter);
            frei();
            // Nur Zeiten und Zahlen, nie Frage oder Antwort
            if (adresse) {
              const m = messwerte ?? {};
              console.log(
                [
                  `KI: ${fertig ? "fertig" : "abgebrochen"}`,
                  `kontext=${kontextMs}ms`,
                  `erstesWort=${erstesMs}ms`,
                  `gesamt=${vergangen()}ms`,
                  ...("promptMs" in m ? [`laden=${m.ladenMs}ms`, `prompt=${m.promptToken}tok/${m.promptMs}ms`, `ausgabe=${m.ausgabeToken}tok/${m.ausgabeMs}ms`] : []),
                  `quellen=${quellen.length}`,
                ].join(" "),
              );
            }
            eintrag.stand = fertig ? "fertig" : "abgebrochen";
            if (fertig) eintrag.quellen = quellen;
            try {
              sende(fertig ? { ende: true, quellen } : { fehler: "ABGEBROCHEN" });
              ziel.close();
            } catch {
              // Niemand hört mehr zu
            }
          },
          cancel: () => abbruch.abort(),
        });
        return c.body(strom, 200, { "Content-Type": "application/x-ndjson; charset=utf-8" });
      });
    },
    lagerWeg() {
      for (const abbruch of laufend.values()) abbruch.abort();
      verlaeufe.clear();
    },
  };
};
