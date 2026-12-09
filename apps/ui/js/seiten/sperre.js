// Bildschirme 01 bis 03: Sperrbildschirm, «Nicht erkannt», «Kein Zugang»
import { el, symbol } from "../dom.js";
import { datum, knopf, kopfzeile, uhr, wlanKnopfText } from "../komponenten.js";
import { gehe } from "../router.js";
import { herunterfahrenDialog } from "./herunterfahren.js";

const zeitpunkt = (iso) =>
  new Date(iso).toLocaleString("de-CH", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Texte am Sensor; app.js liest dieselben auch vor
export function sensorTexte(anmeldung, lager, sensor) {
  if (sensor === "liest") return { titel: "Wird gelesen", text: "Finger liegen lassen" };
  if (sensor === "zu_kurz") return { titel: "Zu kurz", text: "Finger nochmals auflegen und liegen lassen." };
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
      [
        `Tag ${lager.tag} von ${lager.tage}`,
        lager.teilnehmende > 0 && `${lager.teilnehmende} Teilnehmende`,
        `zuletzt synchronisiert ${zeitpunkt(lager.synchronisiert)}`,
      ]
        .filter(Boolean)
        .join(" · "),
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
  const fuss = el(
    "footer",
    { class: "fuss" },
    knopf("Herunterfahren", { art: "text", symbolName: "strom", onclick: () => herunterfahrenDialog(zustand.status?.lager) }),
  );
  function wlanZeigen(netz) {
    fuss.querySelector(".sperre-wlan")?.remove();
    const text = wlanKnopfText(netz);
    if (!text) return;
    const k = knopf(text, { symbolName: "wlan", onclick: () => gehe("/wlan") });
    k.classList.add("sperre-wlan");
    fuss.prepend(k);
  }
  let gezeigt = {};

  function nachfuehren({ status, anmeldung }) {
    const lager = status?.lager;
    const welches = JSON.stringify(lager ?? null);
    const versuch = anmeldung?.nr ?? 0;
    const meldet = status?.sensor ?? null;
    if (welches !== gezeigt.lager) {
      links.querySelector(".sperre-lager")?.remove();
      if (lager) links.append(lagerblock(lager));
    }
    if (welches !== gezeigt.lager || versuch !== gezeigt.versuch || meldet !== gezeigt.meldet) {
      const { titel, text, rat } = sensorTexte(anmeldung, lager, meldet);
      const fehler = meldet === "zu_kurz" || (!meldet && anmeldung);
      sensor.className = `sensor${fehler ? " sensor-fehler" : ""}${meldet === "liest" ? " sensor-liest" : ""}`;
      sensor.dataset.code = meldet ?? anmeldung?.code ?? "";
      sensor.replaceChildren(
        ...[
          symbol("finger", "symbol symbol-finger"),
          el("h2", { class: "titel" }, titel),
          el("p", {}, text),
          rat && el("p", { class: "sensor-rat" }, rat),
        ].filter(Boolean),
      );
    }
    const netz = status?.netz ?? "keins";
    if (netz !== gezeigt.netz) wlanZeigen(netz);
    gezeigt = { lager: welches, versuch, meldet, netz };
  }
  nachfuehren(zustand);

  return {
    elemente: [
      kopfzeile({ status: zustand.status }),
      el("main", { class: "seite sperre" }, links, sensor),
      fuss,
    ],
    nachfuehren,
  };
}
