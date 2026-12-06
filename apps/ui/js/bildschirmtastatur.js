// Bildschirmtastatur mit Schweizer Belegung (Deutsch). Nur zeigen, wenn status.tastatur false ist.
import { el } from "./dom.js";
import { knopf } from "./komponenten.js";

// Tottasten (^ ¨ ´ ~ `) schreiben hier das Zeichen selbst
export const EBENEN = {
  klein: ["1234567890'^", "qwertzuiopü¨", "asdfghjklöä$", "<yxcvbnm,.-"],
  gross: ['+"*ç%&/()=?`', "QWERTZUIOPè!", "ASDFGHJKLéà£", ">YXCVBNM;:_"],
  altgr: ["¦@#°§¬|¢´~", "[]{}\\"],
};

// Schreibt an der Schreibmarke ins Feld und löst «input» aus wie eine echte Tastatur
export function bildschirmtastatur(feld) {
  let ebene = "klein";
  const zeichen = el("div", { class: "tasten" });
  const schreiben = (text, von = feld.selectionStart, bis = feld.selectionEnd) => {
    if (feld.maxLength >= 0 && feld.value.length - (bis - von) + text.length > feld.maxLength) return;
    feld.setRangeText(text, von, bis, "end");
    feld.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const loeschen = () => {
    const { selectionStart: von, selectionEnd: bis } = feld;
    schreiben("", von === bis ? Math.max(0, von - 1) : von, bis);
  };
  const taste = (text, beiKlick, rest) => knopf(text, { klein: true, onclick: beiKlick, ...rest });

  const umschalter = [
    ["gross", "Gross"],
    ["altgr", "AltGr"],
  ].map(([name, text]) => taste(text, () => waehlen(ebene === name ? "klein" : name), { "data-ebene": name }));

  function waehlen(name) {
    ebene = name;
    for (const u of umschalter) u.setAttribute("aria-pressed", String(u.dataset.ebene === name));
    zeichen.replaceChildren(
      ...EBENEN[name].map((reihe) =>
        el(
          "div",
          { class: "tasten-reihe" },
          [...reihe].map((z) =>
            taste(z, () => {
              schreiben(z);
              // Wie am Handy: Nach einem Zeichen wieder zurück
              if (ebene !== "klein") waehlen("klein");
            }),
          ),
        ),
      ),
    );
  }
  waehlen("klein");

  return el(
    "div",
    {
      class: "tastatur",
      role: "group",
      "aria-label": "Bildschirmtastatur",
      // Der Fokus und damit die Schreibmarke bleiben im Feld
      onpointerdown: (e) => e.preventDefault(),
    },
    zeichen,
    el(
      "div",
      { class: "tasten-reihe" },
      umschalter,
      taste("Leerzeichen", () => schreiben(" "), { "data-breit": true }),
      taste("Löschen", loeschen),
    ),
  );
}
