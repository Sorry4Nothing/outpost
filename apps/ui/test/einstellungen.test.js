import { describe, expect, it } from "vitest";
import { abgleichStand, wann, zeitraum } from "../js/module/einstellungen/zeiten.js";

// Ohne Zeitzone: so rechnet der Test überall mit der Ortszeit. Der 7. Juli 2027 ist ein Mittwoch.
const jetzt = new Date("2027-07-07T00:20:00");

describe("Zeitangaben der Einstellungen", () => {
  it("zählt Kalendertage, nicht Stunden", () => {
    expect(wann("2027-07-07T00:05:00", jetzt)).toBe("heute 00:05");
    expect(wann("2027-07-06T23:50:00", jetzt)).toBe("gestern 23:50");
    expect(wann("2027-07-05T08:30:00", jetzt)).toBe("Mo 08:30");
    expect(wann("2027-06-28T08:30:00", jetzt)).toBe("28.06. 08:30");
  });

  it("sagt, seit wann ein Handy nicht abgeglichen hat", () => {
    const stand = (abgleich, offen = true) => abgleichStand({ abgleich, offen }, jetzt);
    expect(stand("2027-07-05T08:30:00", false)).toBe("alles abgeglichen");
    expect(stand("2027-07-06T22:15:00")).toBe("seit gestern nicht abgeglichen");
    expect(stand("2027-07-05T08:30:00")).toBe("seit Montag nicht abgeglichen");
    expect(stand("2027-06-28T08:30:00")).toBe("seit dem 28.06. nicht abgeglichen");
  });

  it("kürzt den Zeitraum innerhalb eines Monats", () => {
    expect(zeitraum("2027-07-03", "2027-07-12")).toBe("03.–12.07.2027");
    expect(zeitraum("2027-07-28", "2027-08-06")).toBe("28.07.2027–06.08.2027");
  });
});
