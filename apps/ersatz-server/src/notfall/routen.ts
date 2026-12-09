// Notfall: Adresse und Kontakte für alle, Notfallblätter nur mit «gesundheit.lesen»
import { z } from "zod";
import type { ModulBauen } from "../modul.ts";
import { verlangt } from "../rechte.ts";
import { BLAETTER, NOTFALL } from "./daten.ts";

// Die Suche gibt nie die ganze Liste her: mindestens zwei Zeichen, höchstens so viele Treffer
const MAX_TREFFER = 6;
const suchwort = z.string().trim().min(2).max(60);

export const notfall: ModulBauen = (sim) => {
  const blaetter = () => (sim.status().lager ? BLAETTER : []);
  // Ohne Lager oder im Echtbetrieb (noch erfunden) gibt es keine Adresse
  const angaben = () => (sim.status().lager && !sim.offen.length ? NOTFALL : null);

  return {
    // Wie /api/lager/notfall: Adresse und Kontakte für alle mit Zugang. Notfallblätter gibt die KI nie her (siehe wissen).
    ki(_person, frage) {
      if (!/notfall|adresse|zufahrt|koordinaten|kontakt|telefon|nummer|wo sind wir/i.test(frage)) return [];
      const daten = angaben();
      if (!daten) return [];
      const { adresse, kontakte } = daten;
      const text = [
        `Notfall, Adresse: ${adresse.zeilen.join(", ")}. Zufahrt: ${adresse.zufahrt}. Koordinaten: ${adresse.koordinaten}.`,
        `Kontakte: ${kontakte.map((k) => `${k.funktion} ${k.name} ${k.telefon}`).join("; ")}.`,
      ].join("\n");
      return [{ text, quelle: { titel: "Notfall", pfad: "/notfall" } }];
    },
    // Ohne Knöpfe, aber so erscheint das Protokoll unter /sim
    knoepfe: {},
    stand: () =>
      [
        `Zugriffe auf Gesundheitsangaben: ${sim.zugriffe.length}`,
        ...sim.zugriffe.slice(-3).map((e) => `${e.zeit} ${e.person} ${e.blatt} ${e.art}`),
      ].join(" · "),

    routen(a) {
      a.get("/api/lager/notfall", verlangt(sim, "koffer.zugang"), (c) =>
        c.json(angaben() ?? { adresse: null, kontakte: [] }),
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
        sim.protokollieren(c.var.person.id, id, "Blatt");
        return c.json(inhalt);
      });
    },
  };
};
