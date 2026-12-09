// Bildschirme 35 und 36: Karte mit Touren und Orten, daneben das Tour-Detail («#/karten/<id>»)
import { anfrage } from "../../api.js";
import { blaettern } from "../../blaettern.js";
import { el, symbol } from "../../dom.js";
import { chip, knopf, kopfzeile, zeile, zustandsblock } from "../../komponenten.js";
import { gehe } from "../../router.js";
import { koordinaten } from "./lv95.js";

const SCHWEIZ = [[5.9, 45.8], [10.5, 47.85]];
// Darunter gilt die Ansicht als Übersicht
const UEBERSICHT_UNTER = 11;

const km = (meter) =>
  `${(meter / 1000).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
const dauer = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);
const meter = (wert) => `${Math.round(wert)} m`;

// Bleibende Seite: Karte und Daten werden einmal geladen
function karten({ status, person }, [id]) {
  const flaeche = el("section", { class: "karten-flaeche", "aria-label": "Karte" });
  const seite = el("aside", { class: "karten-seite" }, el("p", { class: "gedaempft laedt" }, "Lädt …"));
  // Setzt die Karte, sobald sie steht
  const ansicht = { zeige() {} };

  // Echtbetrieb: Orte und Touren sind noch nicht angebunden, die Karte selbst kommt aus der Kartendatei
  const ohneOrte = !!status?.offen?.includes("kartenorte");
  const daten = ohneOrte
    ? anfrage("GET", "/api/karten/gebiet").then((gebiet) => [{ ...gebiet, orte: [], touren: [] }, null])
    : Promise.all([
        anfrage("GET", "/api/karten/orte"),
        id ? anfrage("GET", `/api/karten/touren/${encodeURIComponent(id)}`) : null,
      ]);
  daten.then(
    ([{ orte, touren }, tour]) =>
      seite.replaceChildren(...(ohneOrte ? [ohneOrteHinweis()] : tour ? detail(tour) : uebersicht(touren, orte, ansicht))),
    (fehler) =>
      seite.replaceChildren(
        zustandsblock({
          fehler: true,
          titel: fehler.status === 404 ? "Diese Tour gibt es nicht" : "Die Touren lassen sich nicht laden",
          aktion: fehler.status === 404 && knopf("Zur Übersicht", { onclick: () => gehe("/karten") }),
        }),
      ),
  );

  // Auch ohne Touren (Fehler) bleibt die Karte benutzbar
  daten
    .catch(() => [{ orte: [], touren: [] }, null])
    .then(([uebersichtsdaten, tour]) => zeichnen(flaeche, ansicht, uebersichtsdaten, tour))
    .catch((fehler) => {
      console.error(fehler);
      flaeche.replaceChildren(
        el("div", { class: "karten-ausfall" }, zustandsblock({ fehler: true, titel: "Die Karte lässt sich nicht anzeigen" })),
      );
    });

  return {
    elemente: [
      kopfzeile({ variante: "unterseite", titel: "Karten", zurueck: () => gehe(id ? "/karten" : "/"), status, person }),
      el("main", { class: id ? "karten karten-detail" : "karten" }, flaeche, blaettern(seite)),
    ],
    nachfuehren() {},
  };
}

const ohneOrteHinweis = () =>
  zustandsblock({
    titel: "Orte und Touren noch nicht angebunden",
    text: "Die Karte zeigt das Lagergebiet. Orte und Touren kommen später aus Cevi OS.",
  });

function uebersicht(touren, orte, ansicht) {
  if (!touren.length && !orte.length) {
    return [zustandsblock({ titel: "Kein Lager geladen", text: "Touren und Orte kommen mit dem Lager auf den Koffer." })];
  }
  const ortszeilen = orte.map((ort) => {
    const z = zeile({
      titel: ort.name,
      text: ort.angabe,
      vorne: symbol("ort"),
      onclick: () => {
        for (const andere of ortszeilen) andere.removeAttribute("aria-current");
        z.setAttribute("aria-current", "true");
        ansicht.zeige([ort.lon, ort.lat]);
      },
    });
    return z;
  });
  return [
    touren.length && el("h2", { class: "karten-gruppe" }, "Touren"),
    ...touren.map((t, i) =>
      zeile({
        titel: t.titel,
        text: `${km(t.laenge)} · ↑ ${meter(t.aufstieg)} · ${dauer(t.dauer)}`,
        vorne: el("span", { class: i ? "karten-strich" : "karten-strich karten-strich-erste" }),
        onclick: () => gehe(`/karten/${t.id}`),
      }),
    ),
    orte.length && el("h2", { class: "karten-gruppe" }, "Orte des Lagers"),
    ...ortszeilen,
  ].filter(Boolean);
}

function detail(tour) {
  const angaben = (paare) =>
    el(
      "dl",
      { class: "karten-angaben" },
      paare.map(([name, wert]) => el("div", {}, el("dt", {}, name), el("dd", { class: "zahl" }, wert))),
    );
  return [
    el(
      "div",
      {},
      el("p", { class: "karten-klein" }, "Tour aus SchweizMobil"),
      el("h2", { class: "titel karten-name" }, tour.titel),
    ),
    angaben([["Länge", km(tour.laenge)], ["Aufstieg", meter(tour.aufstieg)], ["Abstieg", meter(tour.abstieg)]]),
    angaben([["Wandern", dauer(tour.dauer)], ["Tiefster", meter(tour.tiefster)], ["Höchster", meter(tour.hoechster)]]),
    el("div", {}, el("h3", { class: "karten-klein" }, "Höhenprofil"), hoehenprofil(tour)),
    el(
      "div",
      {},
      el("h3", { class: "karten-klein" }, "Punkte entlang der Tour"),
      tour.punkte.length
        ? el(
            "ul",
            {},
            tour.punkte.map((p) =>
              el("li", { class: "karten-punkt" }, el("span", {}, p.titel), el("span", { class: "karten-klein" }, p.beschreibung)),
            ),
          )
        : el("p", {}, "Keine"),
    ),
    el(
      "p",
      { class: "karten-klein karten-stand" },
      `Geholt beim Lager holen, Stand ${new Date(tour.stand).toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit", year: "numeric" })}`,
    ),
  ];
}

function hoehenprofil({ profil, tiefster, hoechster, laenge }) {
  const weit = profil.at(-1)?.[0] || 1;
  const linie = profil
    .map(([x, h]) => `${(x / weit) * 340},${120 - ((h - tiefster) / (hoechster - tiefster || 1)) * 110}`)
    .join(" ");
  const svg = (name, attribute) => {
    const knoten = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [k, v] of Object.entries(attribute)) knoten.setAttribute(k, v);
    return knoten;
  };
  const bild = svg("svg", {
    class: "karten-profil",
    viewBox: "0 0 340 130",
    preserveAspectRatio: "none",
    role: "img",
    "aria-label": `Höhenprofil über ${km(laenge)}, zwischen ${meter(tiefster)} und ${meter(hoechster)} über Meer`,
  });
  bild.append(
    svg("polygon", { class: "karten-profil-flaeche", points: `0,130 ${linie} 340,130` }),
    svg("polyline", { class: "karten-profil-linie", points: linie, "vector-effect": "non-scaling-stroke" }),
  );
  return bild;
}

async function zeichnen(flaeche, ansicht, { karte, orte, touren, bounds, minzoom, maxzoom }, tour) {
  const maplibre = await import("/vendor/maplibre/maplibre-gl.mjs");
  // Inzwischen weggeblättert
  if (!flaeche.isConnected) return;
  maplibre.setWorkerUrl("/vendor/maplibre/maplibre-gl-worker.mjs");

  const linien = tour ? [tour] : touren;
  const lagerplatz = orte.find((o) => o.lagerplatz);
  const alle = [...linien.flatMap((t) => t.linie), ...(!tour && lagerplatz ? [[lagerplatz.lon, lagerplatz.lat]] : [])];
  // Ohne Orte und Touren zeigt die Karte das Gebiet der Kartendatei
  const heim = alle.length
    ? alle.reduce((b, p) => b.extend(p), new maplibre.LngLatBounds())
    : bounds && new maplibre.LngLatBounds([bounds[0], bounds[1]], [bounds[2], bounds[3]]);
  // Rechts mehr Rand, damit die Linie nicht unter den Zoomknöpfen liegt
  const einpassen = { padding: { top: 100, bottom: 80, left: 80, right: 140 }, maxZoom: 15.5 };

  const behaelter = el("div", { class: "karten-karte" });
  flaeche.append(behaelter);
  const map = new maplibre.Map({
    container: behaelter,
    bounds: heim || SCHWEIZ,
    fitBoundsOptions: heim ? einpassen : {},
    // Ausserhalb des geholten Gebiets gibt es keine Kacheln
    minZoom: minzoom ?? 6,
    maxZoom: 17,
    // Ohne Überblenden der Kacheln: Ohne Grafikkarte zeichnet jedes Bild die ganze Karte neu
    fadeDuration: 0,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    locale: { "Map.Title": "Karte, mit den Pfeiltasten verschieben" },
    style: {
      version: 8,
      sources: {
        grund: { type: "raster", tiles: [`${location.origin}/api/karten/tiles/{z}/{x}/{y}`], tileSize: 256, minzoom: minzoom ?? 0, maxzoom: Math.min(maxzoom ?? 17, 17) },
        touren: {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            // Die erste (oder gewählte) Tour in der Akzentfarbe, zuletzt gezeichnet
            features: linien
              .map((t, i) => [
                { type: "Feature", properties: { erste: !i }, geometry: { type: "LineString", coordinates: t.linie } },
                ...(i ? [] : [t.linie[0], t.linie.at(-1)]).map((p, ende) => ({
                  type: "Feature",
                  properties: { ende: !!ende },
                  geometry: { type: "Point", coordinates: p },
                })),
              ])
              .reverse()
              .flat(),
          },
        },
      },
      layers: [
        { id: "grund", type: "raster", source: "grund", paint: { "raster-fade-duration": 0 } },
        {
          id: "linien",
          type: "line",
          source: "touren",
          filter: ["==", ["geometry-type"], "LineString"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-width": tour ? 8 : 6, "line-color": ["case", ["get", "erste"], "#f2701d", "#55574f"] },
        },
        {
          id: "enden",
          type: "circle",
          source: "touren",
          filter: ["==", ["geometry-type"], "Point"],
          paint: {
            "circle-radius": 9,
            "circle-color": ["case", ["get", "ende"], "#ffffff", "#f2701d"],
            "circle-stroke-color": "#f2701d",
            "circle-stroke-width": 5,
          },
        },
      ],
    },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();

  // Zier: Was auf der Karte liegt, steht auch in der Liste daneben
  const marke = (klasse, kind, lon, lat, anchor) =>
    new maplibre.Marker({ element: el("div", { class: klasse, "aria-hidden": "true" }, kind), anchor })
      .setLngLat([lon, lat])
      .addTo(map);
  if (lagerplatz) marke("karten-nadel", symbol("ort"), lagerplatz.lon, lagerplatz.lat, "bottom");
  for (const o of tour ? [] : orte.filter((o) => !o.lagerplatz)) marke("karten-ortspunkt", null, o.lon, o.lat);
  for (const p of tour?.punkte ?? []) marke("karten-ortspunkt", null, p.lon, p.lat);

  const landeskarte = chip("Landeskarte", {
    onclick: () => (heim ? map.fitBounds(heim, { ...einpassen, duration: 800 }) : map.easeTo({ zoom: 14 })),
  });
  const schweiz = chip("Übersicht Schweiz", { onclick: () => map.fitBounds(SCHWEIZ, { duration: 800 }) });
  const mitte = el("span", { class: "zahl karten-schild karten-mitte" });
  const nachfuehren = () => {
    const { lng, lat } = map.getCenter();
    const weit = minzoom == null && map.getZoom() < UEBERSICHT_UNTER;
    mitte.textContent = `Mitte ${koordinaten(lng, lat)}`;
    landeskarte.setAttribute("aria-pressed", String(!weit));
    schweiz.setAttribute("aria-pressed", String(weit));
  };
  map.on("move", nachfuehren);
  nachfuehren();

  ansicht.zeige = (ort) => map.easeTo({ center: ort, zoom: Math.max(map.getZoom(), 15) });

  flaeche.append(
    el("div", { class: "karten-wahl" }, landeskarte, minzoom == null && schweiz),
    el(
      "div",
      { class: "karten-zoom" },
      knopf(null, { symbolName: "plus", label: "Vergrössern", onclick: () => map.zoomIn() }),
      knopf("−", { label: "Verkleinern", onclick: () => map.zoomOut() }),
      lagerplatz &&
        knopf(null, { symbolName: "ort", label: "Zum Lagerplatz", onclick: () => ansicht.zeige([lagerplatz.lon, lagerplatz.lat]) }),
    ),
    el(
      "span",
      { class: "karten-schild karten-quelle" },
      karte === "swisstopo" ? "Landeskarte · © swisstopo" : "Beispielkacheln, keine echte Karte",
    ),
    mitte,
  );

  // Ohne Aufräumen behält jeder Seitenwechsel einen WebGL-Kontext und einen Worker
  const takt = setInterval(() => {
    if (flaeche.isConnected) return;
    clearInterval(takt);
    map.remove();
  }, 1000);
}

export default { seiten: { "/karten": karten } };
