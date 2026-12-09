// Bildschirme 25 bis 27: Medikamente. Abgaben nur mit «gesundheit.lesen» (der Server setzt es durch).
import { anfrage } from "../../api.js";
import { blaettern } from "../../blaettern.js";
import { el, symbol } from "../../dom.js";
import { chip, dialog, hinweisband, knopf, textfeld, uhrzeit, zeile } from "../../komponenten.js";
import { darf } from "../../rechte.js";
import { abschnitt, laden, linkzeile, rahmen, suche, tasten, wann } from "./gemeinsam.js";
import { darstellen, gruppen, ueberblick } from "./medtext.js";

export function medikamente(zustand, [id]) {
  return id ? detail(zustand, id) : uebersicht(zustand);
}

const leer = (text) => el("p", { class: "gedaempft wissen-leer" }, text);

function uebersicht(zustand) {
  const r = rahmen(zustand, { titel: "Medikamente", klasse: "wissen" });
  const zuletzt = el("div");
  const abgaben = el("div");
  const gesundheit = darf(zustand.person, "gesundheit.lesen") && !zustand.status?.offen?.includes("abgaben");
  const ruhe = el(
    "div",
    { class: "wissen-spalten wissen-zwei" },
    abschnitt("Zuletzt nachgeschlagen", zuletzt),
    gesundheit && abschnitt("Abgaben in diesem Lager", el("p", { class: "wissen-unter" }, "nur mit Gesundheitszugriff"), abgaben),
  );
  r.main.append(
    ...suche({
      bereich: "medikamente",
      name: "Name oder Wirkstoff, z. B. Ibuprofen",
      unter: "Rezeptfreie Arzneimittel aus der Swissmedic-Arzneimittelinformation (AIPS) · ersetzt keine ärztliche Beratung",
      status: zustand.status,
      ruhe,
    }).filter(Boolean),
  );

  laden(zuletzt, "/api/wissen/zuletzt", ({ eintraege }) => {
    const liste = eintraege.filter((e) => e.art === "medikamente").slice(0, 5);
    zuletzt.append(
      ...(liste.length
        ? liste.map((e) => linkzeile({ ...e, hinten: el("span", { class: "gedaempft" }, wann(e.zeit)) }))
        : [leer("Noch nichts nachgeschlagen.")]),
    );
  });
  if (gesundheit) {
    laden(abgaben, "/api/wissen/abgaben", ({ abgaben: liste }) =>
      abgaben.append(
        ...(liste.length
          ? liste.map((a) =>
              zeile({
                titel: `${a.name} · ${a.medikamentName}`,
                text: `${a.menge}, ${a.grund} · ${a.von}`,
                hinten: el("span", { class: "zahl gedaempft" }, wann(a.zeit, true)),
              }),
            )
          : [leer("Noch keine Abgaben.")]),
      ),
    );
  }
  return r;
}

// Der Titel bleibt beim ersten Absatz, auch wenn die Seite wechselt
const mitTitel = (titel, text) => {
  const [erste, ...weitere] = darstellen(text);
  return [el("div", { class: "ganz" }, titel, erste), ...weitere];
};

function detail(zustand, id) {
  const r = rahmen(zustand, { titel: "Medikamente", zurueck: "/wissen/medikamente", klasse: "wissen wissen-ganz" });
  const gesundheit = darf(zustand.person, "gesundheit.lesen") && !zustand.status?.offen?.includes("abgaben");

  laden(r.main, `/api/wissen/medikamente/${encodeURIComponent(id)}`, (m) => {
    // Packungsbeilage oder, mit dem Knopf oben, die Fachinformation
    let dokument = m.abschnitte;
    let gewaehlt = "blick";
    let abgaben = [];
    const nav = el("nav", { class: "med-nav", "aria-label": "Abschnitte" });
    const art = el("p", { class: "wissen-ueber med-art" });
    const kopf = el("h3", { class: "med-titel" });
    const text = el("div", { class: "med-text" });
    const textblatt = blaettern(text);

    const auswahl = () => {
      const eintraege = [];
      if (ueberblick(dokument).length) eintraege.push({ id: "blick", label: "Auf einen Blick" });
      eintraege.push(...gruppen(dokument));
      if (gesundheit) eintraege.push({ id: "abgaben", label: "Abgaben", zahl: abgaben.length });
      return eintraege;
    };

    // Titel über dem Blatt (bleibt beim Blättern stehen) und der Inhalt
    function inhaltVon(was, eintraege) {
      if (was === "abgaben") {
        return [
          "Abgaben dieses Medikaments",
          abgaben.length
            ? abgaben.map((a) =>
                zeile({ titel: a.name, text: `${a.menge} · ${a.grund} · ${a.von}`, hinten: el("span", { class: "zahl gedaempft" }, wann(a.zeit, true)) }),
              )
            : [leer("Noch keine Abgaben.")],
        ];
      }
      if (was === "blick") {
        const letzte = abgaben[0];
        return [
          "Auf einen Blick",
          [
            letzte && hinweisband(`Zuletzt abgegeben: ${letzte.name}, ${letzte.menge}, ${wann(letzte.zeit, true)}`),
            ...ueberblick(dokument).flatMap((b) =>
              mitTitel(el("h3", { class: b.warnung ? "med-block wissen-gefahr" : "med-block" }, b.warnung && symbol("warnung"), b.label), b.text),
            ),
          ],
        ];
      }
      const eintrag = eintraege.find((e) => e.id === was);
      const einzeln = eintrag.teile.length === 1;
      return [
        einzeln ? eintrag.teile[0].titel : eintrag.label,
        eintrag.teile.flatMap((t) => (einzeln ? darstellen(t.text) : mitTitel(el("h3", { class: "med-block" }, t.titel), t.text))),
      ];
    }

    function zeigen(anfang = true) {
      const eintraege = auswahl();
      if (!eintraege.some((e) => e.id === gewaehlt)) gewaehlt = eintraege[0].id;
      art.textContent = dokument === m.abschnitte ? "Packungsbeilage" : "Fachinformation";
      const [titel, inhalt] = inhaltVon(gewaehlt, eintraege);
      kopf.textContent = titel;
      text.replaceChildren(...inhalt.filter(Boolean));
      // Lange Abschnitte: Die Zwischenüberschriften stehen unter dem gewählten Punkt und springen auf ihre Seite
      const unter = [...text.querySelectorAll(".med-unter")];
      nav.replaceChildren(
        ...eintraege.flatMap((e) => [
          el(
            "button",
            {
              type: "button",
              class: e.warnung ? "med-abschnitt wissen-gefahr" : "med-abschnitt",
              "aria-current": e.id === gewaehlt && "true",
              onclick: () => {
                gewaehlt = e.id;
                zeigen();
              },
            },
            e.warnung && symbol("warnung"),
            el("span", { class: "med-name" }, e.label),
            e.zahl > 0 && el("span", { class: "zahl gedaempft" }, String(e.zahl)),
          ),
          ...(e.id === gewaehlt && unter.length > 1
            ? unter.map((h) =>
                el(
                  "button",
                  { type: "button", class: "med-abschnitt med-sprung", onclick: () => textblatt.zu(h) },
                  el("span", { class: "med-name" }, h.textContent),
                ),
              )
            : []),
        ]),
      );
      if (anfang) textblatt.zumAnfang();
    }

    // Ohne Fachinformation gibt es nichts umzuschalten
    const fach = chip("Fachinformation", {
      onclick: () => {
        const an = fach.getAttribute("aria-pressed") !== "true";
        fach.setAttribute("aria-pressed", String(an));
        dokument = an ? m.fachtext : m.abschnitte;
        gewaehlt = "blick";
        zeigen();
      },
    });
    fach.hidden = !m.fachtext.length;

    // Eine Abgabe ändert nur die Anzeige, nicht die Stelle im Text
    const stand = async () => {
      try {
        const { abgaben: liste } = await anfrage("GET", "/api/wissen/abgaben");
        abgaben = liste.filter((a) => a.medikament === m.id);
      } catch {
        abgaben = [];
      }
      zeigen(false);
    };
    zeigen();
    if (gesundheit) stand();

    r.main.append(
      el(
        "div",
        { class: "wissen-titelband" },
        el("div", {}, el("h2", { class: "titel" }, m.name), el("p", { class: "gedaempft" }, [m.wirkstoff && `Wirkstoff ${m.wirkstoff}`, m.abgabe].filter(Boolean).join(" · "))),
        el(
          "div",
          { class: "wissen-reihe" },
          fach,
          gesundheit && knopf("Abgabe eintragen", { art: "primaer", symbolName: "plus", onclick: () => abgabe(zustand, m, stand) }),
        ),
      ),
      el(
        "div",
        { class: "med-detail" },
        el(
          "div",
          { class: "med-links" },
          art,
          blaettern(nav),
          el("p", { class: "wissen-fuss" }, `${m.stand} · ersetzt keine ärztliche Beratung`),
        ),
        el("div", { class: "med-lesen" }, kopf, textblatt),
      ),
    );
  });
  return r;
}

// Bildschirm 27. Ändert sich die Person, entfernt app.js den Dialog mit allen Angaben.
function abgabe({ status, person }, medikament, gespeichert) {
  const auswahl = el("select", { id: "wissen-person" }, el("option", { value: "" }, "Person wählen"));
  const menge = textfeld("Menge");
  const zeit = textfeld("Uhrzeit", { wert: uhrzeit(new Date()) });
  const grund = textfeld("Grund");
  const [mengeFeld, zeitFeld, grundFeld] = [menge, zeit, grund].map((f) => f.querySelector("input"));
  mengeFeld.maxLength = 40;
  zeitFeld.maxLength = 5;
  grundFeld.maxLength = 200;

  const meldung = el("div", { role: "status" });
  const auszug = el("div", { class: "wissen-auszug", "aria-live": "polite" }, leer("Wähle zuerst die Person."));
  const tastatur = el("div", { class: "wissen-dialog-tasten" });
  const speichern = knopf("Abgabe speichern", { art: "primaer", symbolName: "haken", type: "submit" });

  const form = el(
    "form",
    {
      novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        const body = {
          teilnehmer: auswahl.value,
          medikament: medikament.id,
          menge: mengeFeld.value.trim(),
          uhrzeit: zeitFeld.value.trim(),
          grund: grundFeld.value.trim(),
        };
        const fehlt = [
          [auswahl, !body.teilnehmer, "Wähle die Person."],
          [mengeFeld, !body.menge, "Trag die Menge ein."],
          [zeitFeld, !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.uhrzeit), "Trag die Uhrzeit so ein: 18:15."],
          [grundFeld, !body.grund, "Trag den Grund ein."],
        ].find(([, falsch]) => falsch);
        if (fehlt) {
          meldung.replaceChildren(hinweisband(fehlt[2], "fehler"));
          return fehlt[0].focus();
        }
        speichern.disabled = true;
        try {
          await anfrage("POST", "/api/wissen/abgaben", body);
          knoten.close();
          gespeichert();
        } catch (f) {
          const text = ["ZUKUNFT", "KEIN_LAGER", "RUECKGABE"].includes(f.code) ? `${f.message}.` : "Speichern hat nicht geklappt.";
          meldung.replaceChildren(hinweisband(text, "fehler"));
          speichern.disabled = false;
        }
      },
    },
    el(
      "div",
      { class: "wissen-felder" },
      el("div", { class: "feld wissen-breit" }, el("label", { class: "feld-name", for: "wissen-person" }, "Person"), auswahl),
      el(
        "div",
        { class: "feld wissen-breit" },
        el("span", { class: "feld-name" }, "Medikament"),
        el("p", { class: "wissen-fest" }, [medikament.name, medikament.wirkstoff].filter(Boolean).join(" · ")),
      ),
      menge,
      zeit,
      el("div", { class: "wissen-breit" }, grund),
      el("div", { class: "wissen-breit" }, meldung),
    ),
    el(
      "div",
      { class: "wissen-blatt" },
      el("h3", { class: "wissen-ueber" }, "Aus dem Gesundheitsblatt"),
      blaettern(auszug),
      el("p", { class: "wissen-fuss" }, `Eingetragen von ${[person.name, person.funktion].join(" · ")}`),
    ),
    el("div", { class: "wissen-breit wissen-aktionen" }, speichern),
    tastatur,
  );

  const knoten = dialog({ titel: "Abgabe eintragen" });
  knoten.classList.add("wissen-abgabe");
  knoten.querySelector("h2").before(el("p", { class: "gedaempft wissen-hinweis" }, "Nur im Lager gespeichert, wird bei der Rückgabe gelöscht"));
  knoten.querySelector(".dialog-knoepfe").replaceWith(form);
  knoten.append(knopf("Abbrechen", { art: "text", klein: true, onclick: () => knoten.close() }));

  // Eine Bildschirmtastatur für das Feld, in dem man gerade ist
  for (const feld of [mengeFeld, zeitFeld, grundFeld]) {
    feld.addEventListener("focus", () => {
      const neu = tasten(feld, status);
      // Der Stand kann sich seit dem Öffnen geändert haben
      neu.hidden = tastatur.firstChild?.hidden ?? neu.hidden;
      tastatur.replaceChildren(neu);
      feld.scrollIntoView({ block: "center" });
    });
  }
  tastatur.append(tasten(mengeFeld, status));

  anfrage("GET", "/api/wissen/teilnehmende").then(
    ({ teilnehmende }) => {
      if (!teilnehmende.length) meldung.replaceChildren(hinweisband("Ohne geladenes Lager gibt es keine Abgaben."));
      auswahl.append(...teilnehmende.map((t) => el("option", { value: t.id }, `${t.name}, ${t.gruppe}`)));
    },
    () => meldung.replaceChildren(hinweisband("Die Teilnehmenden lassen sich nicht laden.", "fehler")),
  );

  auswahl.addEventListener("change", async () => {
    const wer = auswahl.value;
    if (!wer) return auszug.replaceChildren(leer("Wähle zuerst die Person."));
    auszug.replaceChildren(leer("Lädt …"));
    try {
      const [blatt, { abgaben }] = await Promise.all([
        anfrage("GET", `/api/wissen/teilnehmende/${encodeURIComponent(wer)}/gesundheit`),
        anfrage("GET", "/api/wissen/abgaben"),
      ]);
      // Nie die Angaben einer anderen Person zeigen
      if (auswahl.value !== wer) return;
      const letzte = abgaben.filter((a) => a.teilnehmer === wer).slice(0, 3);
      auszug.replaceChildren(
        el(
          "p",
          { class: blatt.rezeptfrei ? "wissen-erlaubt" : "wissen-erlaubt wissen-nicht" },
          symbol(blatt.rezeptfrei ? "haken" : "warnung"),
          blatt.rezeptfrei
            ? "Rezeptfreie Medikamente ohne Rücksprache erlaubt"
            : "Medikamente nur nach Rücksprache mit den Eltern",
        ),
        el("div", { class: "wissen-alarm ganz" }, el("h4", {}, "Allergien"), el("p", {}, blatt.allergien)),
        abschnitt(
          "Letzte Abgaben",
          ...(letzte.length
            ? letzte.map((a) => el("p", {}, `${wann(a.zeit, true)} · ${a.medikamentName}, ${a.menge}`))
            : [leer("Keine.")]),
        ),
      );
    } catch {
      if (auswahl.value === wer) {
        auszug.replaceChildren(hinweisband("Das Gesundheitsblatt lässt sich nicht laden. Frag vor der Abgabe nach.", "fehler"));
      }
    }
  });
  auswahl.focus();
}
