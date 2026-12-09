// Zerlegt die HTML-Seite eines Artikels aus kiwix-serve in die sichere Form der Oberfläche:
// Abschnitte aus Absätzen aus Textstücken mit optionalem Ziel. Von der Seite bleibt nur Text; Tags, Attribute,
// Skripte, Stile, Bilder und fremde Links erreichen die Oberfläche nie. Kein vollständiger HTML-Parser:
// Die Seiten kommen von mwoffliner und sind wohlgeformt, was darüber hinausgeht, wird als Text gelesen.
import type { Abschnitt, Stueck } from "./kiwix.ts";

export type Optionen = {
  // Ziel für einen Link der Seite; undefined: nur der Text bleibt
  link: (href: string) => string | undefined;
  // Tabellen als Absätze lesen (Cevi-Wiki) oder weglassen (Wikipedia: Infoboxen, Navigationsleisten)
  tabellen: boolean;
  // Überschriften, deren Abschnitt wegfällt (Einzelnachweise, Weblinks)
  ohne?: string[];
};

// Mehr Text liest hier niemand; schützt Browser und Speicher
const MAX_ZEICHEN = 400_000;

const VOID = new Set(["br", "hr", "img", "meta", "link", "input", "wbr", "area", "base", "col", "source", "track", "embed"]);
// Inhalt fällt weg
const WEG = new Set([
  "script", "style", "noscript", "template", "head", "svg", "math", "img", "video", "audio", "iframe", "object", "embed",
  "form", "button", "select", "textarea", "input", "canvas", "picture", "figure", "map", "nav", "dialog",
]);
const WEG_KLASSEN = new Set([
  "mw-editsection", "noprint", "navbox", "navbox-inner", "hatnote", "dablink", "rellink", "mw-references", "references",
  "reflist", "refbegin", "toc", "infobox", "sidebar", "ambox", "mbox-small", "metadata", "mw-empty-elt", "zim-footer",
  "mw-jump-link", "vector-toc", "catlinks", "mw-cite-backlink", "mw-ref", "reference", "printfooter", "normdaten",
  "mwo-cat-pagination", "mw-hidden-catlinks", "thumb", "mw-authority-control", "mw-indicators",
]);
const BLOCK = new Set([
  "p", "div", "section", "article", "main", "header", "footer", "aside", "ul", "ol", "dl", "li", "dt", "dd", "blockquote", "pre",
  "table", "thead", "tbody", "tfoot", "tr", "td", "th", "caption", "details", "summary", "figcaption", "address",
]);
const TABELLE = new Set(["table"]);

const HOCH: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "−": "⁻", n: "ⁿ",
};
const TIEF: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉" };

const NAMEN: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", shy: "", ndash: "–", mdash: "—", hellip: "…", laquo: "«",
  raquo: "»", bdquo: "„", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", middot: "·", bull: "•", euro: "€", copy: "©",
  reg: "®", deg: "°", times: "×", minus: "−", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß",
  eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", rarr: "→", larr: "←", plusmn: "±", frac12: "½", sect: "§",
};

export function entschluesseln(s: string): string {
  return s
    .replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]{1,8}));/g, (ganz, dez, hex, name) => {
      if (name) return NAMEN[name] ?? ganz;
      const n = dez ? Number(dez) : parseInt(hex, 16);
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
    })
    .replace(/[\t\n\r\f]/g, " ")
    // Steuerzeichen, weiche Trennstriche und Umschalter der Schreibrichtung: Letztere täuschen Text vor
    .replace(/[\p{Cc}\u00ad\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, "");
}

const TAG = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|<[!?][^>]*>|[^<]+|</g;
const ATTRIBUT = /([a-zA-Z_:][-\w:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

export function attribute(roh: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const [, name, a, b, c] of roh.matchAll(ATTRIBUT)) m.set(name.toLowerCase(), entschluesseln(a ?? b ?? c ?? ""));
  return m;
}

type Rahmen = { name: string; ziel?: string; art?: "hoch" | "tief"; weg: boolean };

export function zerlegen(html: string, o: Optionen): { titel: string | null; abschnitte: Abschnitt[] } {
  const abschnitte: Abschnitt[] = [];
  let aktuell: Abschnitt = { titel: null, ebene: 2, absaetze: [] };
  abschnitte.push(aktuell);
  const stapel: Rahmen[] = [];
  let wegAb = -1;
  let absatz: Stueck[] = [];
  let aufzaehlung = false;
  let ueberschrift: { ebene: number; text: string } | null = null;
  let ausEbene: number | null = null;
  let titelTag: string | null = null;
  let titelH1: string | null = null;
  let h1 = false;
  let zeichen = 0;
  let gekuerzt = false;

  const ziel = () => stapel.findLast((r) => r.ziel !== undefined)?.ziel;
  const art = () => stapel.findLast((r) => r.art)?.art;

  function absatzEnde() {
    const raus: Stueck[] = [];
    let leer = true;
    for (const s of absatz) {
      let t = s.text.replace(/\s+/g, " ");
      if (leer && t.startsWith(" ")) t = t.slice(1);
      if (!t) continue;
      leer = t.endsWith(" ");
      const letztes = raus.at(-1);
      if (letztes && letztes.ziel === s.ziel) letztes.text += t;
      else raus.push(s.ziel === undefined ? { text: t } : { text: t, ziel: s.ziel });
    }
    absatz = [];
    while (raus.length && !raus.at(-1)!.text.trimEnd()) raus.pop();
    if (raus.length) raus.at(-1)!.text = raus.at(-1)!.text.trimEnd();
    // Ein Absatz ohne Buchstaben oder Ziffern ist der Rest einer weggelassenen Formel oder eines Bildes
    if (!raus.some((s) => /[\p{L}\p{N}]/u.test(s.text)) || ausEbene !== null) return;
    const laenge = raus.reduce((n, s) => n + s.text.length, 0);
    if (zeichen + laenge > MAX_ZEICHEN) {
      gekuerzt = true;
      return;
    }
    zeichen += laenge;
    aktuell.absaetze.push(raus);
  }

  function text(roh: string) {
    if (wegAb >= 0 || gekuerzt) return;
    let t = entschluesseln(roh);
    const k = art();
    if (k) t = [...t].map((z) => (k === "hoch" ? HOCH[z] : TIEF[z]) ?? z).join("");
    if (ueberschrift) ueberschrift.text += t;
    else if (h1) titelH1 = (titelH1 ?? "") + t;
    else if (t) {
      if (aufzaehlung && !absatz.length && t.trim()) {
        absatz.push({ text: "• " });
        aufzaehlung = false;
      }
      absatz.push(ziel() === undefined ? { text: t } : { text: t, ziel: ziel() });
    }
  }

  function ueberschriftEnde() {
    const { ebene, text: roh } = ueberschrift!;
    ueberschrift = null;
    const titel = roh.replace(/\s+/g, " ").trim();
    if (!titel) return;
    if (ausEbene !== null && ebene > ausEbene) return;
    ausEbene = o.ohne?.some((x) => x.toLowerCase() === titel.toLowerCase()) ? ebene : null;
    if (ausEbene !== null) return;
    aktuell = { titel, ebene: ebene === 2 ? 2 : 3, absaetze: [] };
    abschnitte.push(aktuell);
  }

  function oeffnen(name: string, a: Map<string, string>) {
    const klassen = (a.get("class") ?? "").split(/\s+/);
    const versteckt = a.has("hidden") || /display\s*:\s*none/i.test(a.get("style") ?? "");
    const weg =
      WEG.has(name) || versteckt || klassen.some((k) => WEG_KLASSEN.has(k)) || (TABELLE.has(name) && !o.tabellen);
    const rahmen: Rahmen = { name, weg };
    if (name === "a" && !weg) rahmen.ziel = o.link(a.get("href") ?? "");
    if (name === "sup") rahmen.art = "hoch";
    if (name === "sub") rahmen.art = "tief";
    // Auch weggelassene Elemente stehen im Stapel, damit ihr Ende erkannt wird
    stapel.push(rahmen);
    if (weg) {
      if (wegAb < 0) wegAb = stapel.length - 1;
      return;
    }
    if (wegAb >= 0) return;
    if (name === "h1") {
      absatzEnde();
      h1 = true;
    } else if (/^h[2-6]$/.test(name)) {
      absatzEnde();
      ueberschrift = { ebene: Number(name[1]), text: "" };
    } else if (BLOCK.has(name)) {
      absatzEnde();
      if (name === "li" || name === "dd") aufzaehlung = name === "li";
    } else if (name === "br") text(" ");
  }

  function schliessen(name: string) {
    const i = stapel.findLastIndex((r) => r.name === name);
    if (i < 0) return;
    const betrifft = wegAb < 0 || i < wegAb;
    stapel.length = i;
    if (wegAb >= i) wegAb = -1;
    if (!betrifft) return;
    if (name === "h1") h1 = false;
    else if (/^h[2-6]$/.test(name) && ueberschrift) ueberschriftEnde();
    else if (BLOCK.has(name)) absatzEnde();
    if (name === "li") aufzaehlung = false;
  }

  TAG.lastIndex = 0;
  let treffer: RegExpExecArray | null;
  while ((treffer = TAG.exec(html))) {
    const [ganz, zu, rohName, rohAttribute] = treffer;
    if (!rohName) {
      if (!ganz.startsWith("<!") && !ganz.startsWith("<?")) text(ganz);
      continue;
    }
    const name = rohName.toLowerCase();
    if (zu) {
      schliessen(name);
      continue;
    }
    if (name === "script" || name === "style" || name === "title" || name === "textarea") {
      // Rohtext bis zum passenden Ende; darin steht kein weiteres Tag
      const ende = html.toLowerCase().indexOf(`</${name}`, TAG.lastIndex);
      const inhalt = html.slice(TAG.lastIndex, ende < 0 ? html.length : ende);
      if (name === "title" && titelTag === null) titelTag = entschluesseln(inhalt).replace(/\s+/g, " ").trim();
      TAG.lastIndex = ende < 0 ? html.length : ende;
      continue;
    }
    oeffnen(name, attribute(rohAttribute));
    if (VOID.has(name) || ganz.endsWith("/>")) schliessen(name);
  }
  absatzEnde();
  if (gekuerzt) aktuell.absaetze.push([{ text: "Der Artikel ist hier gekürzt." }]);

  const nichtLeer = abschnitte.filter((a) => a.absaetze.length > 0);
  const titel = (titelH1 as string | null)?.replace(/\s+/g, " ").trim() || titelTag;
  return {
    titel: titel || null,
    abschnitte: nichtLeer.length ? nichtLeer : [{ titel: null, ebene: 2, absaetze: [[{ text: "Diese Seite hat keinen Text." }]] }],
  };
}
