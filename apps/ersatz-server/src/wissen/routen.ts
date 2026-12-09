// Wissen: Nachschlagen für alle mit Zugang; Medikamentenabgabe nur mit «gesundheit.lesen».
import { randomUUID } from "node:crypto";
import type { Context } from "hono";
import { z } from "zod";
import type { Auszug } from "../ki/antworten.ts";
import type { ModulBauen } from "../modul.ts";
import { istOffen, OFFEN } from "../anbindung.ts";
import { GESUNDHEIT, suchwoerter, woerter } from "../ki/frage.ts";
import { type Ich, verlangt } from "../rechte.ts";
import { type Dokument, DOKUMENTE, ERSTE_HILFE, ERSTE_HILFE_QUELLE, ersteHilfeKarte, seitenbild, SICHERHEIT } from "./daten.ts";
import { artikel, wikiKategorie, wikipediaSeiten, WIKIPEDIA, wikiSeiten, wikiUebersicht } from "./kiwix.ts";
import { KiwixFehler } from "./kiwix-echt.ts";
import { BEISPIEL, beispielAbgaben, TEILNEHMENDE, zeitpunkt } from "./medikamente.ts";
import { medikamenteDb, medikamentePfad } from "./medikamente-db.ts";

const BEREICHE = ["alle", "erste-hilfe", "medikamente", "wiki", "wikipedia", "dokumente"] as const;

const suche = z.strictObject({ q: z.string().trim().min(1).max(60), in: z.enum(BEREICHE).default("alle") });

const eingabe = z.strictObject({
  teilnehmer: z.string().max(40),
  medikament: z.string().max(80),
  menge: z.string().trim().min(1).max(40),
  uhrzeit: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  grund: z.string().trim().min(1).max(200),
});

const BEREICH_NAME = { alle: "Alles", "erste-hilfe": "Erste Hilfe", medikamente: "Medikamente", wiki: "Cevi-Wiki", wikipedia: "Wikipedia", dokumente: "Unterlagen" };

// Kiwix kann beim ersten Zugriff lange brauchen; die KI wartet nicht so lange
const frist = <T>(p: Promise<T>, ms = 4000) => {
  let uhr: NodeJS.Timeout;
  return Promise.race([p, new Promise<never>((_, nein) => (uhr = setTimeout(() => nein(new Error("Frist")), ms)))]).finally(() => clearTimeout(uhr));
};

type Treffer = { art: (typeof BEREICHE)[number]; titel: string; text: string; ziel: string; such?: string };

const nichtAngebunden = (c: Context) => c.json({ code: "NICHT_ANGEBUNDEN", meldung: "Noch nicht angebunden" }, 501);

const nichtDa = (c: Context) => c.json({ code: "UNBEKANNT", meldung: "Das gibt es hier nicht" }, 404);

export const wissen: ModulBauen = (sim) => {
  // Mit Cevi OS gibt es nur die echte Datenbank (Swissmedic AIPS), nie die erfundenen Beispiele
  const laden = () => medikamenteDb(medikamentePfad()) ?? (sim.cevi ? null : BEISPIEL);
  let medikamente = laden();
  let medListe = medikamente?.liste() ?? [];
  // Hat der Server die Datenbank neu geschrieben, öffnet er sie neu
  sim.neuGeladen.medikamente = () => {
    medikamente = laden();
    medListe = medikamente?.liste() ?? [];
  };
  // Solange diese Bereiche noch Beispieldaten haben, gehören sie nicht in die Suche des Echtbetriebs
  let abgaben = beispielAbgaben();
  // Je Person, was sie zuletzt geöffnet hat
  const verlauf = new Map<string, (Treffer & { zeit: string })[]>();

  function merken(person: Ich, t: Treffer) {
    const vorher = (verlauf.get(person.id) ?? []).filter((x) => x.ziel !== t.ziel);
    verlauf.set(person.id, [{ ...t, zeit: new Date().toISOString() }, ...vorher].slice(0, 20));
  }

  // Unterlagen gehören zum Lager; Budget und Verträge sieht nur die Lagerleitung
  const sichtbar = (d: Dokument, person: Ich) =>
    d.bereich === "js" || (sim.status().lager !== null && (!d.nurLeitung || person.rolle !== "mitglied"));

  const gruppen = (bereich: Dokument["bereich"], person: Ich) => {
    const liste = DOKUMENTE.filter((d) => d.bereich === bereich && sichtbar(d, person));
    return [...new Set(liste.map((d) => d.gruppe))].map((titel) => ({
      titel,
      dokumente: liste
        .filter((d) => d.gruppe === titel)
        .map(({ id, titel, text, nurLeitung }) => ({ id, titel, text, nurLeitung })),
    }));
  };

  const teilnehmende = () => (sim.status().lager ? TEILNEHMENDE : []);

  // Fehler von Kiwix gehen als Antwort hinaus, nie als Absturz
  async function mitKiwix(c: Context, f: () => Promise<Response>) {
    try {
      return await f();
    } catch (e) {
      if (!(e instanceof KiwixFehler)) throw e;
      return c.json({ code: e.code, meldung: e.message }, e.status);
    }
  }

  // Alles Durchsuchbare; Abgaben und Gesundheitsangaben sind nie dabei. Mit Kiwix kommen Wikipedia und Cevi-Wiki
  // von dort. Was im Echtbetrieb nicht angebunden ist, steht nicht darin: Das Ziel der Oberfläche («/wissen/…»)
  // gilt dafür als API-Adresse.
  function alles(person: Ich): Treffer[] {
    const t = (art: Treffer["art"], titel: string, text: string, ziel: string) => ({ art, titel, text, ziel });
    return [
      ...ERSTE_HILFE.flatMap((g) => g.karten).map((k) => t("erste-hilfe", k.titel, k.text, `/wissen/erste-hilfe/${k.id}`)),
      ...medListe.map((m) => ({ ...t("medikamente", m.name, m.wirkstoff ?? m.anwendung ?? "", `/wissen/medikamente/${m.id}`), such: m.such })),
      ...(sim.kiwix ? [] : wikiSeiten().map((s) => t("wiki", s.titel, s.text, `/wissen/wiki/artikel/${s.id}`))),
      ...(sim.kiwix ? [] : wikipediaSeiten().map((s) => t("wikipedia", s.titel, s.text, `/wissen/wikipedia/artikel/${s.id}`))),
      ...DOKUMENTE.filter((d) => sichtbar(d, person)).map((d) => t("dokumente", d.titel, d.gruppe, `/wissen/dokument/${d.id}`)),
    ].filter((x) => !sim.offen.some((k) => OFFEN[k].test(`/api${x.ziel}`)));
  }

  // Die Suche der Oberfläche; auch die KI sucht damit, also nie mehr, als diese Person selbst finden würde
  async function suchen(person: Ich, wort: string, bereich: (typeof BEREICHE)[number]) {
    const q = wort.toLowerCase();
    const treffer = alles(person).filter(
      (t) => (bereich === "alle" || t.art === bereich) && `${t.titel} ${t.text} ${t.such ?? ""}`.toLowerCase().includes(q),
    );
    // Wer im Namen vorkommt, steht vor dem, was nur im Text vorkommt
    treffer.sort((x, y) => Number(y.titel.toLowerCase().includes(q)) - Number(x.titel.toLowerCase().includes(q)));
    const buch = bereich === "wiki" || bereich === "wikipedia" ? bereich : bereich === "alle" ? "alle" : null;
    // Bei einer Suche in allem zählt ein Ausfall von Kiwix nicht: Der Rest bleibt auffindbar
    const nachgeschlagen = !sim.kiwix || !buch ? [] : await sim.kiwix.suche(buch, wort).catch((f: unknown) => {
      if (buch !== "alle") throw f;
      return [];
    });
    return [...treffer.map(({ art, titel, text, ziel }) => ({ art, titel, text, ziel })), ...nachgeschlagen].slice(0, 30);
  }

  // Für die KI: Anfang des Treffers, gekürzt. Nur Dinge, die die Oberfläche beim Öffnen auch zeigt.
  async function anfang(t: { art: Treffer["art"]; titel: string; ziel: string }): Promise<string> {
    const id = decodeURIComponent(t.ziel.split("/").pop()!);
    if (t.art === "erste-hilfe") {
      const k = ersteHilfeKarte(id);
      return k ? `${k.schritte.map((x) => `${x.titel}: ${x.text}`).join(" ")}${k.nicht ? ` Nicht: ${k.nicht}` : ""}` : "";
    }
    if (t.art === "medikamente") {
      const m = medikamente?.finden(id);
      return m ? `Wirkstoff ${m.wirkstoff ?? "unbekannt"}, ${m.abgabe}. ${m.abschnitte[0]?.text ?? ""}` : "";
    }
    if (t.art === "wiki" || t.art === "wikipedia") {
      const x = sim.kiwix ? await sim.kiwix.artikel(t.art, id) : artikel(t.art, id);
      return x?.abschnitte.find((a) => a.absaetze.length)?.absaetze[0].map((st) => st.text).join("") ?? "";
    }
    return "";
  }

  return {
    lagerWeg() {
      abgaben = [];
      verlauf.clear();
    },

    // Die KI sucht wie die Oberfläche (Suche, Karten, Artikel: koffer.zugang). Gesundheitsangaben nur mit
    // «gesundheit.lesen», für eine genannte Person, und protokolliert wie der Zugriff auf das Notfallblatt.
    async ki(person, frage) {
      const aus = [];
      // Wie /api/wissen/teilnehmende: nur mit «gesundheit.lesen», und nur wo es echte Daten gibt
      const da = !istOffen(sim.offen, "/api/wissen/teilnehmende");
      const darf = da && person.rechte.includes("gesundheit.lesen");
      const gefragt = GESUNDHEIT.test(frage);
      const genannt = darf ? teilnehmende().filter((t) => woerter(frage).some((w) => t.name.toLowerCase().split(" ").includes(w))) : [];
      for (const t of genannt.slice(0, 2)) {
        aus.push(`${t.name}, ${t.gruppe}`);
        if (gefragt) {
          // Erst protokollieren, dann herausgeben
          sim.protokollieren(person.id, t.id, "Auszug");
          aus.push(`Gesundheit von ${t.name}: Rezeptfreie Medikamente ${t.rezeptfrei ? "ohne Rücksprache erlaubt" : "nur nach Rücksprache"}. Allergien: ${t.allergien}.`);
        }
      }
      if (gefragt && da && !darf) {
        aus.push("Du darfst dieser Person keine Gesundheitsangaben nennen. Sie stehen im Notfallblatt für Berechtigte.");
      } else if (gefragt && darf && !genannt.length) {
        aus.push("Gesundheitsangaben nennst du nur zu einer Person mit Namen. Bitte um den Namen.");
      }
      const ergebnis: Auszug[] = aus.map((text) => ({ text }));

      // Wissen: wenige Treffer, deren Titel ein Suchwort enthält
      const gesucht = suchwoerter(frage);
      if (gesucht.length) {
        const listen = await Promise.all(gesucht.map((w) => frist(suchen(person, w, "alle")).catch(() => [])));
        const punkte = new Map<string, { t: (typeof listen)[number][number]; n: number }>();
        for (const [i, liste] of listen.entries()) {
          for (const t of liste) {
            if (!t.titel.toLowerCase().includes(gesucht[i])) continue;
            const e = punkte.get(t.ziel) ?? { t, n: 0 };
            e.n++;
            punkte.set(t.ziel, e);
          }
        }
        const besten = [...punkte.values()].sort((x, y) => y.n - x.n).slice(0, 2);
        for (const { t } of besten) {
          const text = await frist(anfang(t)).catch(() => "");
          ergebnis.push({ text: `${t.titel} (${BEREICH_NAME[t.art]}): ${text.slice(0, 400)}`, quelle: { titel: t.titel, pfad: t.ziel } });
        }
      }
      return ergebnis;
    },

    routen(a) {
      const zugang = verlangt(sim, "koffer.zugang");
      const gesundheit = verlangt(sim, "gesundheit.lesen");

      a.get("/api/wissen/suche", zugang, (c) =>
        mitKiwix(c, async () => {
          const e = suche.safeParse(c.req.query());
          if (!e.success) return c.json({ code: "EINGABE", meldung: "Ungültige Suche" }, 400);
          return c.json({ treffer: await suchen(c.var.person, e.data.q, e.data.in) });
        }),
      );
      a.get("/api/wissen/zuletzt", zugang, (c) => c.json({ eintraege: verlauf.get(c.var.person.id) ?? [] }));

      a.get("/api/wissen/erste-hilfe", zugang, (c) => c.json({ quelle: ERSTE_HILFE_QUELLE, gruppen: ERSTE_HILFE }));
      a.get("/api/wissen/erste-hilfe/:id", zugang, (c) => {
        const k = ersteHilfeKarte(c.req.param("id"));
        if (!k) return nichtDa(c);
        merken(c.var.person, { art: "erste-hilfe", titel: k.titel, text: k.gruppe, ziel: `/wissen/erste-hilfe/${k.id}` });
        return c.json(k);
      });

      a.get("/api/wissen/medikamente/:id", zugang, (c) => {
        if (!medikamente) return nichtAngebunden(c);
        const m = medikamente.finden(c.req.param("id"));
        if (!m) return nichtDa(c);
        merken(c.var.person, { art: "medikamente", titel: m.name, text: m.wirkstoff ?? "", ziel: `/wissen/medikamente/${m.id}` });
        return c.json(m);
      });

      a.get("/api/wissen/abgaben", gesundheit, (c) =>
        c.json({ abgaben: [...abgaben].sort((x, y) => y.zeit.localeCompare(x.zeit)) }),
      );
      a.post("/api/wissen/abgaben", gesundheit, async (c) => {
        const e = eingabe.safeParse(await c.req.json().catch(() => null));
        if (!e.success) return c.json({ code: "EINGABE", meldung: "Fülle alle Felder aus" }, 400);
        if (!sim.status().lager) return c.json({ code: "KEIN_LAGER", meldung: "Abgaben gibt es nur im Lager" }, 409);
        if (sim.rueckgabe.laeuft) return c.json({ code: "RUECKGABE", meldung: "Das Lager wird gerade zurückgegeben" }, 409);
        const t = TEILNEHMENDE.find((x) => x.id === e.data.teilnehmer);
        const m = medikamente?.finden(e.data.medikament);
        if (!t || !m) return nichtDa(c);
        const zeit = zeitpunkt(e.data.uhrzeit);
        if (!zeit) return c.json({ code: "ZUKUNFT", meldung: "Die Uhrzeit liegt in der Zukunft" }, 422);
        const abgabe = {
          id: randomUUID(),
          teilnehmer: t.id,
          name: t.name,
          medikament: m.id,
          medikamentName: m.name,
          menge: e.data.menge,
          grund: e.data.grund,
          zeit: zeit.toISOString(),
          // Wer einträgt, sagt die Sitzung, nie die Eingabe
          von: c.var.person.name,
        };
        abgaben.push(abgabe);
        return c.json(abgabe, 201);
      });

      a.get("/api/wissen/teilnehmende", gesundheit, (c) =>
        c.json({ teilnehmende: teilnehmende().map(({ id, name, gruppe }) => ({ id, name, gruppe })) }),
      );
      a.get("/api/wissen/teilnehmende/:id/gesundheit", gesundheit, (c) => {
        const t = teilnehmende().find((x) => x.id === c.req.param("id"));
        if (!t) return nichtDa(c);
        // Erst protokollieren, dann herausgeben
        sim.protokollieren(c.var.person.id, t.id, "Auszug");
        return c.json({ rezeptfrei: t.rezeptfrei, allergien: t.allergien });
      });

      a.get("/api/wissen/wiki", zugang, (c) => mitKiwix(c, async () => c.json(sim.kiwix ? await sim.kiwix.wiki() : wikiUebersicht())));
      a.get("/api/wissen/wiki/kategorien/:id", zugang, (c) =>
        mitKiwix(c, async () => {
          const k = sim.kiwix ? await sim.kiwix.kategorie(c.req.param("id")) : wikiKategorie(c.req.param("id"));
          return k ? c.json(k) : nichtDa(c);
        }),
      );
      a.get("/api/wissen/wikipedia", zugang, (c) => mitKiwix(c, async () => c.json(sim.kiwix ? await sim.kiwix.wikipedia() : WIKIPEDIA)));
      a.get("/api/wissen/artikel/:buch/:id", zugang, (c) =>
        mitKiwix(c, async () => {
          const buch = c.req.param("buch");
          if (buch !== "wiki" && buch !== "wikipedia") return nichtDa(c);
          const x = sim.kiwix ? await sim.kiwix.artikel(buch, c.req.param("id")) : artikel(buch, c.req.param("id"));
          if (!x) return nichtDa(c);
          const ziel = `/wissen/${buch}/artikel/${sim.kiwix ? encodeURIComponent(x.id) : x.id}`;
          merken(c.var.person, { art: buch, titel: x.titel, text: x.pfad.at(-1)!, ziel });
          return c.json(x);
        }),
      );

      a.get("/api/wissen/sicherheit", zugang, (c) => c.json({ ...SICHERHEIT, gruppen: gruppen("js", c.var.person) }));
      a.get("/api/wissen/unterlagen", zugang, (c) => {
        const lager = sim.status().lager;
        return c.json({
          lager: lager?.name ?? null,
          stand: lager?.synchronisiert ?? null,
          gruppen: gruppen("unterlagen", c.var.person),
        });
      });

      // Nicht sichtbar und nicht vorhanden sehen gleich aus
      const dokument = (person: Ich, id: string) => DOKUMENTE.find((d) => d.id === id && sichtbar(d, person));

      a.get("/api/wissen/dokumente/:id", zugang, (c) => {
        const d = dokument(c.var.person, c.req.param("id"));
        if (!d) return nichtDa(c);
        merken(c.var.person, { art: "dokumente", titel: d.titel, text: d.gruppe, ziel: `/wissen/dokument/${d.id}` });
        const { id, titel, herkunft, bereich, seiten, inhalt } = d;
        return c.json({ id, titel, herkunft, bereich, seiten, inhalt });
      });
      a.get("/api/wissen/dokumente/:id/seiten/:nr", zugang, (c) => {
        const d = dokument(c.var.person, c.req.param("id"));
        const nr = Number(c.req.param("nr"));
        if (!d || !Number.isInteger(nr) || nr < 1 || nr > d.seiten) return nichtDa(c);
        return c.body(seitenbild(d, nr), 200, { "Content-Type": "image/svg+xml" });
      });
    },
  };
};
