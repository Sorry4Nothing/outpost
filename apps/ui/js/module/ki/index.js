// Bildschirm 37: KI «Outpost». Ein Verlauf pro Person, nur Text.
import { anfrage, ApiFehler } from "../../api.js";
import { bildschirmtastatur } from "../../bildschirmtastatur.js";
import { el, symbol } from "../../dom.js";
import { hinweisband, knopf, kopfzeile, textfeld, zustandsblock } from "../../komponenten.js";
import { gehe } from "../../router.js";

const tagName = (d) =>
  d.toDateString() === new Date().toDateString()
    ? "Heute"
    : d.toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" });

const zeichen = () => el("span", { class: "ki-zeichen", "aria-hidden": "true" }, symbol("outpost", "zeichen"));

// anfrage() wartet auf die ganze Antwort; hier kommt sie Zeile für Zeile
async function strom(frage, signal, beginn, beiZeile) {
  const antwort = await fetch("/api/ki/frage", {
    method: "POST",
    cache: "no-store",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ frage }),
  });
  if (!antwort.ok) {
    const daten = await antwort.json().catch(() => null);
    throw new ApiFehler(antwort.status, daten?.code, daten?.meldung);
  }
  beginn();
  const leser = antwort.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { value, done } = await leser.read();
    if (done) return;
    const zeilen = (rest + value).split("\n");
    rest = zeilen.pop();
    for (const z of zeilen) beiZeile(JSON.parse(z));
  }
}

// Bleibende Seite: Eingabe, Scrollposition und laufende Antwort überstehen das Abfragen des Zustands
function ki({ status, person }) {
  const kopf = kopfzeile({ variante: "unterseite", titel: "KI", status, person, zurueck: () => gehe("/") });
  if (!status?.lager) {
    const block = zustandsblock({
      titel: "Kein Lager geladen",
      text: "Outpost beantwortet Fragen, sobald ein Lager auf dem Koffer ist.",
    });
    return { elemente: [kopf, el("main", { class: "seite platzhalter" }, block)], nachfuehren() {} };
  }

  const verlauf = el("div", { class: "ki-verlauf", role: "region", "aria-label": "Verlauf", tabindex: "0" });
  // Vorgelesen wird die fertige Antwort, nicht jedes Wort
  const ansage = el("p", { class: "nur-vorlesen", role: "status" });
  const meldung = el("div");
  const leer = el("p", { class: "gedaempft" }, "Frag Outpost etwas zum Lager, zum Beispiel: «Wer hat heute Nachtwache?»");
  const feld = textfeld("Frage", { namenVerstecken: true });
  const eingabe = feld.querySelector("input");
  eingabe.maxLength = 500;
  eingabe.placeholder = "Frage an Outpost";
  // Gesperrt, bis der Verlauf da ist und solange eine Antwort läuft
  const senden = knopf("Fragen", { art: "primaer", symbolName: "senden", type: "submit", disabled: true });
  const tasten = bildschirmtastatur(eingabe);
  tasten.hidden = status.tastatur;
  let letzterTag = "";

  // Folgt dem Ende nur, wenn niemand hochgescrollt hat
  function nachUnten(aendern) {
    const unten = verlauf.scrollHeight - verlauf.scrollTop - verlauf.clientHeight < 40;
    aendern();
    if (unten) verlauf.scrollTop = verlauf.scrollHeight;
  }

  function beitrag({ zeit, frage }) {
    const tag = tagName(new Date(zeit));
    if (tag !== letzterTag) verlauf.append(el("h2", { class: "ki-tag" }, (letzterTag = tag)));
    const text = el("p", { class: "ki-text" });
    const fuss = el("div", { class: "ki-fuss" });
    verlauf.append(
      el("p", { class: "ki-frage" }, el("span", { class: "nur-vorlesen" }, "Du: "), frage),
      el(
        "article",
        { class: "ki-antwort" },
        zeichen(),
        el(
          "div",
          { class: "ki-inhalt" },
          el("p", { class: "ki-wer" }, el("strong", {}, "Outpost"), " · kann Fehler machen"),
          text,
          fuss,
        ),
      ),
    );
    const hinweis = (satz) => [el("p", { class: "gedaempft" }, satz)];
    return {
      text,
      stand(stand, quellen = []) {
        if (stand === "laeuft") fuss.replaceChildren(...hinweis("Outpost schreibt …"));
        else if (stand === "abgebrochen") fuss.replaceChildren(...hinweis("Die Antwort ist unvollständig. Frag nochmals."));
        else fuss.replaceChildren(...quellen.map((q) => knopf(`Quelle: ${q.titel}`, { klein: true, onclick: () => gehe(q.pfad) })));
      },
    };
  }

  function laden() {
    anfrage("GET", "/api/ki/verlauf")
      .then(({ eintraege }) => {
        letzterTag = "";
        verlauf.replaceChildren();
        for (const e of eintraege) {
          const b = beitrag(e);
          b.text.textContent = e.antwort;
          b.stand(e.stand, e.quellen);
        }
        if (!eintraege.length) verlauf.append(leer);
        verlauf.scrollTop = verlauf.scrollHeight;
        // Gleich nach dem Verlassen kennt der Server den Abbruch manchmal noch nicht: nachfragen, bis alles fertig ist
        senden.disabled = eintraege.some((e) => e.stand === "laeuft");
        if (senden.disabled) setTimeout(() => verlauf.isConnected && laden(), 500);
      })
      .catch(() =>
        verlauf.replaceChildren(
          zustandsblock({
            titel: "Verlauf lässt sich nicht laden",
            text: "Versuche es nochmals.",
            fehler: true,
            aktion: knopf("Nochmals laden", { onclick: laden }),
          }),
        ),
      );
  }

  async function fragen(e) {
    e.preventDefault();
    const frage = eingabe.value.trim();
    eingabe.focus();
    if (!frage || senden.disabled) return;
    senden.disabled = true;
    meldung.replaceChildren();
    const abbruch = new AbortController();
    // Seite verlassen oder abgemeldet (app.js geht dann auf «/»): Strom abbrechen
    window.addEventListener("hashchange", () => abbruch.abort(), { once: true, signal: abbruch.signal });
    let b = null;
    let fertig = false;
    const beginn = () => {
      eingabe.value = "";
      leer.remove();
      b = beitrag({ zeit: new Date(), frage });
      b.stand("laeuft");
      verlauf.scrollTop = verlauf.scrollHeight;
      ansage.textContent = "Outpost antwortet.";
    };
    const beiZeile = (z) =>
      nachUnten(() => {
        if (z.text) b.text.append(z.text);
        if (z.ende) {
          fertig = true;
          b.stand("fertig", z.quellen);
          ansage.textContent = `Outpost: ${b.text.textContent}`;
        }
      });
    try {
      await strom(frage, abbruch.signal, beginn, beiZeile);
    } catch (f) {
      if (!b && !abbruch.signal.aborted) {
        const text = f.code === "LAEUFT" ? "Outpost antwortet noch. Warte kurz." : "Fragen hat nicht geklappt. Versuche es nochmals.";
        nachUnten(() => meldung.append(hinweisband(text, "fehler")));
      }
    }
    if (b && !fertig) {
      nachUnten(() => b.stand("abgebrochen"));
      ansage.textContent = "Die Antwort ist unvollständig.";
    }
    abbruch.abort();
    senden.disabled = false;
  }

  laden();

  return {
    elemente: [
      kopf,
      el(
        "main",
        { class: "seite ki" },
        el(
          "div",
          { class: "ki-leiste" },
          zeichen(),
          el(
            "div",
            {},
            el("h2", { class: "titel" }, "Outpost"),
            el("p", { class: "gedaempft" }, "Läuft nur im Koffer · ohne Internet · sieht nur, was du sehen darfst"),
          ),
          el("p", { class: "gedaempft ki-loeschen" }, "Dein Verlauf mit Outpost wird bei der Rückgabe des Lagers gelöscht"),
        ),
        verlauf,
        el("div", { class: "ki-unten" }, meldung, el("form", { class: "ki-eingabe", onsubmit: fragen }, feld, senden), tasten),
        ansage,
      ),
    ],
    nachfuehren({ status: neu }) {
      if (neu && tasten.hidden !== neu.tastatur) nachUnten(() => (tasten.hidden = neu.tastatur));
    },
  };
}

export default { seiten: { "/ki": ki } };
