// Bildschirme 01 bis 03: Sperrbildschirm, «Nicht erkannt», «Kein Zugang»
import { el, symbol } from "../dom.js";
import { datum, knopf, kopfzeile, uhr } from "../komponenten.js";
import { gehe } from "../router.js";
import { herunterfahrenDialog } from "./herunterfahren.js";

const zeitpunkt = (iso) =>
  new Date(iso).toLocaleString("de-CH", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Texte am Sensor; app.js liest dieselben auch vor
export function sensorTexte(anmeldung, lager) {
  if (anmeldung?.code === "NICHT_ERKANNT") {
    return {
      titel: "Nicht erkannt",
      text: "Finger nochmals flach auflegen. Sauberer, trockener Finger hilft.",
      rat: "Klappt es mehrmals nicht: Fingerabdruck in den Einstellungen neu erfassen lassen.",
    };
  }
  if (anmeldung?.code === "KEIN_ZUGANG") {
    return {
      titel: "Kein Zugang",
      text: anmeldung.meldung,
      rat: lager && "Zugang gibt die Lagerleitung in Cevi OS über die Rolle im Lager.",
    };
  }
  return { titel: "Finger auflegen", text: "Sensor in der Schublade vorne am Koffer" };
}

const lagerblock = (lager) =>
  el(
    "div",
    { class: "sperre-lager" },
    el("span", { class: "gedaempft" }, "Geladenes Lager"),
    el("span", { class: "titel" }, lager.name),
    el(
      "span",
      { class: "gedaempft sperre-angaben" },
      `Tag ${lager.tag} von ${lager.tage} · ${lager.teilnehmende} Teilnehmende · zuletzt synchronisiert ${zeitpunkt(lager.synchronisiert)}`,
    ),
    el(
      "span",
      { class: "gedaempft sperre-hinweis" },
      symbol("schloss"),
      "Sync-Taste gesperrt, bis das Lager zurückgegeben ist. Bei Problemen beim Entwickler melden.",
    ),
  );

// Bleibende Seite: Neu gezeichnet wird nur, was sich ändert, sonst flackert sie beim Auflegen eines Fingers
export function sperre(zustand) {
  const links = el(
    "div",
    { class: "sperre-links" },
    el("h1", { class: "nur-vorlesen", tabindex: "-1" }, "Outpost, Sperrbildschirm"),
    el("div", {}, el("div", {}, uhr("titel sperre-uhr")), el("div", {}, uhr("gedaempft sperre-datum", datum))),
  );
  const sensor = el("section", { class: "sensor" });
  let gezeigt = {};

  function nachfuehren({ status, anmeldung }) {
    const lager = status?.lager;
    const welches = JSON.stringify(lager ?? null);
    const versuch = anmeldung?.nr ?? 0;
    if (welches !== gezeigt.lager) {
      links.querySelector(".sperre-lager")?.remove();
      if (lager) links.append(lagerblock(lager));
    }
    if (welches !== gezeigt.lager || versuch !== gezeigt.versuch) {
      const { titel, text, rat } = sensorTexte(anmeldung, lager);
      sensor.className = anmeldung ? "sensor sensor-fehler" : "sensor";
      sensor.dataset.code = anmeldung?.code ?? "";
      sensor.replaceChildren(
        ...[
          symbol("finger", "symbol symbol-finger"),
          el("h2", { class: "titel" }, titel),
          el("p", {}, text),
          rat && el("p", { class: "sensor-rat" }, rat),
        ].filter(Boolean),
      );
    }
    gezeigt = { lager: welches, versuch };
  }
  nachfuehren(zustand);

  return {
    elemente: [
      kopfzeile({ status: zustand.status }),
      el("main", { class: "seite sperre" }, links, sensor),
      el(
        "footer",
        { class: "fuss" },
        knopf("WLAN verbinden", { symbolName: "wlan", onclick: () => gehe("/wlan") }),
        knopf("Herunterfahren", { art: "text", symbolName: "strom", onclick: () => herunterfahrenDialog(zustand.status?.lager) }),
      ),
    ],
    nachfuehren,
  };
}
