// Bildschirme 44 bis 47. Bestätigen braucht eine Anmeldung; Lauf und Ergebnis bleiben auch ohne sie stehen,
// weil die Sitzung während des Ablaufs oder mit dem Lager endet. Aussehen wie «Lager holen» (gleiche Klassen).
import { anfrage } from "../../api.js";
import { el, symbol } from "../../dom.js";
import { fortschrittsliste, hinweisband, knopf, kopfzeile, zustandsblock } from "../../komponenten.js";
import { darf } from "../../rechte.js";
import { gehe } from "../../router.js";
import { herunterfahrenDialog } from "../../seiten/herunterfahren.js";
import { wlanDazwischen } from "../lager-holen/seite.js";

const WURZEL = "/api/lager/zurueckgeben";
const BLEIBT = ["laeuft", "unterbrochen", "fertig"];
const zahl = (n) => n.toLocaleString("de-CH");

// Handys, deren Änderungen noch nicht auf dem Koffer sind; null, wenn alle abgeglichen haben
export function offeneHandys(handys) {
  const namen = handys.filter((h) => h.offen).map((h) => h.person);
  if (!namen.length) return null;
  const wer = namen.length === 1 ? "1 Handy hat" : `${namen.length} Handys haben`;
  return `${wer} noch nicht abgeglichen: ${namen.join(", ")}`;
}

export function rueckgabe(zustand, teile) {
  if (teile[0] === "wlan") return wlanDazwischen(zustand, "/rueckgabe");

  const wurzel = el("div", { class: "lager-holen rueckgabe" });
  let { status, person } = zustand;
  let ansicht = "";
  let takt;
  let beschaeftigt = false;

  function zeigen(name, ...inhalt) {
    ansicht = name;
    zustand.seiteBleibt = BLEIBT.includes(name);
    // Während übertragen wird, meldet ein Finger niemanden an
    zustand.sensorBelegt = name === "laeuft";
    const fertig = name === "fertig";
    const kopf = kopfzeile({ status, person: fertig ? null : person });
    if (!fertig) {
      kopf.firstChild.append(
        el("span", { class: "lager-holen-trenner", "aria-hidden": "true" }, "/"),
        el("span", { class: "lager-holen-ort" }, "Lager zurückgeben"),
      );
    }
    wurzel.replaceChildren(kopf, ...inhalt);
    wurzel.querySelector("h1")?.focus();
  }

  // Nie zwei Ketten nebeneinander
  function nachher() {
    clearTimeout(takt);
    takt = setTimeout(laden, 1000);
  }

  const titel = (text, klasse = "titel") => el("h1", { class: klasse, tabindex: "-1" }, text);

  async function laden() {
    clearTimeout(takt);
    try {
      const lauf = await anfrage("GET", `${WURZEL}/lauf`);
      if (!wurzel.isConnected) return;
      if (lauf.phase === "laeuft") laeuft(lauf);
      else if (lauf.phase === "unterbrochen") unterbrochen();
      else if (lauf.phase === "fertig") fertig(lauf);
      else if (status?.lager && darf(person, "lager.zurueckgeben")) await bestaetigen();
      else gehe("/");
    } catch {
      if (!wurzel.isConnected) return;
      // Läuft oder wartet die Rückgabe, bleibt der letzte Stand stehen und es wird weiter gefragt
      if (ansicht === "laeuft" || ansicht === "unterbrochen") nachher();
      else stoerung();
    }
  }

  function stoerung() {
    zeigen(
      "stoerung",
      el(
        "main",
        { class: "seite lager-holen-meldung" },
        titel("Lager zurückgeben", "nur-vorlesen"),
        zustandsblock({
          titel: "Die Rückgabe lässt sich gerade nicht laden",
          fehler: true,
          aktion: el(
            "div",
            { class: "lager-holen-knoepfe" },
            knopf("Nochmals versuchen", { onclick: laden }),
            knopf("Abbrechen", { onclick: () => gehe("/") }),
          ),
        }),
      ),
    );
  }

  // Bildschirm 44
  async function bestaetigen() {
    const [{ lager }, { handys }] = await Promise.all([
      anfrage("GET", "/api/einstellungen/lager"),
      anfrage("GET", "/api/handys"),
    ]);
    if (!wurzel.isConnected) return;
    const netz = status?.netz !== "keins";
    const warnung = offeneHandys(handys);
    const punkt = (gut, text, mehr) =>
      el(
        "li",
        { class: gut ? undefined : "rueckgabe-offen" },
        symbol(gut ? "haken" : "warnung"),
        el("span", {}, el("span", {}, text), mehr && el("span", { class: "gedaempft" }, mehr)),
      );
    const los = netz
      ? knopf("Lager zurückgeben", { art: "primaer", onclick: beginnen })
      : knopf("WLAN verbinden", { art: "primaer", symbolName: "wlan", onclick: () => gehe("/rueckgabe/wlan") });
    zeigen(
      "bestaetigen",
      el(
        "main",
        { class: "seite rueckgabe-fragen" },
        el(
          "section",
          {},
          el("p", { class: "gedaempft" }, lager.name),
          titel("Lager abschliessen und an Cevi OS zurückgeben"),
          el(
            "p",
            { class: "gedaempft" },
            "Der Koffer überträgt alle Änderungen seit der Übergabe. Erst wenn die Cloud bestätigt, löscht er die Lagerdaten und die KI-Verläufe. Die Fingerabdrücke bleiben. Danach kann er ein neues Lager holen.",
          ),
        ),
        el(
          "ul",
          {},
          punkt(netz, netz ? "Mit dem Internet verbunden" : "Kein Internet: Kabel einstecken oder WLAN verbinden"),
          punkt(true, `${zahl(lager.aenderungen)} Änderungen bereit`),
          warnung && punkt(false, warnung, "Lass sie zuerst abgleichen, sonst fehlen ihre Änderungen in Cevi OS."),
          punkt(true, "Lager ist danach in der Cloud wieder bearbeitbar"),
        ),
      ),
      el("footer", { class: "lager-holen-fuss" }, los, knopf("Abbrechen", { onclick: () => gehe("/einstellungen/lager") })),
    );
  }

  async function beginnen() {
    if (beschaeftigt) return;
    beschaeftigt = true;
    try {
      await anfrage("POST", WURZEL);
      await laden();
    } catch (f) {
      if (f.status === 409) await laden();
      else {
        wurzel.querySelector(".band")?.remove();
        wurzel.querySelector("main").append(hinweisband("Das hat nicht geklappt. Versuche es nochmals.", "fehler"));
      }
    }
    beschaeftigt = false;
  }

  // Bildschirm 45: einmal bauen, danach nur die Zahlen und die Liste nachführen
  function laeuft(lauf) {
    if (ansicht !== "laeuft") {
      zeigen(
        "laeuft",
        el(
          "main",
          { class: "seite lager-holen-lauf" },
          el(
            "section",
            {},
            titel(`${lauf.lager} wird zurückgegeben`, "gedaempft"),
            el("div", { class: "titel zahl lager-holen-prozent" }),
            el(
              "p",
              { class: "gedaempft lager-holen-rest" },
              "Den Koffer eingeschaltet und verbunden lassen. Bricht die Verbindung ab, geht nichts verloren.",
            ),
            // Vorgelesen wird nur der Wechsel des Schritts, nicht jede Zahl
            el("p", { class: "nur-vorlesen", role: "status" }),
          ),
          el("section", { class: "rueckgabe-schritte" }),
        ),
      );
    }
    wurzel.querySelector(".lager-holen-prozent").textContent = `${lauf.prozent} %`;
    wurzel.querySelector(".rueckgabe-schritte").replaceChildren(fortschrittsliste(lauf.schritte));
    const jetzt = lauf.schritte.find((s) => s.zustand === "laeuft");
    const ansage = wurzel.querySelector("[role=status]");
    const text = jetzt ? `Läuft: ${jetzt.titel}` : "";
    if (ansage.textContent !== text) ansage.textContent = text;
    nachher();
  }

  function meldung(name, { zeichen, ton, ueberschrift, text, knoepfe }) {
    zeigen(
      name,
      el(
        "main",
        { class: "seite lager-holen-meldung" },
        el("span", { class: `lager-holen-zeichen lager-holen-${ton}` }, symbol(zeichen)),
        titel(ueberschrift),
        el("p", { class: "gedaempft" }, text),
        el("div", { class: "lager-holen-knoepfe" }, knoepfe),
      ),
    );
  }

  async function verlassen() {
    await anfrage("POST", `${WURZEL}/abbrechen`).catch(() => {});
    gehe("/");
  }

  // Bildschirm 47: Weiter gefragt wird, weil der Koffer mit Netz selbst neu beginnt
  function unterbrochen() {
    nachher();
    if (ansicht === "unterbrochen") return;
    meldung("unterbrochen", {
      zeichen: "schliessen",
      ton: "gefahr",
      ueberschrift: "Rückgabe unterbrochen",
      text: "Die Verbindung zum Internet ist abgebrochen. Es ist nichts verloren: Das Lager bleibt vollständig auf dem Koffer, die Cloud hat noch nichts übernommen. Sobald wieder Internet da ist, versucht es der Koffer selbst noch einmal. Meldet sich vorher jemand an, drückt jemand die Sync-Taste oder wählst du «Später», tut er das nicht mehr: Dann startest du die Rückgabe neu in den Einstellungen.",
      knoepfe: [
        knopf("WLAN verbinden", { art: "primaer", symbolName: "wlan", onclick: () => gehe("/rueckgabe/wlan") }),
        knopf("Später", { art: "text", onclick: verlassen }),
      ],
    });
  }

  // Bildschirm 46
  function fertig(lauf) {
    if (ansicht === "fertig") return;
    meldung("fertig", {
      zeichen: "haken",
      ton: "ok",
      ueberschrift: `${lauf.lager} ist zurückgegeben`,
      text: `Cevi OS hat alle ${zahl(lauf.aenderungen)} Änderungen übernommen, das Lager ist in der Cloud wieder bearbeitbar. Lagerdaten und KI-Verläufe sind vom Koffer gelöscht, die Fingerabdrücke bleiben. Der Koffer kann ein neues Lager holen.`,
      knoepfe: [
        knopf("Herunterfahren", { art: "primaer", symbolName: "strom", onclick: () => herunterfahrenDialog(null) }),
        knopf("Zum Sperrbildschirm", { onclick: verlassen }),
      ],
    });
  }

  laden();

  return {
    elemente: [wurzel],
    nachfuehren(neu) {
      if (!neu.status) return;
      const alt = status;
      status = neu.status;
      person = neu.person;
      // Sitzung zu Ende, während die Seite bleibt: Name und «Abmelden» verschwinden, der Stand bleibt stehen
      const name = !person && wurzel.querySelector(".kopf-person");
      if (name) {
        name.nextElementSibling.remove();
        name.remove();
        wurzel.querySelector("h1")?.focus();
      }
      if (ansicht === "bestaetigen" && status.netz !== alt?.netz) laden();
    },
  };
}
