import { describe, expect, it } from "vitest";
import { zerlegen } from "../src/wissen/html.ts";
import { kiwixAusUmgebung, KiwixFehler, kiwixZugang } from "../src/wissen/kiwix-echt.ts";

const WIKIPEDIA = "wikipedia_de_all_maxi_2026-10";
const WIKI = "ceviwiki_de_2026-12";

const text = (html: string, tabellen = true) => {
  const { titel, abschnitte } = zerlegen(html, { link: (h) => (h.startsWith("./") ? `/wissen/wiki/artikel/${h.slice(2)}` : undefined), tabellen, ohne: ["Weblinks"] });
  return { titel, abschnitte: abschnitte.map((a) => [a.titel, a.ebene, a.absaetze.map((p) => p.map((s) => s.text + (s.ziel ? `<${s.ziel}>` : "")).join(""))]) };
};

describe("Seite zerlegen", () => {
  it("lässt nur Text übrig, nie Tags, Skripte, Stile oder Bilder", () => {
    const r = text(`<!DOCTYPE html><html><head><title>Kopf &amp; Titel</title><script>alert("x")</script><style>p{}</style></head>
      <body><h1>Der Titel</h1><p onclick="x()">Hallo <b>Welt</b><script>boese()</script><img src="x.png" alt="Bild"> und <style>q{}</style>mehr &lt;b&gt;&auml;&#8211;&#x41;</p>
      <iframe src="https://fremd.example"></iframe><p style="display:none">versteckt</p></body></html>`);
    expect(r).toEqual({ titel: "Der Titel", abschnitte: [[null, 2, ["Hallo Welt und mehr <b>ä–A"]]] });
  });

  it("macht Überschriften zu Abschnitten und lässt gewählte Abschnitte samt Unterabschnitten weg", () => {
    const r = text(`<h2>Eins</h2><p>a</p><h3>Unter</h3><p>b</p><h4>Tiefer</h4><p>c</p><h2>Weblinks</h2><p>x</p><h3>Auch weg</h3><p>y</p><h2>Zwei</h2><p>d</p>`);
    expect(r.abschnitte).toEqual([
      ["Eins", 2, ["a"]],
      ["Unter", 3, ["b"]],
      ["Tiefer", 3, ["c"]],
      ["Zwei", 2, ["d"]],
    ]);
  });

  it("behält nur Links ins eigene Buch, alle anderen bleiben Text", () => {
    const r = text(`<p>Siehe <a href="./Knoten">Knoten</a>, <a href="https://fremd.example/x">fremd</a>, <a href="javascript:alert(1)">js</a> und <a href="#oben">Anker</a>.</p>`);
    expect(r.abschnitte[0][2]).toEqual(["Siehe Knoten</wissen/wiki/artikel/Knoten>, fremd, js und Anker."]);
  });

  it("liest Listen und Tabellen als Absätze, wenn gewünscht, und lässt Infoboxen sonst weg", () => {
    const html = `<ul><li>eins</li><li>zwei <i>kursiv</i></li></ul><table class="infobox"><tr><td>Fakt</td></tr></table><table><tr><th>Kopf</th><td>Zelle</td></tr></table>`;
    expect(text(html).abschnitte[0][2]).toEqual(["• eins", "• zwei kursiv", "Kopf", "Zelle"]);
    expect(text(html, false).abschnitte[0][2]).toEqual(["• eins", "• zwei kursiv"]);
  });

  it("lässt Einzelnachweise, Navigation und Bearbeiten-Links weg, wandelt Hoch- und Tiefstellung um", () => {
    const r = text(`<p>CO<sub>2</sub> und m<sup>2</sup>, x<sup class="mw-ref reference">[1]</sup>.<span class="mw-editsection">bearbeiten</span></p>
      <ol class="mw-references"><li>Beleg</li></ol><div class="navbox">Navigation</div><div class="hatnote">Hinweis</div><p>.</p><p> </p>`);
    expect(r.abschnitte[0][2]).toEqual(["CO₂ und m², x."]);
  });

  it("entfernt Umschalter der Schreibrichtung und Steuerzeichen", () => {
    expect(text("<p>a\u202eb\u0000c\u00add</p>").abschnitte[0][2]).toEqual(["abcd"]);
  });

  it("kürzt sehr lange Artikel und meldet leere Seiten", () => {
    const lang = text(`<p>${"wort ".repeat(100_000)}</p><p>mehr</p>`);
    expect(JSON.stringify(lang).length).toBeLessThan(800_000);
    expect(lang.abschnitte[0][2]).toContain("Der Artikel ist hier gekürzt.");
    expect(text("<script>x</script>").abschnitte[0][2]).toEqual(["Diese Seite hat keinen Text."]);
  });

  it("übersteht kaputtes HTML", () => {
    const r = text(`<p>offen <b>fett <a href="./x">link<p>neu</div></span></td>< <3 <!-- <p>Kommentar</p> --> ende`);
    expect(r.abschnitte.flatMap((a) => a[2] as string[]).join("|")).toContain("neu");
  });
});

// Ein nachgestellter kiwix-serve: Pfad -> Antwort
type Antwort = { status?: number; typ?: string; body?: string; ort?: string; kopf?: Record<string, string> };
function stub(seiten: Record<string, Antwort | string>, aufrufe: string[] = []) {
  return (async (ziel: URL) => {
    const u = new URL(ziel);
    aufrufe.push(u.pathname + u.search);
    const a = seiten[u.pathname + u.search] ?? seiten[u.pathname];
    if (a === undefined) return new Response("nein", { status: 404, headers: { "Content-Type": "text/html" } });
    const e = typeof a === "string" ? { body: a } : a;
    const typ = e.typ ?? (u.pathname === "/suggest" ? "application/json; charset=utf-8" : "text/html");
    return new Response(e.body ?? "", { status: e.status ?? 200, headers: { "Content-Type": typ, ...(e.ort ? { Location: e.ort } : {}), ...e.kopf } });
  }) as typeof fetch;
}

const seite = (titel: string, inhalt: string) => `<html><head><title>${titel}</title></head><body><h1>${titel}</h1>${inhalt}</body></html>`;
const vorschlag = (...eintraege: [string, string][]) =>
  JSON.stringify([
    ...eintraege.map(([value, path]) => ({ value, label: `<b>${value}</b>`, kind: "path", path })),
    { value: "x ", label: "containing", kind: "pattern" },
  ]);
const kiwix = (seiten: Record<string, Antwort | string>, extra = {}) =>
  kiwixZugang({ url: "http://127.0.0.1:8081", wikipedia: WIKIPEDIA, wiki: WIKI, holen: stub(seiten), ...extra });

describe("Kiwix-Zugang", () => {
  it("holt einen Artikel und baut Ziele, Quelle und Lizenzhinweis", async () => {
    const k = kiwix({
      [`/content/${WIKIPEDIA}/B%C3%A4rlauch`]: seite("Bärlauch", `<h2>Merkmale</h2><p>Siehe <a href="Rotbuche">Rotbuche</a> und <a href="Gerichte/Pesto">Pesto</a>.</p><h2>Weblinks</h2><p>weg</p>`),
    });
    const a = await k.artikel("wikipedia", "Bärlauch");
    expect(a).toMatchObject({ id: "Bärlauch", titel: "Bärlauch", pfad: ["Wikipedia"], zurueck: "/wissen/wikipedia", bild: false, schritte: [], fakten: [], verwandt: [] });
    expect(a!.abschnitte).toEqual([
      { titel: "Merkmale", ebene: 2, absaetze: [[{ text: "Siehe " }, { text: "Rotbuche", ziel: "/wissen/wikipedia/artikel/Rotbuche" }, { text: " und " }, { text: "Pesto", ziel: "/wissen/wikipedia/artikel/Gerichte~Pesto" }, { text: "." }]] },
    ]);
    expect(a!.quelle).toBe("Quelle: Wikipedia, Artikel «Bärlauch», Autorenliste in der Online-Version, CC BY-SA 4.0. Ausgabe Oktober 2026. Text für die Anzeige umgebaut, Bilder fehlen.");
    expect((await k.wikipedia()).lizenz).toContain("CC BY-SA 4.0");
    expect((await k.artikel("wiki", "Maurerknoten"))).toBeNull();
  });

  it("folgt Umleitungen innerhalb von Kiwix, nie nach aussen", async () => {
    const k = kiwix({
      [`/content/${WIKIPEDIA}/Pilz`]: { status: 302, ort: `/content/${WIKIPEDIA}/Pilze` },
      [`/content/${WIKIPEDIA}/Pilze`]: seite("Pilze", "<p>Text</p>"),
      [`/content/${WIKIPEDIA}/Aussen`]: { status: 302, ort: "https://fremd.example/x" },
      [`/content/${WIKIPEDIA}/Anderes`]: { status: 302, ort: `/raw/${WIKIPEDIA}/content/X` },
      [`/content/${WIKIPEDIA}/Kreis`]: { status: 302, ort: `/content/${WIKIPEDIA}/Kreis` },
    });
    expect(await k.artikel("wikipedia", "Pilz")).toMatchObject({ id: "Pilze", titel: "Pilze" });
    for (const id of ["Aussen", "Anderes", "Kreis"]) await expect(k.artikel("wikipedia", id)).rejects.toBeInstanceOf(KiwixFehler);
  });

  it("meldet Zeitlimit, zu grosse und falsche Antworten als 503, nie als Absturz", async () => {
    const haengt = (async (_: unknown, o: RequestInit) => new Promise((_, nein) => o.signal!.addEventListener("abort", () => nein(o.signal!.reason)))) as unknown as typeof fetch;
    await expect(kiwixZugang({ url: "http://127.0.0.1:1", wikipedia: WIKIPEDIA, holen: haengt, zeitMs: 20 }).artikel("wikipedia", "A")).rejects.toMatchObject({ status: 503, code: "KIWIX" });
    const k = kiwix({
      [`/content/${WIKIPEDIA}/Gross`]: { body: "x".repeat(9 * 1024 * 1024) },
      [`/content/${WIKIPEDIA}/Gross2`]: { body: "x", kopf: { "Content-Length": String(99 * 1024 * 1024) } },
      [`/content/${WIKIPEDIA}/Bild`]: { typ: "image/png", body: "PNG" },
      [`/content/${WIKIPEDIA}/Kaputt`]: { status: 500 },
      "/suggest": { body: "kein json" },
    });
    for (const id of ["Gross", "Gross2", "Bild", "Kaputt"]) await expect(k.artikel("wikipedia", id), id).rejects.toMatchObject({ status: 503 });
    await expect(k.suche("wikipedia", "x")).rejects.toMatchObject({ status: 503 });
  });

  it("ohne ZIM für das Buch: nicht angebunden", async () => {
    const k = kiwixZugang({ url: "http://127.0.0.1:8081", wikipedia: WIKIPEDIA, holen: stub({}) });
    await expect(k.wiki()).rejects.toMatchObject({ status: 501, code: "NICHT_ANGEBUNDEN" });
    await expect(k.artikel("wiki", "X")).rejects.toMatchObject({ status: 501 });
    expect(await k.suche("alle", "x")).toEqual([]);
  });

  it("nimmt keine Pfade aus dem Buch heraus und keine fremden Adressen", async () => {
    const aufrufe: string[] = [];
    const k = kiwixZugang({ url: "http://127.0.0.1:8081", wikipedia: WIKIPEDIA, holen: stub({}, aufrufe) });
    for (const id of ["..", "~..~x", "a~..~b", ".", "a\\b", "x\u0000y", "", "a".repeat(400)]) expect(await k.artikel("wikipedia", id), id).toBeNull();
    expect(aufrufe).toEqual([]);
    for (const url of ["http://example.com:8081", "https://127.0.0.1", "http://192.168.8.1:8081"]) expect(() => kiwixZugang({ url, wikipedia: WIKIPEDIA })).toThrow();
    expect(() => kiwixZugang({ url: "http://127.0.0.1:8081", wikipedia: "../x" })).toThrow();
    expect(kiwixAusUmgebung({})).toBeUndefined();
    expect(kiwixAusUmgebung({ OUTPOST_KIWIX: "http://fremd.example" })).toBeUndefined();
    expect(kiwixAusUmgebung({ OUTPOST_KIWIX: "http://127.0.0.1:8081", OUTPOST_KIWIX_WIKI: WIKI })).toBeDefined();
  });

  it("sucht über Kiwix, ohne Kategorieseiten und Verweise auf die Volltextsuche", async () => {
    const k = kiwix({
      [`/suggest?content=${WIKIPEDIA}&term=Pilz&count=12`]: vorschlag(["Pilz", "Pilz"], ["Pilz (Begriff)", "Pilz_(Begriff)"]),
      [`/suggest?content=${WIKI}&term=Pilz&count=12`]: vorschlag(["Kategorie:Pilze", "Kategorie:Pilze"], ["Main Page", "index"], ["Pilzgericht", "Pilzgericht"]),
    });
    expect((await k.suche("alle", "Pilz")).map((t) => [t.art, t.titel, t.ziel])).toEqual([
      ["wiki", "Pilzgericht", "/wissen/wiki/artikel/Pilzgericht"],
      ["wikipedia", "Pilz", "/wissen/wikipedia/artikel/Pilz"],
      ["wikipedia", "Pilz (Begriff)", "/wissen/wikipedia/artikel/Pilz_(Begriff)"],
    ]);
  });

  it("zeigt von den Wikipedia-Themen nur Titel, die im ZIM stehen, und merkt sie sich", async () => {
    const aufrufe: string[] = [];
    const geholt = stub(
      {
        [`/suggest?content=${WIKIPEDIA}&term=Fliegenpilz&count=3`]: vorschlag(["Fliegenpilz-Verwandte", "Fliegenpilz-Verwandte"], ["Fliegenpilz", "Fliegenpilz"]),
        [`/suggest?content=${WIKIPEDIA}&term=Reh&count=3`]: vorschlag(["Reh", "Reh"]),
      },
      aufrufe,
    );
    const k = kiwixZugang({ url: "http://127.0.0.1:8081", wikipedia: WIKIPEDIA, holen: geholt });
    const w = await k.wikipedia();
    expect(w.stand).toBe("Deutsche Wikipedia, Ausgabe Oktober 2026");
    expect(w.themen.map((t) => [t.id, t.artikel.map((a) => a.titel)])).toEqual([
      ["pilze", ["Fliegenpilz"]],
      ["tiere", ["Reh"]],
    ]);
    const n = aufrufe.length;
    await k.wikipedia();
    expect(aufrufe).toHaveLength(n);
  });

  it("baut die Kategorien des Cevi-Wikis aus den Kategorieseiten des ZIM", async () => {
    const kat = (unter: [string, string][], seiten: [string, string][]) =>
      `<html><body><div id="mw-content-text"><div class="mw-category-generated">` +
      (unter.length ? `<div id="mw-subcategories"><ul>${unter.map(([t, p]) => `<li><a href="${encodeURIComponent(p)}" title="${t}">${t}</a></li>`).join("")}</ul></div>` : "") +
      (seiten.length ? `<div id="mw-pages"><div class="mw-category-group"><h3>X</h3><ul>${seiten.map(([t, p]) => `<li><a href="${encodeURIComponent(p)}">${t}</a></li>`).join("")}</ul></div></div>` : "") +
      `</div></div><div id="catlinks"><ul><li><a href="Kategorie%3AKatzen">Katzen</a></li></ul></div></body></html>`;
    const k = kiwix({
      [`/content/${WIKI}/Kategorie%3A!Hauptkategorie`]: kat([["Cevi-Wissen", "Kategorie:Cevi-Wissen"], ["Leer", "Kategorie:Leer"]], []),
      [`/content/${WIKI}/Kategorie%3ACevi-Wissen`]: kat([["Pioniertechnik", "Kategorie:Pioniertechnik"]], [["Cevi-Lied", "Cevi-Lied"]]),
      [`/content/${WIKI}/Kategorie%3APioniertechnik`]: kat([["Knoten", "Kategorie:Knoten"]], [["Blache", "Blache"]]),
      [`/content/${WIKI}/Kategorie%3AKnoten`]: kat([], [["Mastwurf", "Mastwurf"], ["Maurerknoten", "Maurerknoten"], ["Ärmelknoten", "Ärmelknoten"]]),
      [`/content/${WIKI}/Kategorie%3ALeer`]: kat([], []),
    });
    const w = await k.wiki();
    expect(w).toMatchObject({ stand: "Cevi-Wiki, Ausgabe Dezember 2026", artikel: 5 });
    expect(w.lizenz).toContain("nennt keine Lizenz");
    expect(w.bereiche).toEqual([
      {
        id: "cevi-wissen",
        titel: "Cevi-Wissen",
        kategorien: [
          { id: "cevi-wissen-cevi-wissen", titel: "Cevi-Wissen", anzahl: 1 },
          { id: "cevi-wissen-pioniertechnik", titel: "Pioniertechnik", anzahl: 4 },
        ],
      },
    ]);
    expect(await k.kategorie("cevi-wissen-pioniertechnik")).toEqual({
      id: "cevi-wissen-pioniertechnik",
      titel: "Pioniertechnik",
      bereich: { id: "cevi-wissen", titel: "Cevi-Wissen" },
      unter: [{ id: "cevi-wissen-knoten", titel: "Knoten", anzahl: 3 }],
      seiten: [{ id: "Blache", titel: "Blache" }],
    });
    expect((await k.kategorie("cevi-wissen-knoten"))!.seiten.map((s) => s.titel)).toEqual(["Ärmelknoten", "Mastwurf", "Maurerknoten"]);
    expect(await k.kategorie("gibtsnicht")).toBeNull();
  });
});
