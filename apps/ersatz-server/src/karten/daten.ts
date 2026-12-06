// Erfundene Beispieldaten. Die Touren haben die Form der SchweizMobil-Antworten (/api/6/tracks/<id> und /pois),
// gekürzt auf die benutzten Felder; Punkte sind [Länge, Breite, Höhe] in WGS84.

export type SchweizMobilTour = {
  id: number;
  type: "Feature";
  geometry: { type: "MultiLineString"; coordinates: [number, number, number][][] };
  properties: {
    name: string;
    meta: { length: number; totalup: number; totaldown: number; elemin: number; elemax: number; walking: number };
  };
};

export type SchweizMobilPunkte = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    id: number;
    geometry: { type: "Point"; coordinates: [number, number] };
    properties: { title: string; description: string; photo: null };
  }[];
};

export const ORTE = [
  { name: "Lagerhaus Waldegg", angabe: "Lagerplatz", lon: 8.6624, lat: 46.9561, lagerplatz: true },
  { name: "Bahnhof Beispielort", angabe: "Treffpunkt An- und Abreise", lon: 8.6492, lat: 46.9508, lagerplatz: false },
  { name: "Spital Beispielort", angabe: "Notfallstation", lon: 8.6441, lat: 46.9532, lagerplatz: false },
];

export const TOUREN: { tour: SchweizMobilTour; punkte: SchweizMobilPunkte }[] = [
  {
    tour: {
      id: 1000000001,
      type: "Feature",
      geometry: {
        type: "MultiLineString",
        coordinates: [
          [
            [8.6624, 46.9561, 1420], [8.6633, 46.9566, 1427], [8.6641, 46.9568, 1439], [8.6648, 46.9574, 1455],
            [8.6659, 46.9576, 1461], [8.6665, 46.9582, 1470], [8.6668, 46.959, 1485], [8.6677, 46.9594, 1498],
            [8.6687, 46.9595, 1505], [8.6694, 46.9601, 1519], [8.6703, 46.9605, 1529], [8.6709, 46.9606, 1525],
          ],
        ],
      },
      properties: {
        name: "Nachtwanderung zum Aussichtspunkt",
        meta: { length: 872, totalup: 109, totaldown: 4, elemin: 1420, elemax: 1529, walking: 27 },
      },
    },
    punkte: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          id: 1,
          geometry: { type: "Point", coordinates: [8.6665, 46.9582] },
          properties: { title: "Feuerstelle", description: "Rast auf halbem Weg. Wasser mitnehmen.", photo: null },
        },
      ],
    },
  },
  {
    tour: {
      id: 1000000002,
      type: "Feature",
      geometry: {
        type: "MultiLineString",
        coordinates: [
          [
            [8.6624, 46.9561, 1420], [8.6603, 46.9574, 1448], [8.6571, 46.9578, 1472], [8.6549, 46.9566, 1451],
            [8.6552, 46.9547, 1418], [8.6578, 46.9536, 1392], [8.6609, 46.9541, 1401], [8.6624, 46.9561, 1420],
          ],
        ],
      },
      properties: {
        name: "Postenlauf Gruppen A–D",
        meta: { length: 1650, totalup: 80, totaldown: 80, elemin: 1392, elemax: 1472, walking: 35 },
      },
    },
    punkte: { type: "FeatureCollection", features: [] },
  },
];
