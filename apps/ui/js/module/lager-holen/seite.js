// Eine bleibende Seite: Sie fragt den Stand beim Server ab und zeigt die passende Ansicht.
import { anfrage } from "../../api.js";
import { blaettern } from "../../blaettern.js";
import { el, symbol } from "../../dom.js";
import { ECAMP_HINWEIS, ecampRahmen } from "../../ecamp.js";
import { fortschrittsliste, hinweisband, knopf, kopfzeile, zustandsblock } from "../../komponenten.js";
import { gehe } from "../../router.js";
import { herunterfahrenDialog } from "../../seiten/herunterfahren.js";
import { wlan } from "../../seiten/wlan.js";

const WURZEL = "/api/lager-holen";
// Beim Wecken aus dem schwarzen Bildschirm steht hier noch dieselbe Ansicht
const BLEIBT = ["laeuft", "abgebrochen", "fertig"];

// «2027-07-03» und «2027-07-12» werden «03.–12.07.2027»
export function zeitraum(von, bis) {
  const [vj, vm, vt] = von.split("-");
  const [bj, bm, bt] = bis.split("-");
  const monat = vm === bm && vj === bj ? "" : `${vm}.`;
  return `${vt}.${monat}–${bt}.${bm}.${bj}`;
}

export const rest = (sekunden) =>
  sekunden < 60 ? "Noch weniger als eine Minute." : `Noch etwa ${Math.round(sekunden / 60)} Minuten.`;

// Ist das Lager übergeben und das Holen zu Ende, darf sich wieder jemand mit dem Finger anmelden
export const sensorFrei = (ansicht, geladen) => geladen && ["abgebrochen", "fertig", "kein-netz"].includes(ansicht);

export function lagerHolen(zustand, teile) {
  // Während des ganzen Ablaufs meldet ein Finger niemanden an
  zustand.sensorBelegt = true;
  if (teile[0] === "wlan") return wlanDazwischen(zustand, "/lager-holen");

  const wurzel = el("div", { class: "lager-holen" });
  let status = zustand.status;
  let ansicht = "";
  let geladen = false;
  let takt;
  let beschaeftigt = false;

  // Kopfzeile nach Entwurf: «zurueck» (06, 08), «ort» (05, 07, 09 bis 11) oder nur die Marke
  function zeigen(name, art, ...inhalt) {
    ansicht = name;
    zustand.seiteBleibt = BLEIBT.includes(name);
    zustand.sensorBelegt = !sensorFrei(name, geladen);
    const kopf = kopfzeile(art === "zurueck" ? { variante: "unterseite", titel: "Lager holen", status, zurueck: abbrechen } : { status });
    // Die Überschrift der Seite steht im Inhalt, nicht in der Kopfzeile
    kopf.querySelector("h1")?.replaceWith(el("span", { class: "kopf-titel" }, "Lager holen"));
    if (art === "ort") {
      kopf.firstChild.append(
        el("span", { class: "lager-holen-trenner", "aria-hidden": "true" }, "/"),
        el("span", { class: "lager-holen-ort" }, "Lager holen"),
      );
    }
    wurzel.replaceChildren(kopf, ...inhalt);
    wurzel.querySelector("h1")?.focus();
  }

  const titel = (text, klasse) => el("h1", { class: klasse ? `titel ${klasse}` : "titel", tabindex: "-1" }, text);

  // Grosse Meldung mit Zeichen, Titel, Text und Knöpfen (05, 07, 09, 11 bis 13)
  function meldung(name, art, { zeichen, ton, ueberschrift, text, mehr, knoepfe }) {
    zeigen(
      name,
      art,
      el(
        "main",
        { class: "seite lager-holen-meldung" },
        el("span", { class: ton ? `lager-holen-zeichen lager-holen-${ton}` : "lager-holen-zeichen" }, symbol(zeichen)),
        titel(ueberschrift),
        el("p", { class: "gedaempft" }, text),
        mehr,
        el("div", { class: "lager-holen-knoepfe" }, knoepfe),
      ),
    );
  }

  const abbrechenKnopf = (art) => knopf("Abbrechen", { art, onclick: abbrechen });

  async function abbrechen() {
    await anfrage("POST", `${WURZEL}/abbrechen`).catch(() => {});
    gehe("/");
  }

  // Aufruf, der den Ablauf weiterbringt; danach zeigt laden() den neuen Stand
  async function tun(pfad, body, beiFehler) {
    if (beschaeftigt) return;
    beschaeftigt = true;
    clearTimeout(takt);
    try {
      await anfrage("POST", `${WURZEL}/${pfad}`, body);
      await laden();
    } catch (f) {
      if (f.code === "KEIN_NETZ") keinNetz();
      else if (f.code === "ECAMP_FEHLGESCHLAGEN") beiFehler();
      else if (f.status === 404 || f.status === 409) await laden();
      else {
        wurzel.querySelector(".band")?.remove();
        wurzel.querySelector("main").append(hinweisband("Das hat nicht geklappt. Versuche es nochmals.", "fehler"));
      }
    } finally {
      beschaeftigt = false;
    }
  }

  async function laden() {
    clearTimeout(takt);
    try {
      const lauf = await anfrage("GET", `${WURZEL}/lauf`);
      if (!wurzel.isConnected) return;
      if (!lauf.taste) return gehe("/");
      geladen = lauf.geladen;
      if (lauf.phase === "keine") {
        // Frisch gefragt: Der Stand der Seite hinkt nach dem Verwerfen bis zu einer Sekunde nach
        const { lager } = await anfrage("GET", "/api/koffer/status");
        return lager ? gesperrt(lager) : await auswahl();
      }
      ({ ecamp, laeuft, abgebrochen, fertig })[lauf.phase](lauf);
    } catch (f) {
      if (!wurzel.isConnected) return;
      if (f.code === "KEIN_NETZ") return keinNetz();
      // Läuft das Holen, bleibt der letzte Stand stehen und es wird weiter gefragt
      if (ansicht === "laeuft") takt = setTimeout(laden, 1000);
      else {
        zeigen(
          "stoerung",
          "ort",
          el(
            "main",
            { class: "seite lager-holen-meldung" },
            el("h1", { class: "nur-vorlesen", tabindex: "-1" }, "Lager holen"),
            zustandsblock({
              titel: "Lager holen lässt sich gerade nicht laden",
              fehler: true,
              aktion: el("div", { class: "lager-holen-knoepfe" }, knopf("Nochmals versuchen", { onclick: laden }), abbrechenKnopf()),
            }),
          ),
        );
      }
    }
  }

  // Bildschirm 05
  function keinNetz() {
    meldung("kein-netz", "ort", {
      zeichen: "wlan-aus",
      ueberschrift: "Für Lager holen braucht der Koffer Internet",
      text: "Netzwerkkabel in den Router stecken oder ein WLAN verbinden. Danach geht es automatisch weiter.",
      mehr: el("p", { class: "gedaempft lager-holen-kabel" }, symbol("kabel"), "Netzwerkkabel am Router: kein Internet"),
      knoepfe: [
        knopf("WLAN verbinden", { art: "primaer", symbolName: "wlan", onclick: () => gehe("/lager-holen/wlan") }),
        abbrechenKnopf(),
      ],
    });
  }

  // Bildschirme 06 und 07
  async function auswahl() {
    const [{ lager }, netz] = await Promise.all([anfrage("GET", `${WURZEL}/auswahl`), anfrage("GET", "/api/netz")]);
    if (!wurzel.isConnected) return;
    if (!lager.length) {
      return meldung("kein-lager", "ort", {
        zeichen: "kalender",
        ueberschrift: "Kein Lager zum Holen",
        // Echtes Cevi OS kennt keine Freigabe: Es liefert alle Lager der Abteilung im Entwurf oder aktiv
        text: status?.offen?.length
          ? "In Cevi OS gibt es für deine Abteilung kein Lager. Lege dort in der Web-Verwaltung unter «Lager» eines an."
          : "In Cevi OS ist kein Lager für den Koffer freigegeben. Die Lagerleitung gibt das Lager in der Web-Verwaltung unter «Lager» für den Koffer frei.",
        knoepfe: [knopf("Nochmals prüfen", { art: "primaer", symbolName: "aktualisieren", onclick: laden }), abbrechenKnopf()],
      });
    }
    let gewaehlt = lager[0];
    const echt = Boolean(status?.offen?.length);
    const beschriftung = el("span", {}, `${gewaehlt.name} holen`);
    const los = knopf(null, { art: "primaer", symbolName: "aktualisieren", onclick: () => tun("start", { lager: gewaehlt.id }) });
    los.classList.remove("knopf-symbol");
    los.append(beschriftung);
    const eintraege = lager.map((l) =>
      el(
        "label",
        { class: "lager-holen-wahl" },
        el("input", {
          type: "radio",
          name: "lager",
          value: l.id,
          checked: l === gewaehlt,
          onchange: () => {
            gewaehlt = l;
            beschriftung.textContent = `${l.name} holen`;
          },
        }),
        el(
          "span",
          { class: "lager-holen-angaben" },
          el("span", { class: "titel" }, l.name),
          // Cevi OS liefert im Echtbetrieb keine Zahlen
          l.leitende !== null &&
            el("span", { class: "gedaempft" }, `${l.teilnehmende === null ? "in Planung" : `${l.teilnehmende} Teilnehmende`} · ${l.leitende} Leitende`),
        ),
        el("span", { class: "zahl gedaempft" }, zeitraum(l.von, l.bis)),
      ),
    );
    const verbunden = netz.netz === "kabel" ? "Kabel" : `WLAN «${netz.ssid}»`;
    zeigen(
      "auswahl",
      "zurueck",
      el(
        "main",
        { class: "seite lager-holen-auswahl" },
        titel("Welches Lager soll auf den Koffer?"),
        el(
          "p",
          { class: "gedaempft" },
          `Verbunden über ${verbunden}.${echt ? "" : " Während das Lager im Koffer ist, kann man es in der Cloud nur lesen."}`,
        ),
        blaettern(el("fieldset", {}, el("legend", { class: "nur-vorlesen" }, "Lager"), eintraege)),
      ),
      el(
        "footer",
        { class: "lager-holen-fuss" },
        los,
        el(
          "span",
          { class: "gedaempft" },
          echt
            ? "Geholt werden die Mitglieder und ihre Rollen. Danach erneuert der Koffer Karte und Medikamente, soweit nötig, und prüft den Stand von Wikipedia."
            :"Danach kurz bei eCamp anmelden. Wikipedia und Karten werden mit aktualisiert.",
        ),
      ),
    );
  }

  // Bildschirm 08
  function ecamp(lauf) {
    if (ansicht === "ecamp") return;
    zeigen(
      "ecamp",
      "zurueck",
      el(
        "main",
        { class: "seite lager-holen-ecamp" },
        el(
          "section",
          {},
          el("p", { class: "gedaempft" }, `${lauf.lager.name} · Schritt 2 von 3`),
          titel("Programm aus eCamp holen"),
          el("p", { class: "gedaempft" }, "Melde dich kurz bei eCamp an. Der Koffer liest nur das Programm dieses Lagers und meldet dich danach sofort wieder ab."),
          el("p", { class: "gedaempft" }, ECAMP_HINWEIS),
          abbrechenKnopf(),
        ),
        ecampRahmen(() => tun("ecamp-anmeldung", { programm: true }, () => ecampFehler(lauf))),
      ),
    );
  }

  // Bildschirm 09
  function ecampFehler(lauf) {
    meldung("ecamp-fehler", "ort", {
      zeichen: "warnung",
      ton: "akzent",
      ueberschrift: "Programm aus eCamp nicht geholt",
      text: `Die Anmeldung bei eCamp hat nicht geklappt, oder dein Konto ist im eCamp-Lager «${lauf.lager.name}» nicht eingetragen. Ohne Programm fehlt am Koffer die Kachel «Lager heute».`,
      knoepfe: [
        knopf("Erneut anmelden", { art: "primaer", onclick: () => ecamp(lauf) }),
        knopf("Ohne Programm weiter", { onclick: () => tun("ecamp-anmeldung", { programm: false }) }),
        abbrechenKnopf("text"),
      ],
    });
  }

  // Bildschirm 10: einmal bauen, danach nur die Zahlen und die Liste nachführen
  function laeuft(lauf) {
    if (ansicht !== "laeuft") {
      zeigen(
        "laeuft",
        "ort",
        el(
          "main",
          { class: "seite lager-holen-lauf" },
          el(
            "section",
            {},
            el("h1", { class: "gedaempft", tabindex: "-1" }, `${lauf.lager.name} wird geholt`),
            el("div", { class: "titel zahl lager-holen-prozent" }),
            el("p", { class: "gedaempft lager-holen-rest" }),
            // Vorgelesen wird nur der Wechsel des Schritts, nicht jede Zahl
            el("p", { class: "nur-vorlesen", role: "status" }),
          ),
          el("section", { class: "lager-holen-schritte" }, el("ol")),
        ),
        el(
          "footer",
          { class: "lager-holen-fuss" },
          abbrechenKnopf(),
          el(
            "span",
            { class: "gedaempft" },
            lauf.geladen
              ? "Das Lager ist geladen. Abbrechen lässt die übrigen Inhalte auf dem alten Stand."
              : "Abbrechen lässt das Lager in der Cloud offen. Bereits geladene Inhalte bleiben.",
          ),
        ),
      );
    }
    wurzel.querySelector(".lager-holen-prozent").textContent = `${lauf.prozent} %`;
    wurzel.querySelector(".lager-holen-rest").textContent = `${rest(lauf.restSekunden)} Den Koffer eingeschaltet und verbunden lassen.`;
    fortschrittsliste(lauf.schritte, wurzel.querySelector(".lager-holen-schritte ol"));
    const jetzt = lauf.schritte.find((s) => s.zustand === "laeuft");
    const ansage = wurzel.querySelector("[role=status]");
    const text = jetzt ? `Läuft: ${jetzt.titel}` : "";
    if (ansage.textContent !== text) ansage.textContent = text;
    clearTimeout(takt);
    takt = setTimeout(laden, 1000);
  }

  // Bildschirm 11
  function abgebrochen(lauf) {
    const { titel: bei, kurz } = lauf.schritte.find((s) => s.zustand === "fehler");
    const nochmals = (weglassen) => tun("start", { lager: lauf.lager.id, weglassen });
    meldung("abgebrochen", "ort", {
      zeichen: "schliessen",
      ton: "gefahr",
      ueberschrift: "Lager holen abgebrochen",
      text: `Die Verbindung ist bei «${bei}» abgebrochen. ${
        lauf.geladen
          ? `Das Lager selbst ist vollständig geladen. ${kurz} bleibt auf dem alten Stand, bis es beim nächsten Versuch klappt.`
          : "Das Lager ist noch nicht auf dem Koffer und bleibt in der Cloud offen."
      }`,
      knoepfe: [
        knopf("Erneut versuchen", { art: "primaer", symbolName: "aktualisieren", onclick: () => nochmals() }),
        lauf.geladen ? knopf(`Ohne neue ${kurz} weiter`, { onclick: () => nochmals(true) }) : abbrechenKnopf(),
      ],
    });
  }

  // Bildschirme 12 und 13
  function fertig({ lager, hinweise, schritte }) {
    const n = hinweise.length;
    const ganz = schritte.some((s) => s.kurz === "Programm") ? "vollständig " : "";
    const schliessen = () => anfrage("POST", `${WURZEL}/abbrechen`).catch(() => {});
    meldung("fertig", "marke", {
      zeichen: n ? "warnung" : "haken",
      ton: n ? "akzent" : "ok",
      ueberschrift: `${lager.name} ist auf dem Koffer${n ? `, mit ${n} ${n === 1 ? "Hinweis" : "Hinweisen"}` : ""}`,
      text: n
        ? `Das Lager ist ${ganz}geladen. ${n === 1 ? "Ein Punkt ist" : `${n} Punkte sind`} nicht auf dem neuesten Stand:`
        : "Die Cloud zeigt das Lager ab jetzt nur noch zum Lesen. Wikipedia und Karten sind aktuell. Du kannst den Koffer herunterfahren und einpacken.",
      mehr:
        n > 0 &&
        blaettern(el(
          "ul",
          { class: "lager-holen-hinweise" },
          hinweise.map((h) => el("li", {}, el("strong", {}, h.titel), el("span", { class: "gedaempft" }, h.text))),
        )),
      knoepfe: [
        knopf("Herunterfahren", {
          art: "primaer",
          symbolName: "strom",
          onclick: async () => {
            await schliessen();
            herunterfahrenDialog(status?.lager);
          },
        }),
        knopf("Zum Sperrbildschirm", { onclick: abbrechen }),
      ],
    });
  }

  // Bildschirm 14
  function gesperrt(lager) {
    if (ansicht === "gesperrt") return;
    zeigen(
      "gesperrt",
      "marke",
      el(
        "main",
        { class: "seite sperre" },
        el(
          "section",
          { class: "sperre-links lager-holen-gesperrt" },
          symbol("schloss", "symbol symbol-gross gedaempft"),
          titel(`${lager.name} ist noch nicht zurückgegeben`),
          el("p", { class: "gedaempft" }, "Die Sync-Taste ist gesperrt, bis die Lagerleitung das Lager zurückgegeben hat. Sonst würde ein anderes Lager die Daten dieses Lagers ersetzen."),
          el("p", { class: "gedaempft" }, "Bei Problemen beim Entwickler melden. Hebt ein Entwickler die Sperre auf, gehen alle Änderungen seit der Übergabe verloren."),
        ),
        el(
          "section",
          { class: "sensor", role: "status" },
          symbol("finger", "symbol symbol-finger"),
          el("h2", { class: "titel" }, "Entwickler: Finger auflegen"),
          el("p", {}, "Nur Fingerabdrücke mit Entwickler-Recht werden angenommen."),
        ),
      ),
      el("footer", { class: "lager-holen-fuss" }, abbrechenKnopf()),
    );
  }

  async function verwerfen(name) {
    if (beschaeftigt) return;
    beschaeftigt = true;
    try {
      await anfrage("DELETE", "/api/lager");
      meldung("verworfen", "marke", {
        zeichen: "haken",
        ton: "ok",
        ueberschrift: `${name} ist verworfen`,
        text: "Die Änderungen seit der Übergabe sind gelöscht. Die Sync-Taste ist wieder frei.",
        knoepfe: [
          knopf("Neues Lager holen", { art: "primaer", symbolName: "aktualisieren", onclick: laden }),
          knopf("Zum Sperrbildschirm", { onclick: abbrechen }),
        ],
      });
    } catch (f) {
      // KEIN_FINGER: schon wieder weg, nichts zu melden
      if (f.code === "KEINE_TASTE" || f.code === "KEIN_LAGER") await laden();
      else if (f.code !== "KEIN_FINGER") {
        const [titelText, text] =
          f.code === "KEIN_RECHT"
            ? ["Nicht angenommen", "Dieser Finger hat kein Entwickler-Recht. Das Lager bleibt geladen."]
            : f.code === "NICHT_ERKANNT"
              ? ["Nicht erkannt", "Finger nochmals flach auflegen. Das Lager bleibt geladen."]
              : ["Verwerfen hat nicht geklappt", "Finger nochmals auflegen."];
        const sensor = wurzel.querySelector(".sensor");
        sensor?.classList.add("sensor-fehler");
        sensor?.querySelector("h2").replaceChildren(titelText);
        sensor?.querySelector("p").replaceChildren(text);
      }
    } finally {
      beschaeftigt = false;
    }
  }

  laden();

  return {
    elemente: [wurzel],
    nachfuehren(neu) {
      if (!neu.status) return;
      const alt = status;
      status = neu.status;
      if (status.ereignis?.nr !== alt?.ereignis?.nr) {
        ansicht = "";
        zustand.sensorBelegt = true;
        laden();
      } else if (status.netz !== alt?.netz && (ansicht === "kein-netz" || ansicht === "auswahl")) laden();
      // Nur ein neu aufgelegter Finger zählt, nachdem die Warnung zu sehen ist
      else if (ansicht === "gesperrt" && status.finger && !alt?.finger) verwerfen(status.lager?.name);
    },
  };
}

// «WLAN verbinden» innerhalb eines Ablaufs (auch Rückgabe): Zurück und eine Verbindung führen wieder dorthin
export function wlanDazwischen(zustand, ablauf) {
  const zurueck = () => gehe(ablauf);
  const seite = wlan(zustand, [], zurueck);
  return {
    elemente: seite.elemente,
    nachfuehren(neu) {
      seite.nachfuehren(neu);
      if (neu.status && neu.status.netz !== "keins") zurueck();
    },
  };
}
