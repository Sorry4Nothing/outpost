const stand = document.querySelector("#stand");
const finger = document.querySelector("#finger");

function zeigen(s) {
  const person = s.personen.find((p) => p.id === s.angemeldet)?.name ?? "niemand";
  const text = [
    s.eingeschaltet ? "Eingeschaltet" : "Ausgeschaltet",
    `Netz: ${s.netz}${s.ssid ? ` (${s.ssid})` : ""}`,
    !s.tastatur && "ohne Tastatur",
    `abmelden nach ${s.abmeldenNach} s, schwarz nach ${s.schwarzNach} s`,
    s.lager ? s.lager.name : "kein Lager",
    `angemeldet: ${person}`,
    s.ereignis && `letztes Ereignis: ${s.ereignis.art} (${s.ereignis.nr})`,
    s.finger && "Finger auf dem Sensor",
    s.fehler && "API-Fehler an",
  ]
    .filter(Boolean)
    .join(" · ");
  // Nur bei Änderung, sonst liest der Screenreader jede Sekunde neu vor
  if (stand.textContent !== text) stand.textContent = text;
  module(s.module);
  if (finger.childElementCount) return;
  for (const p of [...s.personen, { id: "unbekannt", name: "Unbekannter Finger" }]) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = p.funktion ? `${p.name} (${p.funktion})` : p.name;
    b.dataset.aktion = JSON.stringify({ art: "finger", person: p.id });
    finger.append(b);
  }
}

// Knöpfe der Module: einmal bauen, danach nur den Stand nachführen
function module(liste) {
  const ort = document.querySelector("#module");
  for (const m of liste) {
    let stand = ort.querySelector(`[data-modul="${m.name}"]`);
    if (!stand) {
      const titel = document.createElement("h2");
      titel.textContent = m.name;
      const reihe = document.createElement("div");
      reihe.className = "reihe";
      for (const knopf of m.knoepfe) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = knopf;
        b.dataset.aktion = JSON.stringify({ art: "modul", modul: m.name, knopf });
        reihe.append(b);
      }
      stand = document.createElement("p");
      stand.dataset.modul = m.name;
      ort.append(titel, reihe, stand);
    }
    if (stand.textContent !== m.stand) stand.textContent = m.stand;
  }
}

const laden = async (body) => {
  const optionen = body && { method: "POST", headers: { "Content-Type": "application/json" }, body };
  zeigen(await (await fetch("/sim/api", optionen)).json());
};

document.addEventListener("click", (e) => {
  const aktion = e.target.closest("[data-aktion]")?.dataset.aktion;
  if (aktion) laden(aktion);
});

laden();
setInterval(laden, 1000);
