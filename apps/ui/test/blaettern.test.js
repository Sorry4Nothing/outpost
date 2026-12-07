// Wo die Seiten beginnen; das Messen im Dokument prüft scripts/bildschirme.mjs
import { describe, expect, it } from "vitest";
import { seitenstarts } from "../js/blaettern.js";

const zeilen = (anzahl, hoehe) => Array.from({ length: anzahl }, (_, i) => ({ von: i * hoehe, bis: (i + 1) * hoehe }));

describe("Blättern", () => {
  it("bleibt bei einer Seite, wenn alles passt", () => expect(seitenstarts(zeilen(3, 100), 300, 300)).toEqual([0]));

  it("schneidet nie eine Zeile durch", () => expect(seitenstarts(zeilen(7, 100), 250, 700)).toEqual([0, 200, 400, 600]));

  it("teilt, was länger als eine Seite ist, und kommt ans Ende", () => {
    expect(seitenstarts([{ von: 0, bis: 1000 }], 300, 1000)).toEqual([0, 300, 600, 900]);
    expect(seitenstarts([{ von: 50, bis: 800 }], 300, 800)).toEqual([0, 50, 350, 650]);
  });

  it("achtet auf Spalten nebeneinander", () => {
    const stuecke = [{ von: 0, bis: 180 }, { von: 180, bis: 320 }, { von: 0, bis: 250 }, { von: 250, bis: 500 }];
    expect(seitenstarts(stuecke, 300, 500)).toEqual([0, 180, 250]);
  });

  it("hängt nie, auch ohne Platz", () => expect(seitenstarts(zeilen(3, 100), 0, 300)).toEqual([0]));
});
