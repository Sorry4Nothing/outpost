// Zerlegt ein Swissmedic-Dokument (XHTML der Patienten- oder Fachinformation) in Abschnitte aus reinem Text.
// Von Fremd-HTML bleibt nichts übrig: alle Tags fallen weg, es zählen nur Text, Zeilenumbrüche und Tabellenzeilen.
import { entitaeten } from "./quellen.ts";

export type Abschnitt = { titel: string; text: string };

// Latin-1 von U+00A0 bis U+00FF in der Reihenfolge der HTML-Namen
const LATIN1 =
  "nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml".split(
    " ",
  );
const NAMEN: Record<string, string> = Object.fromEntries(LATIN1.map((n, i) => [n, String.fromCharCode(0xa0 + i)]));
Object.assign(NAMEN, {
  ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", sbquo: "‚", ldquo: "“", rdquo: "”", bdquo: "„", hellip: "…",
  bull: "•", frasl: "⁄", lsaquo: "‹", rsaquo: "›", trade: "™", euro: "€", permil: "‰", prime: "′", Prime: "″", minus: "−", ge: "≥", le: "≤", ne: "≠",
  asymp: "≈", infin: "∞", rarr: "→", larr: "←", harr: "↔", uarr: "↑", darr: "↓", alpha: "α", beta: "β", gamma: "γ",
  delta: "δ", mu: "μ", Delta: "Δ", lambda: "λ", pi: "π", sigma: "σ", omega: "ω", ensp: " ", emsp: " ", thinsp: " ",
  OElig: "Œ", oelig: "œ", Scaron: "Š", scaron: "š", Yuml: "Ÿ", fnof: "ƒ", circ: "ˆ", tilde: "˜", dagger: "†", Dagger: "‡",
});

// Wörter, die keine Entität kennen, bleiben sichtbar stehen: lieber ein auffälliges «&name;» als ein stilles Loch
export const unbekannt = new Set<string>();

export function text(html: string): string {
  const s = html
    // Tabellen: eine Zeile je <tr>, Zellen durch « | » getrennt
    .replace(/<table\b[\s\S]*?<\/table>/gi, (t) =>
      t
        .split(/<\/tr>/i)
        .map((zeile) =>
          [...zeile.matchAll(/<td\b[\s\S]*?<\/td>/gi)]
            .map((z) => zelle(z[0]))
            .filter(Boolean)
            .join(" | "),
        )
        .filter(Boolean)
        .join("\n") + "\n",
    )
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h\d|tr)>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return bereinigen(s);
}

// Eine Zelle ist eine Zeile: Umbrüche darin werden zu Leerzeichen
const zelle = (z: string) =>
  z
    .replace(/<(br\s*\/?|\/p|\/div)>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function entitaet(e: string) {
  const name = e.slice(1, -1);
  if (NAMEN[name]) return NAMEN[name];
  const aus = entitaeten(e);
  if (aus === e) unbekannt.add(name);
  return aus;
}

function bereinigen(s: string) {
  return (
    s
      .replace(/&([a-z][a-z0-9]*|#\d+|#x[0-9a-f]+);/gi, (e) => entitaet(e))
      // Aufzählungszeichen der Schrift «Symbol» stehen im Privatbereich
      .replace(/[\uf0b7\uf0a7\uf0d8\uf02d]/g, "•")
      .replace(/[ \t\r\f\v\u00a0]+/g, " ")
      .split("\n")
      .map((z) => z.trim().replace(/^[·•]\s*/, "• "))
      .filter(Boolean)
      .join("\n")
  );
}

// Die Überschriften sind Absätze mit id="section<Nr>"; alles bis zur nächsten gehört zum Abschnitt
export function abschnitte(html: string): Abschnitt[] {
  const koerper = html.slice(Math.max(0, html.search(/<body\b/i))).replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, "");
  const koepfe = [...koerper.matchAll(/<p\b[^>]*\bid="section\d+"[^>]*>([\s\S]*?)<\/p>/g)];
  return koepfe.flatMap((k, i) => {
    const von = k.index + k[0].length;
    const bis = koepfe[i + 1]?.index ?? koerper.length;
    return [{ titel: text(k[1]).replace(/\s+/g, " "), text: text(koerper.slice(von, bis)) }];
  });
}
