// Bildschirme 38 bis 43, 48 und 49: Einstellungen. Die Abschnitte hängen an #/einstellungen/<id>.
import { anfrage } from "../../api.js";
import { blaettern } from "../../blaettern.js";
import { el, symbol } from "../../dom.js";
import { knopf, kopfzeile, uhrzeit, wlanKnopfText } from "../../komponenten.js";
import { darf } from "../../rechte.js";
import { gehe } from "../../router.js";
import { fehltText } from "../../seiten/nicht-angebunden.js";
import { finger } from "./finger.js";
import { system } from "./system.js";
import { laden, reihe } from "./teile.js";
import { abgleichStand, wann, zeitraum } from "./zeiten.js";

const ABSCHNITTE = [
  { id: "netz", titel: "Netz", symbolName: "wlan", bauen: netz },
  { id: "finger", titel: "Fingerabdrücke", symbolName: "personen", recht: "finger.verwalten", bauen: finger },
  { id: "handys", titel: "Verbundene Handys", symbolName: "handy", brauchtLager: true, bauen: handys },
  { id: "lager", titel: "Lager", symbolName: "kalender", brauchtLager: true, bauen: lagerAbschnitt },
  { id: "system", titel: "System", symbolName: "einstellungen", recht: "system.verwalten", bauen: system },
];

function einstellungen(zustand, [gewollt]) {
  const { status, person } = zustand;
  const erlaubt = ABSCHNITTE.filter((a) => !a.recht || darf(person, a.recht));
  // Im Echtbetrieb steht unter «Lager» auch ohne Lager der Knopf zum Holen
  const gesperrt = (a) => a.brauchtLager && !status?.lager && !(a.id === "lager" && status?.offen?.length);
  // Ohne Recht oder ohne Lager gilt der erste Abschnitt; durchsetzen muss es ohnehin der Server
  const hier = erlaubt.find((a) => a.id === gewollt && !gesperrt(a)) ?? erlaubt[0];

  // Beim Erfassen tritt ein zweiter Inhalt an die Stelle der Einstellungen
  let schliessen = null;
  const kopf = kopfzeile({
    variante: "unterseite",
    titel: "Einstellungen",
    status,
    person,
    zurueck: () => (schliessen ? schliessen() : gehe("/")),
  });
  const voll = el("main", { class: "seite einstellungen-erfassen", hidden: true });
  function vollbild(elemente, zu) {
    schliessen = zu ?? null;
    voll.replaceChildren(...(elemente ?? []));
    voll.hidden = !elemente;
    seite.hidden = !!elemente;
    const titel = kopf.querySelector("h1");
    titel.textContent = elemente ? "Fingerabdruck erfassen" : "Einstellungen";
    titel.focus();
  }

  const fehlt = status?.offen?.includes(hier.id);
  const abschnitt = fehlt
    ? { elemente: [el("h2", { class: "titel" }, hier.titel), fehltText(FEHLT[hier.id])] }
    : hier.bauen(zustand, vollbild);
  const seite = el(
    "main",
    { class: "seite einstellungen" },
    el(
      "nav",
      { class: "einstellungen-nav", "aria-label": "Einstellungen" },
      erlaubt.map((a) =>
        el(
          "button",
          {
            type: "button",
            "aria-current": a === hier && "page",
            disabled: gesperrt(a),
            onclick: () => gehe(`/einstellungen/${a.id}`),
          },
          symbol(a.symbolName),
          a.titel,
          gesperrt(a) && el("span", { class: "nur-vorlesen" }, ", ohne geladenes Lager nicht verfügbar"),
        ),
      ),
    ),
    el("div", { class: "einstellungen-inhalt" }, abschnitt.elemente),
  );

  return { elemente: [kopf, seite, voll], nachfuehren: (z) => abschnitt.nachfuehren?.(z) };
}

// Echtbetrieb: Abschnitte, die noch keine echten Daten haben
const FEHLT = {
  handys: "Handys gleichen noch nicht mit dem Koffer ab.",
  system: "Angaben zum System, Neustart und Update sind noch nicht gebaut.",
};

// Bildschirm 38
function netz({ status }) {
  let stand = status?.netz;
  const verbindung = el("span");
  const koffer = el("div");
  const wlanKnopf = knopf("WLAN verbinden", { klein: true, onclick: () => gehe("/wlan") });

  function verbindungZeigen() {
    const jetzt = stand;
    const text = wlanKnopfText(jetzt);
    wlanKnopf.textContent = text ?? "";
    wlanKnopf.hidden = !text;
    verbindung.textContent = {
      kabel: "Internet über Netzwerkkabel",
      wlan: "Internet über WLAN",
      keins: "Kein Internet · weder Kabel noch WLAN",
    }[jetzt] ?? "Kein Internet · weder Kabel noch WLAN";
    if (jetzt !== "wlan") return;
    anfrage("GET", "/api/netz")
      .then((n) => {
        if (stand === "wlan" && n.ssid) verbindung.textContent = `Internet über WLAN «${n.ssid}»`;
      })
      .catch(() => {});
  }
  verbindungZeigen();

  if (status?.offen?.includes("ap")) koffer.append(fehltText("Name und Passwort des Koffer-WLANs stehen noch nicht hier."));
  else laden(koffer, "/api/netz/ap", (ap) =>
    el(
      "div",
      { class: "einstellungen-ap" },
      el(
        "dl",
        {},
        reihe("Name", ap.ssid),
        reihe("Passwort", ap.passwort),
        reihe("Verbunden", ap.geraete === 1 ? "1 Gerät" : `${ap.geraete} Geräte`),
      ),
      el(
        "figure",
        {},
        el("img", { src: ap.qr, alt: `QR-Code zum Verbinden mit dem WLAN «${ap.ssid}»` }),
        el("figcaption", { class: "gedaempft" }, "Scannen zum Verbinden"),
      ),
    ),
  );

  return {
    elemente: [
      el("h2", { class: "titel" }, "Netz"),
      el(
        "section",
        { class: "einstellungen-karte" },
        el("h3", {}, "Internet für den Koffer"),
        el(
          "dl",
          {},
          reihe("Verbindung", verbindung, wlanKnopf),
          reihe("Wofür", "Nur für Lager holen und Lager zurückgeben. Alles andere läuft ohne."),
        ),
      ),
      el("section", { class: "einstellungen-karte" }, el("h3", {}, "WLAN des Koffers für Handys und Laptops"), koffer),
    ],
    nachfuehren({ status: neu }) {
      if (!neu || neu.netz === stand) return;
      stand = neu.netz;
      verbindungZeigen();
    },
  };
}

// Bildschirm 42: nur Anzeige
function handys() {
  const inhalt = el("div");
  laden(inhalt, "/api/handys", ({ handys }) => {
    if (!handys.length) return el("p", {}, "Noch hat kein Handy mit dem Koffer abgeglichen.");
    return el(
      "table",
      { class: "einstellungen-handys" },
      el("thead", {}, el("tr", {}, ["Person", "Letzter Abgleich", "Vor der Rückgabe"].map((t) => el("th", { scope: "col" }, t)))),
      el(
        "tbody",
        {},
        handys.map((h) =>
          el(
            "tr",
            {},
            el("th", { scope: "row" }, el("div", { class: "zeile-titel" }, h.person), el("div", { class: "zeile-text" }, h.system)),
            el("td", { class: "zahl gedaempft" }, wann(h.abgleich)),
            el("td", { class: h.offen ? "einstellungen-offen" : "einstellungen-gut" }, abgleichStand(h)),
          ),
        ),
      ),
    );
  });
  return {
    elemente: [
      el("h2", { class: "titel" }, "Verbundene Handys"),
      el("p", { class: "gedaempft einstellungen-einleitung" }, "Handys, die im Lager mit dem Koffer abgleichen. Nur Anzeige."),
      blaettern(inhalt),
    ],
  };
}

// Bildschirm 43; die Rückgabe selbst gehört zum Modul «rueckgabe»
function lagerAbschnitt({ status, person }) {
  if (status?.offen?.length) return lagerEcht(status, person);
  const inhalt = el("div");
  laden(inhalt, "/api/einstellungen/lager", ({ lager }) => {
    if (!lager) return el("p", {}, "Kein Lager geladen.");
    const geholt = new Date(lager.geholt);
    return el(
      "dl",
      {},
      reihe("Lager", `${lager.name} · ${zeitraum(lager.von, lager.bis)}`),
      reihe(
        "Geholt",
        `${geholt.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit", year: "numeric" })}, ${uhrzeit(geholt)}, von ${lager.geholtVon}`,
      ),
      reihe("Änderungen", `${lager.aenderungen.toLocaleString("de-CH")} seit der Übergabe, noch nicht zurückgegeben`),
      darf(person, "lager.zurueckgeben") &&
        reihe(
          "Zurückgeben",
          "Braucht Internet. Danach löscht der Koffer die Lagerdaten und die KI-Verläufe. Fingerabdrücke bleiben.",
          knopf("Lager zurückgeben", { art: "primaer", klein: true, onclick: () => gehe("/rueckgabe") }),
        ),
    );
  });
  return { elemente: [el("h2", { class: "titel" }, "Lager"), inhalt] };
}

// Echtbetrieb: was wirklich auf dem Koffer ist, und der Ersatz für die Sync-Taste
function lagerEcht({ lager }, person) {
  const holen = () => anfrage("POST", "/api/lager-holen/taste").catch(() => {});
  return {
    elemente: [
      el("h2", { class: "titel" }, "Lager"),
      el(
        "dl",
        {},
        reihe("Lager", lager ? `${lager.name} · Tag ${lager.tag} von ${lager.tage}` : "Kein Lager geladen"),
        darf(person, "entwickler") &&
          reihe(
            lager ? "Wechseln" : "Holen",
            "Ersatz für die Sync-Taste, bis sie eingebaut ist. Du wirst dabei abgemeldet.",
            knopf(lager ? "Lager verwerfen" : "Lager holen", { art: "primaer", klein: true, onclick: holen }),
          ),
        reihe("Zurückgeben", "Noch nicht angebunden: Cevi OS nimmt vom Koffer noch nichts zurück."),
      ),
    ],
  };
}

export default { seiten: { "/einstellungen": einstellungen } };
