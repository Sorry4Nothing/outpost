// Notfall: Adresse und Kontakte für alle, Notfallblätter nur mit «gesundheit.lesen»
import { z } from "zod";
import type { ModulBauen } from "../modul.ts";
import { verlangt } from "../rechte.ts";
import { BLAETTER, NOTFALL } from "./daten.ts";

// Die Suche gibt nie die ganze Liste her: mindestens zwei Zeichen, höchstens so viele Treffer
const MAX_TREFFER = 6;
const suchwort = z.string().trim().min(2).max(60);

export const notfall: ModulBauen = (sim) => {
  // Wer wann welches Blatt geöffnet hat, ohne Inhalt. Bewusst ohne lagerWeg(): Wer das Lager verwirft,
  // löscht damit nicht seine eigenen Spuren.
  const protokoll: { zeit: string; person: string; blatt: string }[] = [];
  const blaetter = () => (sim.status().lager ? BLAETTER : []);

  return {
    // Ohne Knöpfe, aber so erscheint das Protokoll unter /sim
    knoepfe: {},
    stand: () =>
      [`Geöffnete Notfallblätter: ${protokoll.length}`, ...protokoll.slice(-3).map((e) => `${e.zeit} ${e.person} ${e.blatt}`)].join(" · "),

    routen(a) {
      a.get("/api/lager/notfall", verlangt(sim, "koffer.zugang"), (c) =>
        c.json(sim.status().lager ? NOTFALL : { adresse: null, kontakte: [] }),
      );

      a.get("/api/lager/notfallblatt", verlangt(sim, "gesundheit.lesen"), (c) => {
        const q = suchwort.safeParse(c.req.query("q"));
        if (!q.success) return c.json({ code: "EINGABE", meldung: "Suche mit 2 bis 60 Zeichen" }, 400);
        const klein = (text: string) => text.toLocaleLowerCase("de-CH");
        const gesucht = klein(q.data);
        const alle = blaetter().filter((b) => [b.name, b.rufname ?? ""].some((n) => klein(n).includes(gesucht)));
        return c.json({
          treffer: alle.slice(0, MAX_TREFFER).map(({ id, name, gruppe }) => ({ id, name, gruppe })),
          mehr: alle.length > MAX_TREFFER,
        });
      });

      a.get("/api/lager/notfallblatt/:id", verlangt(sim, "gesundheit.lesen"), (c) => {
        const gefunden = blaetter().find((b) => b.id === c.req.param("id"));
        if (!gefunden) return c.json({ code: "UNBEKANNT", meldung: "Dieses Notfallblatt gibt es nicht" }, 404);
        const { id, ...inhalt } = gefunden;
        // Erst protokollieren, dann herausgeben
        protokoll.push({ zeit: new Date().toISOString(), person: c.var.person.id, blatt: id });
        return c.json(inhalt);
      });
    },
  };
};
