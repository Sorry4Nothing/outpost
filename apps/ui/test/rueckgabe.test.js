import { describe, expect, it } from "vitest";
import { offeneHandys } from "../js/module/rueckgabe/seite.js";
import { personWechsel } from "../js/router.js";

describe("Lager zurückgeben", () => {
  it("bleibt beim Ende der Sitzung stehen, nie bei einer Anmeldung", () => {
    expect(personWechsel("fuchs", null, true)).toBe(false);
    expect(personWechsel("fuchs", null, false)).toBe(true);
    expect(personWechsel(null, "luchs", true)).toBe(true);
    expect(personWechsel("fuchs", "luchs", true)).toBe(true);
  });

  it("nennt Handys, die noch nicht abgeglichen haben", () => {
    expect(offeneHandys([{ person: "Fuchs", offen: false }])).toBeNull();
    expect(offeneHandys([{ person: "Biber", offen: true }])).toBe("1 Handy hat noch nicht abgeglichen: Biber");
  });
});
