import { describe, expect, it } from "vitest";
import { koordinaten, lv95 } from "../js/module/karten/lv95.js";

describe("LV95", () => {
  it("rechnet den alten Nullpunkt in Bern richtig", () => {
    const [e, n] = lv95(7.438632, 46.951083);
    expect(Math.abs(e - 2600000)).toBeLessThan(2);
    expect(Math.abs(n - 1200000)).toBeLessThan(2);
  });

  it("schreibt Tausender mit Apostroph", () => {
    expect(koordinaten(8.6624, 46.9561)).toMatch(/^2'6\d{2}'\d{3} \/ 1'2\d{2}'\d{3}$/);
  });
});
