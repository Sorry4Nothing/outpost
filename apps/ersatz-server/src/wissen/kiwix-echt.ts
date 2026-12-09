// Echtbetrieb: Wikipedia und Cevi-Wiki aus lokalen ZIM-Dateien über kiwix-serve (nur 127.0.0.1).
// Der Server holt die Seiten dort und gibt der Oberfläche nur die zerlegte Form «Artikel» (html.ts).
import { attribute, entschluesseln, zerlegen } from "./html.ts";
import { type Artikel, type Buch, slug } from "./kiwix.ts";

export type Treffer = { art: Buch; titel: string; text: string; ziel: string };
type Seite = { id: string; titel: string };
type WikiKurz = { id: string; titel: string; anzahl: number };
export type WikiKategorie = {
  id: string;
  titel: string;
  bereich: { id: string; titel: string };
  unter: WikiKurz[];
  seiten: Seite[];
};
export type WikiUebersicht = {
  stand: string;
  lizenz: string;
  artikel: number;
  bereiche: { id: string; titel: string; kategorien: WikiKurz[] }[];
};
export type WikipediaUebersicht = {
  stand: string;
  lizenz: string;
  themen: { id: string; titel: string; text: string; artikel: Seite[] }[];
};

export type Kiwix = {
  wikipedia(): Promise<WikipediaUebersicht>;
  wiki(): Promise<WikiUebersicht>;
  kategorie(id: string): Promise<WikiKategorie | null>;
  artikel(buch: Buch, id: string): Promise<Artikel | null>;
  suche(bereich: Buch | "alle", q: string): Promise<Treffer[]>;
};

// Das Nachschlagewerk fehlt (501) oder antwortet nicht richtig (503); die Meldung darf die Oberfläche zeigen
export class KiwixFehler extends Error {
  code: string;
  status: 501 | 503;
  constructor(code: string, status: 501 | 503, meldung: string) {
    super(meldung);
    this.code = code;
    this.status = status;
  }
}
const nichtAngebunden = () => new KiwixFehler("NICHT_ANGEBUNDEN", 501, "Noch nicht angebunden");
const nichtErreichbar = () => new KiwixFehler("KIWIX", 503, "Das Nachschlagewerk antwortet nicht");

// Die erste Anfrage an ein grosses ZIM liest den Index von der Karte und dauert länger
const ZEIT_MS = 15_000;
const MAX_SEITE = 8 * 1024 * 1024;
const MAX_JSON = 1024 * 1024;
const MAX_UMLEITUNGEN = 3;
const MAX_KATEGORIEN = 300;
const WIKI_WURZEL = "Kategorie:!Hauptkategorie";
const ZIM_NAME = /^[A-Za-z0-9._-]{1,100}$/;

// Wikipedia kennt keine Kategorien für Draussen: feste Titel, die beim ersten Aufruf gegen das ZIM geprüft werden.
// Was dort fehlt, fällt weg.
const THEMEN = [
  { id: "pflanzen", titel: "Pflanzen", text: "Bäume, Kräuter, giftig", artikel: ["Bärlauch", "Rotbuche", "Brennnesseln", "Löwenzahn", "Heidelbeere", "Waldmeister", "Hasel"] },
  { id: "pilze", titel: "Pilze", text: "essbar oder giftig", artikel: ["Fliegenpilz", "Gemeiner Steinpilz", "Echter Pfifferling", "Grüner Knollenblätterpilz", "Maronen-Röhrling"] },
  { id: "tiere", titel: "Tiere und Spuren", text: "Fährten, Vögel, Insekten", artikel: ["Reh", "Rotfuchs", "Fährte", "Feldhase", "Wildschwein", "Specht", "Zecken"] },
  { id: "wetter", titel: "Wetter", text: "Wolken, Gewitter", artikel: ["Cumulonimbus", "Gewitter", "Wolke", "Föhn", "Hagel", "Regenbogen"] },
  { id: "sterne", titel: "Sterne", text: "Sternbilder, Planeten", artikel: ["Großer Bär", "Polarstern", "Kassiopeia (Sternbild)", "Orion (Sternbild)", "Milchstraße", "Mond"] },
];

const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
// «wikipedia_de_all_maxi_2026-10» gibt «Oktober 2026»
export function ausgabe(zim: string) {
  const m = /(\d{4})-(\d{2})$/.exec(zim);
  return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? `${MONATE[Number(m[2]) - 1]} ${m[1]}` : "Ausgabe unbekannt";
}

const kennung = (pfad: string) => pfad.replaceAll("/", "~");
const pfadVon = (id: string) => id.replaceAll("~", "/");
// Kein Pfad aus dem Buch heraus und keine Steuerzeichen
const pfadOk = (pfad: string) =>
  pfad.length > 0 && pfad.length <= 300 && !/[\p{Cc}\\]/u.test(pfad) && pfad.split("/").every((t) => t !== "." && t !== ".." && t !== "");

type Umgebung = Record<string, string | undefined>;

// OUTPOST_KIWIX=http://127.0.0.1:8081, OUTPOST_KIWIX_WIKIPEDIA=<ZIM-Name>, OUTPOST_KIWIX_WIKI=<ZIM-Name>
export function kiwixAusUmgebung(env: Umgebung): Kiwix | undefined {
  if (!env.OUTPOST_KIWIX) return undefined;
  try {
    return kiwixZugang({ url: env.OUTPOST_KIWIX, wikipedia: env.OUTPOST_KIWIX_WIKIPEDIA, wiki: env.OUTPOST_KIWIX_WIKI });
  } catch (e) {
    console.error(`Kiwix nicht eingerichtet: ${(e as Error).message}`);
    return undefined;
  }
}

export function kiwixZugang({
  url,
  wikipedia,
  wiki,
  holen = fetch,
  zeitMs = ZEIT_MS,
}: {
  url: string;
  wikipedia?: string;
  wiki?: string;
  holen?: typeof fetch;
  zeitMs?: number;
}): Kiwix {
  const basis = new URL(url);
  if (basis.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(basis.hostname)) {
    throw new Error("Kiwix darf nur auf 127.0.0.1 oder localhost liegen");
  }
  const zimVon: Record<Buch, string | undefined> = { wikipedia: wikipedia || undefined, wiki: wiki || undefined };
  for (const zim of Object.values(zimVon)) if (zim && !ZIM_NAME.test(zim)) throw new Error("Ungültiger ZIM-Name");
  const NAMEN: Record<Buch, string> = { wikipedia: "Wikipedia", wiki: "Cevi-Wiki" };

  function zimVom(buch: Buch) {
    const zim = zimVon[buch];
    if (!zim) throw nichtAngebunden();
    return zim;
  }
  const inhalt = (zim: string, pfad: string) =>
    new URL(`/content/${zim}/${pfad.split("/").map(encodeURIComponent).join("/")}`, basis);

  // Der Pfad im Buch, wenn die Adresse in diesem Buch liegt; sonst undefined
  function pfadAus(u: URL, zim: string): string | undefined {
    const vorn = `/content/${zim}/`;
    if (u.origin !== basis.origin || !u.pathname.startsWith(vorn)) return undefined;
    try {
      const pfad = decodeURIComponent(u.pathname.slice(vorn.length));
      return pfadOk(pfad) ? pfad : undefined;
    } catch {
      return undefined;
    }
  }
  const verweis = (buch: Buch, href: string, von: URL): string | undefined => {
    if (!href || href.startsWith("#")) return undefined;
    try {
      const pfad = pfadAus(new URL(href, von), zimVom(buch));
      return pfad === undefined ? undefined : `/wissen/${buch}/artikel/${encodeURIComponent(kennung(pfad))}`;
    } catch {
      return undefined;
    }
  };

  // Eine Antwort lesen, höchstens «max» Byte; null, wenn es das nicht gibt. Umleitungen folgen nur innerhalb von
  // kiwix-serve (Artikel mit anderem Namen), nie nach aussen.
  async function lesen(ziel: URL, max: number, typ: "text/html" | "application/json"): Promise<{ text: string; ort: URL } | null> {
    let aktuell = ziel;
    try {
      for (let n = 0; ; n++) {
        const res = await holen(aktuell, { redirect: "manual", signal: AbortSignal.timeout(zeitMs), headers: { Accept: typ } });
        if (res.status >= 300 && res.status < 400) {
          void res.body?.cancel();
          const ort = res.headers.get("location");
          if (!ort || n >= MAX_UMLEITUNGEN) throw nichtErreichbar();
          aktuell = new URL(ort, aktuell);
          if (aktuell.origin !== basis.origin || !aktuell.pathname.startsWith("/content/")) throw nichtErreichbar();
          continue;
        }
        if (res.status === 404) {
          void res.body?.cancel();
          return null;
        }
        if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith(typ)) {
          void res.body?.cancel();
          throw nichtErreichbar();
        }
        if (Number(res.headers.get("content-length")) > max) {
          void res.body?.cancel();
          throw nichtErreichbar();
        }
        const leser = res.body?.getReader();
        const teile: Uint8Array[] = [];
        let summe = 0;
        while (leser) {
          const { done, value } = await leser.read();
          if (done) break;
          summe += value.length;
          if (summe > max) {
            void leser.cancel();
            throw nichtErreichbar();
          }
          teile.push(value);
        }
        return { text: new TextDecoder("utf-8").decode(Buffer.concat(teile)), ort: aktuell };
      }
    } catch (e) {
      if (e instanceof KiwixFehler) throw e;
      // Zeitlimit, Verbindung abgelehnt, ungültige Adresse: Einzelheiten stehen nur im Protokoll
      console.error(`Kiwix: ${(e as Error).name}: ${(e as Error).message}`);
      throw nichtErreichbar();
    }
  }

  async function vorschlaege(buch: Buch, q: string, anzahl: number): Promise<{ titel: string; pfad: string }[]> {
    const u = new URL("/suggest", basis);
    u.searchParams.set("content", zimVom(buch));
    u.searchParams.set("term", q);
    u.searchParams.set("count", String(anzahl));
    const r = await lesen(u, MAX_JSON, "application/json");
    if (!r) return [];
    let liste: unknown;
    try {
      liste = JSON.parse(r.text);
    } catch {
      throw nichtErreichbar();
    }
    if (!Array.isArray(liste)) throw nichtErreichbar();
    // «kind: pattern» ist der Eintrag für die Volltextsuche, kein Artikel
    return liste.flatMap((e: { kind?: unknown; value?: unknown; path?: unknown }) =>
      e?.kind === "path" && typeof e.value === "string" && typeof e.path === "string" && pfadOk(e.path)
        ? [{ titel: e.value, pfad: e.path }]
        : [],
    );
  }

  const einmal = <T>(holenWert: () => Promise<T>) => {
    let gemerkt: Promise<T> | undefined;
    return () => {
      gemerkt ??= holenWert().catch((e: unknown) => {
        gemerkt = undefined;
        throw e;
      });
      return gemerkt;
    };
  };

  // Wikipedia: Themen aus festen Titeln
  const themen = einmal(async () =>
    (
      await Promise.all(
        THEMEN.map(async ({ artikel, ...t }) => {
          const gefunden = await Promise.all(
            artikel.map(async (titel) => (await vorschlaege("wikipedia", titel, 3)).find((v) => v.titel.toLowerCase() === titel.toLowerCase())),
          );
          return { ...t, artikel: gefunden.flatMap((g) => (g ? [{ id: kennung(g.pfad), titel: g.titel }] : [])) };
        }),
      )
    ).filter((t) => t.artikel.length > 0),
  );

  // Cevi-Wiki: Kategorien aus den Kategorieseiten des ZIM (mwoffliner --getCategories)
  type Kat = { titel: string; unter: Kat[]; seiten: { pfad: string; titel: string }[] };
  const eintraege = (html: string, ab: string, bis: string[]) => {
    const i = html.indexOf(`id="${ab}"`);
    if (i < 0) return [];
    const ende = Math.min(html.length, ...bis.map((b) => html.indexOf(`id="${b}"`, i + 1)).filter((j) => j > 0));
    return [...html.slice(i, ende).matchAll(/<li[^>]*>\s*<a\s([^>]*)>([\s\S]*?)<\/a>/g)].flatMap(([, a, t]) => {
      const href = attribute(a).get("href");
      const titel = entschluesseln(t.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
      return href && titel ? [{ href, titel }] : [];
    });
  };
  async function kategorieLaden(pfad: string, titel: string, tiefe: number, besucht: Set<string>): Promise<Kat> {
    const kat: Kat = { titel, unter: [], seiten: [] };
    const r = await lesen(inhalt(zimVom("wiki"), pfad), MAX_SEITE, "text/html");
    if (!r) return kat;
    const zuPfad = (e: { href: string; titel: string }) => {
      try {
        const p = pfadAus(new URL(e.href, r.ort), zimVom("wiki"));
        return p === undefined ? [] : [{ pfad: p, titel: e.titel }];
      } catch {
        return [];
      }
    };
    const unter = eintraege(r.text, "mw-subcategories", ["mw-pages", "mw-category-media", "catlinks"]).flatMap(zuPfad);
    kat.seiten = eintraege(r.text, "mw-pages", ["mw-category-media", "catlinks"]).flatMap(zuPfad).filter((s) => !s.pfad.startsWith("Kategorie:"));
    const neu = tiefe < 4 ? unter.filter((u) => !besucht.has(u.pfad) && besucht.size < MAX_KATEGORIEN) : [];
    for (const u of neu) besucht.add(u.pfad);
    kat.unter = await Promise.all(neu.map((u) => kategorieLaden(u.pfad, u.titel, tiefe + 1, besucht)));
    return kat;
  }
  const alleSeiten = (k: Kat, menge = new Set<string>()) => {
    for (const s of k.seiten) menge.add(s.pfad);
    for (const u of k.unter) alleSeiten(u, menge);
    return menge;
  };
  const baum = einmal(async () => {
    const wurzel = await kategorieLaden(WIKI_WURZEL, "", 0, new Set([WIKI_WURZEL]));
    const kategorien = new Map<string, WikiKategorie>();
    const bereiche: WikiUebersicht["bereiche"] = [];
    const artikel = new Set<string>();
    const sortiert = (liste: { pfad: string; titel: string }[]) =>
      liste.map((s) => ({ id: kennung(s.pfad), titel: s.titel })).sort((a, b) => a.titel.localeCompare(b.titel, "de"));
    for (const b of wurzel.unter) {
      const bid = slug(b.titel);
      const bereich = { id: bid, titel: b.titel };
      const kurz = (k: Kat): WikiKurz => ({ id: `${bid}-${slug(k.titel)}`, titel: k.titel, anzahl: alleSeiten(k).size });
      const voll = (k: Kat) => slug(k.titel) !== "" && alleSeiten(k).size > 0;
      const eintragen = (k: Kat) => {
        if (!voll(k) || kategorien.has(kurz(k).id)) return;
        const unter = k.unter.filter(voll);
        kategorien.set(kurz(k).id, { id: kurz(k).id, titel: k.titel, bereich, unter: unter.map(kurz), seiten: sortiert(k.seiten) });
        unter.forEach(eintragen);
      };
      // Seiten direkt im Bereich: eine Kategorie mit dem Namen des Bereichs
      const eigene: Kat = { titel: b.titel, unter: [], seiten: b.seiten };
      const liste = [...(b.seiten.length ? [eigene] : []), ...b.unter].filter(voll);
      liste.forEach(eintragen);
      for (const s of alleSeiten(b)) artikel.add(s);
      if (liste.length) bereiche.push({ ...bereich, kategorien: liste.map(kurz) });
    }
    if (!bereiche.length) throw new KiwixFehler("KEINE_KATEGORIEN", 503, "Das Cevi-Wiki hat keine Kategorien");
    return { artikel: artikel.size, bereiche, kategorien };
  });

  const lizenz: Record<Buch, string> = {
    wikipedia: `Die Texte stammen aus der deutschsprachigen Wikipedia (Ausgabe ${ausgabe(wikipedia ?? "")}) und stehen unter der Lizenz Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0). Die Autorinnen und Autoren stehen in der Versionsgeschichte der Artikel auf de.wikipedia.org. Der Text ist für die Anzeige umgebaut: Bilder, Tabellen und Einzelnachweise fehlen. Bilder und andere Medien haben eigene Lizenzen und werden hier nicht gezeigt.`,
    wiki: `Das Cevi-Wiki (wiki.cevi.ch, Ausgabe ${ausgabe(wiki ?? "")}) nennt keine Lizenz für seine Inhalte. Sie gehören den Autorinnen und Autoren; die Namen stehen in der Versionsgeschichte der Seiten auf wiki.cevi.ch. Der Text ist für die Anzeige umgebaut: Bilder fehlen.`,
  };

  return {
    async wikipedia() {
      const zim = zimVom("wikipedia");
      return { stand: `Deutsche Wikipedia, Ausgabe ${ausgabe(zim)}`, lizenz: lizenz.wikipedia, themen: await themen() };
    },
    async wiki() {
      const zim = zimVom("wiki");
      const { artikel, bereiche } = await baum();
      return { stand: `Cevi-Wiki, Ausgabe ${ausgabe(zim)}`, lizenz: lizenz.wiki, artikel, bereiche };
    },
    async kategorie(id) {
      return (await baum()).kategorien.get(id) ?? null;
    },
    async artikel(buch, id) {
      const zim = zimVom(buch);
      const pfad = pfadVon(id);
      if (!pfadOk(pfad)) return null;
      const r = await lesen(inhalt(zim, pfad), MAX_SEITE, "text/html");
      if (!r) return null;
      const echt = pfadAus(r.ort, zim) ?? pfad;
      const { titel, abschnitte } = zerlegen(r.text, {
        link: (href) => verweis(buch, href, r.ort),
        tabellen: buch === "wiki",
        ohne: buch === "wikipedia" ? ["Einzelnachweise", "Weblinks", "Literatur", "Anmerkungen", "Fußnoten"] : [],
      });
      const name = titel ?? echt.replaceAll("_", " ");
      return {
        id: kennung(echt),
        titel: name,
        pfad: [NAMEN[buch]],
        zurueck: `/wissen/${buch}`,
        abschnitte,
        schritte: [],
        bild: false,
        fakten: [],
        verwandt: [],
        quelle:
          buch === "wikipedia"
            ? `Quelle: Wikipedia, Artikel «${name}», Autorenliste in der Online-Version, CC BY-SA 4.0. Ausgabe ${ausgabe(zim)}. Text für die Anzeige umgebaut, Bilder fehlen.`
            : `Quelle: Cevi-Wiki (wiki.cevi.ch), Seite «${name}», Autoren in der Versionsgeschichte der Seite, keine Lizenz angegeben. Ausgabe ${ausgabe(zim)}. Text für die Anzeige umgebaut, Bilder fehlen.`,
      };
    },
    async suche(bereich, q) {
      const buecher = (bereich === "alle" ? (["wiki", "wikipedia"] as const) : [bereich]).filter((b) => zimVon[b]);
      const listen = await Promise.all(
        buecher.map(async (buch) =>
          (await vorschlaege(buch, q, 12))
            .filter((v) => !v.pfad.startsWith("Kategorie:") && v.titel !== "Main Page")
            .map((v): Treffer => ({
              art: buch,
              titel: v.titel,
              text: NAMEN[buch],
              ziel: `/wissen/${buch}/artikel/${encodeURIComponent(kennung(v.pfad))}`,
            })),
        ),
      );
      return listen.flat();
    },
  };
}
