// Bildschirm 17: Tageswahl, Programm aus eCamp und Dienste aus Cevi OS
import { anfrage } from "../../api.js";
import { el, symbol } from "../../dom.js";
import { ECAMP_HINWEIS, ecampRahmen } from "../../ecamp.js";
import { chip, dialog, hinweisband, knopf, zeile, zustandsblock } from "../../komponenten.js";
import { darf } from "../../rechte.js";
import { gehe } from "../../router.js";
import { balken, kurzdatum, ladeFehler, seite, stand } from "./teile.js";

// So oft wird nachgeladen, damit «Jetzt» nicht stehen bleibt
const TAKT = 60_000;

export function liste(zustand, wunsch) {
  const zurueck = () => gehe("/");
  const lager = zustand.status?.lager;
  // Ohne Programm fehlt die Kachel; die Adresse lässt sich trotzdem aufrufen
  if (!lager || lager.programm === false) {
    const leer = zustandsblock(
      lager
        ? { titel: "Kein Programm", text: "Das Lager wurde ohne Programm aus eCamp geholt." }
        : { titel: "Kein Lager geladen", text: "Hole zuerst ein Lager mit der Sync-Taste am Koffer." },
    );
    return seite(zustand, zurueck, el("div", { class: "heute-inhalt" }, leer));
  }

  let tag = wunsch;
  let gezeigt = "";
  const tage = el("div", { class: "heute-tage", role: "group", "aria-label": "Lagertag" });
  const standText = el("p", { class: "heute-stand gedaempft" });
  const meldung = el("div", { class: "heute-meldung", role: "status" });
  const inhalt = el("div", { class: "heute-inhalt" }, el("p", { class: "gedaempft" }, "Lade Programm …"));
  const neu =
    darf(zustand.person, "ecamp.aktualisieren") &&
    knopf("Aktualisieren", { symbolName: "aktualisieren", klein: true, onclick: aktualisieren });

  async function laden() {
    const gefragt = tag;
    let daten;
    try {
      daten = await anfrage("GET", gefragt ? `/api/lager/heute?tag=${encodeURIComponent(gefragt)}` : "/api/lager/heute");
    } catch (f) {
      if (gefragt !== tag) return;
      // Adresse mit einem Tag, den es nicht gibt: heute zeigen
      if (gefragt && (f.status === 400 || f.status === 404)) {
        tag = undefined;
        return laden();
      }
      // Beim stillen Nachladen bleibt stehen, was schon da ist
      if (!gezeigt) inhalt.replaceChildren(ladeFehler(laden));
      return;
    }
    // Inzwischen wurde ein anderer Tag gewählt
    if (gefragt !== tag) return;
    tag = daten.tag;
    zeigen(daten);
  }

  function waehlen(datum) {
    tag = datum;
    gezeigt = "";
    meldung.replaceChildren();
    markieren();
    // Ohne hashchange: Die Seite bleibt stehen und der Fokus auf dem Tag
    history.replaceState(null, "", `#/heute/${datum}`);
    laden();
  }

  function markieren() {
    for (const c of tage.children) c.setAttribute("aria-pressed", String(c.dataset.datum === tag));
  }

  function zeigen(daten) {
    const jetzt = JSON.stringify(daten);
    if (jetzt === gezeigt) return;
    gezeigt = jetzt;
    if (!tage.children.length) {
      tage.append(
        ...daten.tage.map((datum) => {
          const text = datum === daten.heute ? `${kurzdatum(datum)} · heute` : kurzdatum(datum);
          const knoten = chip(text, { onclick: () => waehlen(datum) });
          knoten.dataset.datum = datum;
          return knoten;
        }),
      );
      markieren();
      tage.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
    }
    standText.replaceChildren("Programm aus eCamp", el("br"), `Stand ${stand(daten.stand)}`);

    const fokus = document.activeElement?.dataset?.punkt;
    const titel = ["Programm", daten.tagesverantwortlich && `Tagesverantwortlich: ${daten.tagesverantwortlich}`];
    inhalt.replaceChildren(
      el(
        "section",
        { class: "heute-programm" },
        el("h2", { class: "heute-ueberschrift" }, titel.filter(Boolean).join(" · ")),
        daten.punkte.length
          ? el("ul", {}, daten.punkte.map((p) => el("li", {}, eintrag(p))))
          : el("p", { class: "gedaempft" }, "Für diesen Tag ist noch nichts geplant."),
      ),
      el(
        "section",
        { class: "heute-dienste" },
        el("h2", { class: "heute-ueberschrift" }, "Dienste"),
        daten.dienste.length
          ? el("ul", {}, daten.dienste.map((d) => el("li", {}, zeile({ titel: d.name, text: d.personen }))))
          : el("p", { class: "gedaempft" }, "Keine Dienste eingetragen."),
      ),
    );
    if (fokus) inhalt.querySelector(`[data-punkt="${CSS.escape(fokus)}"]`)?.focus();
  }

  function eintrag(p) {
    const knoten = zeile({
      titel: [p.jetzt && el("span", { class: "punkt-marke heute-marke" }, "Jetzt"), p.titel],
      // Das Kürzel steht dabei, damit die Kategorie nicht nur an der Farbe hängt
      text: [p.ort, p.kategorie.kuerzel].filter(Boolean).join(" · "),
      vorne: [el("span", { class: "zahl heute-zeit" }, p.von), balken(p.kategorie.farbe)],
      hinten: symbol("zurueck", "symbol heute-pfeil"),
      onclick: () => gehe(`/heute/punkt/${p.id}`),
    });
    if (p.jetzt) knoten.classList.add("heute-jetzt");
    knoten.dataset.punkt = p.id;
    return knoten;
  }

  async function aktualisieren() {
    neu.disabled = true;
    meldung.replaceChildren();
    let fehler = null;
    try {
      await anfrage("POST", "/api/lager/programm/aktualisieren");
      await laden();
      meldung.append(hinweisband("Programm aus eCamp aktualisiert.", "ok"));
    } catch (f) {
      fehler = f;
    }
    neu.disabled = false;
    if (!neu.isConnected) return;
    // Vor dem Dialog: Nach dem Schliessen kehrt der Fokus hierher zurück
    neu.focus();
    if (fehler?.code === "KEIN_INTERNET") {
      nachfragen({
        titel: "Kein Internet",
        symbolName: "wlan-aus",
        text: "Zum Aktualisieren braucht der Koffer Internet. Verbinde ein WLAN oder stecke ein Netzwerkkabel ein.",
        knopfText: "WLAN verbinden",
        weiter: () => gehe("/wlan"),
      });
    } else if (fehler?.code === "ECAMP_ANMELDUNG") {
      const fenster = nachfragen({
        titel: "Bei eCamp anmelden",
        text: `Danach holt der Koffer das Programm und meldet dich sofort wieder ab. ${ECAMP_HINWEIS}`,
      });
      fenster.querySelector(".dialog-knoepfe").before(
        ecampRahmen(() => {
          fenster.close();
          anmelden();
        }),
      );
      fenster.querySelector(".ecamp-rahmen button").focus();
    } else if (fehler) {
      meldung.append(hinweisband("Aktualisieren hat nicht geklappt. Das bisherige Programm bleibt.", "fehler"));
    }
  }

  async function anmelden() {
    try {
      await anfrage("POST", "/api/lager/programm/ecamp-anmeldung");
    } catch {
      meldung.replaceChildren(hinweisband("Die Anmeldung bei eCamp hat nicht geklappt. Das bisherige Programm bleibt.", "fehler"));
      return;
    }
    await aktualisieren();
  }

  function nachfragen({ knopfText, weiter, ...inhaltDialog }) {
    const fenster = dialog({
      ...inhaltDialog,
      knoepfe: [
        knopfText &&
          knopf(knopfText, {
            art: "primaer",
            onclick: () => {
              fenster.close();
              weiter();
            },
          }),
        knopf("Abbrechen", { onclick: () => fenster.close() }),
      ].filter(Boolean),
    });
    return fenster;
  }

  laden();
  const takt = setInterval(() => (inhalt.isConnected ? laden() : clearInterval(takt)), TAKT);

  return seite(zustand, zurueck, [
    el("div", { class: "heute-leiste" }, tage, el("div", { class: "heute-rechts" }, standText, neu)),
    meldung,
    inhalt,
  ]);
}
