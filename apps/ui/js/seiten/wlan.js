// Bildschirm 04: WLAN verbinden; auch ohne Anmeldung erreichbar
import { anfrage } from "../api.js";
import { bildschirmtastatur } from "../bildschirmtastatur.js";
import { blaettern } from "../blaettern.js";
import { el, symbol } from "../dom.js";
import { hinweisband, knopf, kopfzeile, textfeld, zeile, zustandsblock } from "../komponenten.js";
import { gehe } from "../router.js";
import { abfragen } from "../zustand.js";

// Der Router braucht zum Suchen und Verbinden länger als sonst eine Antwort
const SUCHEN_MS = 60_000;

const signal = (stufe) =>
  el(
    "span",
    { class: `signal signal-${stufe}`, role: "img", "aria-label": `Signal ${stufe} von 4` },
    [1, 2, 3, 4].map(() => el("span")),
  );

// Bleibende Seite: Auswahl und Passwort überstehen das Abfragen des Zustands
export function wlan({ status, person }, _teile, zurueck = () => gehe("/")) {
  const kabel = el("span");
  const liste = el("div", { class: "wlan-netze" }, el("p", { class: "gedaempft" }, "Suche WLAN …"));
  const rechts = el("section", { class: "wlan-zugang" });
  let verbunden = null;
  let netz = status?.netz;
  let mitTastatur = status?.tastatur ?? true;
  // Eingabehilfen des gewählten Netzes: je nach angeschlossener Tastatur
  let hilfe = null;

  function stand() {
    kabel.textContent =
      netz === "kabel" ? "Internet kommt über das Netzwerkkabel" : netz === "wlan" ? "Internet kommt über WLAN" : "Kein Internet";
    anfrage("GET", "/api/netz")
      .then((n) => {
        verbunden = n.ssid;
        for (const z of liste.querySelectorAll(".zeile")) {
          z.querySelector(".zeile-text")?.toggleAttribute("hidden", z.dataset.ssid !== verbunden);
        }
      })
      .catch(() => {});
  }

  async function suchen() {
    try {
      const { wlans } = await anfrage("GET", "/api/netz/wlans", undefined, SUCHEN_MS);
      if (!wlans.length) return leer({ titel: "Kein WLAN gefunden", text: "Näher an den Router gehen und nochmals suchen." });
      liste.replaceChildren(...wlans.map(eintrag));
      waehlen(wlans[0]);
      stand();
    } catch {
      leer({ titel: "Suche fehlgeschlagen", text: "Der Koffer konnte die WLAN-Netze nicht laden.", fehler: true });
    }
  }

  function leer(block) {
    liste.replaceChildren(zustandsblock({ ...block, aktion: knopf("Nochmals suchen", { onclick: suchen }) }));
    rechts.replaceChildren();
  }

  function eintrag(w) {
    const knoten = zeile({
      titel: w.ssid,
      text: "Verbunden",
      vorne: signal(w.signal),
      hinten: w.gesichert
        ? el("span", { class: "gedaempft" }, symbol("schloss-wlan"), el("span", { class: "nur-vorlesen" }, "gesichert"))
        : el("span", { class: "gedaempft" }, "offen"),
      onclick: () => {
        waehlen(w);
        rechts.querySelector("input, .knopf-primaer").focus();
      },
    });
    knoten.dataset.ssid = w.ssid;
    knoten.querySelector(".zeile-text").hidden = true;
    return knoten;
  }

  function waehlen(w) {
    for (const z of liste.children) {
      if (z.dataset.ssid === w.ssid) z.setAttribute("aria-current", "true");
      else z.removeAttribute("aria-current");
    }
    const meldung = el("div", { role: "status" });
    const ja = knopf("Verbinden", { art: "primaer", symbolName: "wlan", type: "submit" });
    const knoepfe = el("div", { class: "wlan-knoepfe" }, ja, knopf("Abbrechen", { onclick: zurueck }));
    let feld = null;
    let passwort = null;
    hilfe = null;
    if (w.gesichert) {
      feld = textfeld(`Passwort für «${w.ssid}»`, { typ: "password" });
      passwort = feld.querySelector("input");
      passwort.maxLength = 63;
      const zeigen = knopf("Anzeigen", {
        onclick: () => {
          const verdeckt = passwort.type === "password";
          passwort.type = verdeckt ? "text" : "password";
          zeigen.textContent = verdeckt ? "Verbergen" : "Anzeigen";
        },
      });
      feld.querySelector(".feld-rahmen").after(zeigen);
      feld.classList.add("wlan-passwort");
      hilfe = {
        hinweis: el(
          "p",
          { class: "gedaempft wlan-hinweis" },
          "Passwort mit der Tastatur eingeben. Ist keine Tastatur angeschlossen, erscheint hier eine Bildschirmtastatur.",
        ),
        tasten: bildschirmtastatur(passwort),
      };
      tastaturZeigen();
    }

    async function verbinden(e) {
      e.preventDefault();
      meldung.replaceChildren();
      if (passwort && passwort.value.length < 8) {
        meldung.append(hinweisband("Das Passwort hat mindestens 8 Zeichen.", "fehler"));
        return passwort.focus();
      }
      ja.disabled = true;
      try {
        await anfrage("POST", "/api/netz/verbinden", { ssid: w.ssid, passwort: passwort?.value }, SUCHEN_MS);
        if (passwort) passwort.value = "";
        meldung.append(hinweisband(`Verbunden mit «${w.ssid}».`, "ok"));
        await abfragen();
        stand();
      } catch (f) {
        const text =
          f.code === "PASSWORT_FALSCH"
            ? "Das Passwort stimmt nicht. Gib es nochmals ein."
            : "Verbinden hat nicht geklappt. Versuche es nochmals.";
        meldung.append(hinweisband(text, "fehler"));
        passwort?.select();
      }
      ja.disabled = false;
    }

    rechts.replaceChildren(
      el(
        "form",
        { onsubmit: verbinden, novalidate: true },
        feld ?? el("p", {}, `«${w.ssid}» ist offen und braucht kein Passwort.`),
        knoepfe,
        meldung,
      ),
      ...(hilfe ? [hilfe.hinweis, hilfe.tasten] : []),
    );
  }

  function tastaturZeigen() {
    if (!hilfe) return;
    hilfe.hinweis.hidden = !mitTastatur;
    hilfe.tasten.hidden = mitTastatur;
  }

  stand();
  suchen();

  return {
    elemente: [
      kopfzeile({ variante: "unterseite", titel: "WLAN verbinden", status, person, zurueck }),
      el(
        "main",
        { class: "seite wlan" },
        el(
          "section",
          { class: "wlan-liste" },
          el("p", { class: "gedaempft wlan-kabel" }, symbol("kabel"), kabel),
          el("h2", { class: "gedaempft" }, "WLAN in der Nähe"),
          blaettern(liste),
        ),
        rechts,
      ),
    ],
    nachfuehren({ status: neu }) {
      if (!neu) return;
      if (neu.tastatur !== mitTastatur) {
        mitTastatur = neu.tastatur;
        tastaturZeigen();
      }
      if (neu.netz !== netz) {
        netz = neu.netz;
        stand();
      }
    },
  };
}
