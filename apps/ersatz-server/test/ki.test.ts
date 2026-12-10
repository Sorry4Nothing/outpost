import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { istZahlfrage, suchwoerter } from "../src/ki/frage.ts";
import { ollamaAdresse } from "../src/ki/ollama.ts";
import { simulation } from "../src/simulation.ts";
import { anmelden, JSON_KOPF } from "./helfer.ts";

async function koffer(person = "fuchs") {
  const sim = simulation();
  const a = app(sim);
  const cookie = await anmelden(a, sim, person);
  return { sim, a, cookie };
}
type Koffer = Awaited<ReturnType<typeof koffer>>;

const fragen = ({ a, cookie }: Koffer, body: unknown) =>
  a.request("/api/ki/frage", { method: "POST", headers: { ...JSON_KOPF, Cookie: cookie }, body: JSON.stringify(body) });
const zeilen = async (antwort: Response) => (await antwort.text()).trim().split("\n").map((z) => JSON.parse(z));
const verlauf = async ({ a, cookie }: Koffer) =>
  (await (await a.request("/api/ki/verlauf", { headers: { Cookie: cookie } })).json()).eintraege;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("KI", () => {
  it("strömt die Antwort und behält je Person einen eigenen Verlauf", async () => {
    const k = await koffer();
    const strom = await zeilen(await fragen(k, { frage: " Wer hat heute Nachtwache? " }));
    expect(strom.length).toBeGreaterThan(5);
    expect(strom.at(-1)).toMatchObject({ ende: true, quellen: [{ pfad: "/heute" }, { pfad: "/heute" }] });
    const text = strom.map((z) => z.text ?? "").join("");
    expect(await verlauf(k)).toMatchObject([{ frage: "Wer hat heute Nachtwache?", antwort: text, stand: "fertig" }]);

    const luchs = { ...k, cookie: await anmelden(k.a, k.sim, "luchs") };
    expect(await verlauf(luchs)).toEqual([]);
    const fuchs = { ...k, cookie: await anmelden(k.a, k.sim, "fuchs") };
    expect(await verlauf(fuchs)).toHaveLength(1);

    k.sim.ausfuehren({ art: "lager", geladen: false });
    k.sim.ausfuehren({ art: "lager", geladen: true });
    expect(await verlauf({ ...k, cookie: await anmelden(k.a, k.sim, "fuchs") })).toEqual([]);
  });

  it("nennt bei einem Lager ohne Programm keine Programmpunkte", async () => {
    const k = await koffer();
    k.sim.setzeLager({ ...k.sim.status().lager!, programm: false });
    const strom = await zeilen(await fragen(k, { frage: "Was steht heute im Programm?" }));
    expect(strom.map((z) => z.text ?? "").join("")).toContain("ohne Programm");
    expect(strom.at(-1)).toEqual({ ende: true, quellen: [] });
  });

  it("weist leere, zu lange und fremde Eingaben ab", async () => {
    const k = await koffer();
    for (const body of [null, {}, { frage: "  " }, { frage: "x".repeat(501) }, { frage: "ok", person: "luchs" }]) {
      expect((await fragen(k, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(await verlauf(k)).toEqual([]);
  });

  it("lässt je Person nur eine Antwort laufen", async () => {
    const k = await koffer();
    const erste = await fragen(k, { frage: "Reis?" });
    const zweite = await fragen(k, { frage: "Reis?" });
    expect([zweite.status, (await zweite.json()).code]).toEqual([409, "LAEUFT"]);
    await erste.text();
    expect((await fragen(k, { frage: "Reis?" })).status).toBe(200);
  });

  it("bricht den Strom beim Abmelden ab", async () => {
    const k = await koffer();
    const antwort = await fragen(k, { frage: "Wer hat heute Nachtwache?" });
    k.sim.abmelden();
    expect(await zeilen(antwort)).toEqual([{ fehler: "ABGEBROCHEN" }]);
  });

  it("gibt die Person frei, wenn niemand mehr liest", async () => {
    const k = await koffer();
    await (await fragen(k, { frage: "Reis?" })).body!.cancel();
    expect((await fragen(k, { frage: "Reis?" })).status).toBe(200);
  });
});

describe("Ollama", () => {
  const mitOllama = async (antwort: (signal: AbortSignal) => Response | Promise<Response>) => {
    vi.stubEnv("OUTPOST_OLLAMA", "http://127.0.0.1:11434");
    const aufruf = vi.fn((_ziel: URL, o: RequestInit) => Promise.resolve(antwort(o.signal!)));
    vi.stubGlobal("fetch", aufruf);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    return { k: await koffer(), aufruf };
  };

  it("nimmt nur Adressen auf dem eigenen Rechner", () => {
    expect(ollamaAdresse("http://localhost:11434/x?y").href).toBe("http://localhost:11434/api/chat");
    for (const wert of ["http://beispiel.invalid", "http://127.0.0.1.beispiel.invalid", "https://localhost", "http://a:b@localhost", "quatsch"]) {
      expect(() => ollamaAdresse(wert), wert).toThrow();
    }
  });

  it("reicht geprüfte Stücke durch, auch über Paketgrenzen", async () => {
    const roh = '{"message":{"content":"Grü"},"done":false}\n{"message":{"content":"ezi"},"done":false}\n{"done":true}\n';
    const bytes = new TextEncoder().encode(roh);
    // Der Schnitt liegt mitten im «ü»
    const schnitt = bytes.indexOf(0xbc);
    const { k, aufruf } = await mitOllama(
      () =>
        new Response(
          new ReadableStream({
            start(z) {
              z.enqueue(bytes.slice(0, schnitt));
              z.enqueue(bytes.slice(schnitt));
              z.close();
            },
          }),
        ),
    );
    expect(await zeilen(await fragen(k, { frage: "Hallo" }))).toEqual([
      { stand: "sucht" },
      { text: "Grü" },
      { text: "ezi" },
      { ende: true, quellen: [] },
    ]);
    expect(aufruf.mock.calls[0][1].redirect).toBe("error");
  });

  it("fragt das Standardmodell ohne Denkmodus und lässt es geladen", async () => {
    const { k, aufruf } = await mitOllama(() => new Response('{"done":true}\n'));
    await (await fragen(k, { frage: "Hallo" })).text();
    expect(JSON.parse(aufruf.mock.calls[0][1].body as string)).toMatchObject({
      model: "qwen3:30b-a3b-instruct-2507-q4_K_M",
      think: false,
      keep_alive: -1,
      stream: true,
    });
    vi.stubEnv("OUTPOST_OLLAMA_MODELL", "qwen3:4b");
    const klein = await koffer();
    await (await fragen(klein, { frage: "Hallo" })).text();
    expect(JSON.parse(aufruf.mock.calls[1][1].body as string).model).toBe("qwen3:4b");
  });

  it.each([
    ["kein JSON", "<html>\n"],
    ["falsche Form", '{"message":{"content":5},"done":false}\n'],
    ["Fehlermeldung", '{"error":"kaputt"}\n'],
    ["ohne Ende", '{"message":{"content":""},"done":false}\n'],
    ["zu lang", `{"message":{"content":"${"x".repeat(4001)}"},"done":true}\n`],
  ])("bricht bei ungültiger Antwort ab: %s", async (_name, roh) => {
    const { k } = await mitOllama(() => new Response(roh));
    expect(await zeilen(await fragen(k, { frage: "Hallo" }))).toEqual([{ stand: "sucht" }, { fehler: "ABGEBROCHEN" }]);
    expect(await verlauf(k)).toMatchObject([{ antwort: "", stand: "abgebrochen" }]);
  });

  it("beendet auch ein schweigendes Modell beim Abmelden", async () => {
    let abgebrochen = false;
    const { k } = await mitOllama(
      (signal) =>
        new Promise((_, nein) =>
          signal.addEventListener("abort", () => {
            abgebrochen = true;
            nein(signal.reason);
          }),
        ),
    );
    const antwort = await fragen(k, { frage: "Hallo" });
    k.sim.abmelden();
    expect(await zeilen(antwort)).toEqual([{ stand: "sucht" }, { fehler: "ABGEBROCHEN" }]);
    expect(abgebrochen).toBe(true);
  });
});

// Der Auftrag an Ollama enthält nur, was die fragende Person auch in den Bildschirmen sehen darf
describe("KI mit Lagerdaten", () => {
  const MESSWERTE =
    '{"message":{"content":"Antwort"},"done":false}\n' +
    '{"done":true,"load_duration":0,"prompt_eval_count":120,"prompt_eval_duration":1600000000,"eval_count":30,"eval_duration":2300000000}\n';

  async function mitModell(person: string) {
    vi.stubEnv("OUTPOST_OLLAMA", "http://127.0.0.1:11434");
    const aufruf = vi.fn<(ziel: URL, o: RequestInit) => Promise<Response>>(() => Promise.resolve(new Response(MESSWERTE)));
    vi.stubGlobal("fetch", aufruf);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const k = await koffer(person);
    // Was bei Ollama ankam: alle Nachrichten als ein Text, die Frage selbst eingeschlossen
    const auftrag = (n = 0) => JSON.stringify(JSON.parse(aufruf.mock.calls[n][1].body as string).messages);
    const ende = async (frage: string) => (await zeilen(await fragen(k, { frage }))).at(-1);
    return { k, aufruf, auftrag, ende, log };
  }

  it("nennt der Lagerleitung die Zahl und die Personen mit Rolle", async () => {
    const m = await mitModell("fuchs");
    expect(await m.ende("Wer ist im Lager und wie viele sind es?")).toMatchObject({ ende: true, quellen: [{ pfad: "/einstellungen" }] });
    const a = m.auftrag();
    expect(a).toContain("Teilnehmende: 34");
    expect(a).toContain("die der Koffer kennt: 4 in Leitung und Team");
    expect(a).toContain("Specht: Lagersanität");
  });

  it("beantwortet eine reine Zahlenfrage selbst, ohne das Modell zu fragen", async () => {
    const m = await mitModell("fuchs");
    const text = async (frage: string) => (await zeilen(await fragen(m.k, { frage }))).map((z) => z.text ?? "").join("");
    expect(await text("Wie viele Personen sind im Lager?")).toBe("Im Lager sind 34 Teilnehmende und 4 in Leitung und Team, zusammen 38 Personen.");
    // Echtbetrieb: Die Teilnehmenden kennt der Koffer nicht, die Leitung schon
    m.k.sim.setzeLager({ ...m.k.sim.status().lager!, teilnehmende: 0 });
    expect(await text("Wieviele Leute sind jetzt im Lager?")).toBe(
      "Im Lager sind 4 Personen in Leitung und Team mit Zugang zum Koffer. Die Teilnehmenden sind im Koffer noch nicht erfasst, ihre Zahl kenne ich nicht.",
    );
    expect(m.aufruf).not.toHaveBeenCalled();
  });

  it("erkennt nur reine Zahlenfragen", () => {
    for (const f of ["Wie viele Personen sind im Lager?", "Wie viele Leitende haben wir?", "Anzahl Teilnehmende?"]) expect(istZahlfrage(f), f).toBe(true);
    for (const f of ["Wer ist im Team und wie viele Personen sind im Lager?", "Wie viele Personen haben Allergien?", "Wie viele Kilometer sind es zum Bahnhof?", "Wie lösche ich ein Feuer?"])
      expect(istZahlfrage(f), f).toBe(false);
  });

  it("gibt ohne «finger.verwalten» nur die Zahlen weiter, nie Namen", async () => {
    const m = await mitModell("luchs");
    await m.ende("Wer ist im Team und wie viele Personen sind im Lager?");
    const a = m.auftrag();
    expect(a).toContain("Teilnehmende: 34");
    for (const name of ["Specht", "Fuchs", "Reh", "Lagersanität"]) expect(a, name).not.toContain(name);
  });

  it("gibt Gesundheitsangaben nur mit «gesundheit.lesen» weiter und protokolliert den Zugriff", async () => {
    const ohne = await mitModell("luchs");
    await ohne.ende("Hat Mila Keller Allergien?");
    for (const geheim of ["Wespen", "Gruppe Adler", "Heuschnupfen", "Rücksprache"]) expect(ohne.auftrag(), geheim).not.toContain(geheim);
    expect(ohne.auftrag()).toContain("keine Gesundheitsangaben");
    expect(ohne.k.sim.zugriffe).toEqual([]);

    const mit = await mitModell("specht");
    await mit.ende("Hat Mila Keller Allergien?");
    expect(mit.auftrag()).toContain("Wespen: Adrenalin-Pen im Rucksack");
    expect(mit.k.sim.zugriffe).toMatchObject([{ person: "specht", blatt: "t1", art: "Auszug" }]);
  });

  it("nennt ohne Namen keine Gesundheitsangaben, auch nicht mit dem Recht", async () => {
    const m = await mitModell("specht");
    await m.ende("Wer hat Allergien?");
    // Die allgemeine Erste-Hilfe-Karte zu Allergien darf dabei sein, aber nichts über eine Person
    for (const geheim of ["Wespen", "Gruppe Adler", "Mila"]) expect(m.auftrag(), geheim).not.toContain(geheim);
    expect(m.k.sim.zugriffe).toEqual([]);
  });

  it("nimmt das Programm nur auf, wenn das Lager eines hat", async () => {
    const m = await mitModell("fuchs");
    expect(await m.ende("Was steht heute im Programm?")).toMatchObject({ quellen: [{ pfad: "/heute" }] });
    expect(m.auftrag()).toContain("Postenlauf");

    const n = await mitModell("fuchs");
    n.k.sim.setzeLager({ ...n.k.sim.status().lager!, programm: false });
    await n.ende("Was steht heute im Programm?");
    expect(n.auftrag()).not.toContain("Postenlauf");
    expect(n.auftrag()).toContain("Noch nicht angebunden: Programm");
  });

  it("sagt im Echtbetrieb, was fehlt, und gibt davon nichts weiter", async () => {
    const m = await mitModell("fuchs");
    m.k.sim.offen = ["heute", "abgaben", "notfallblatt"];
    m.k.sim.setzeLager({ ...m.k.sim.status().lager!, teilnehmende: 0 });
    await m.ende("Was steht heute im Programm und was ist mit Mila Keller?");
    const a = m.auftrag();
    expect(a).not.toContain("Postenlauf");
    expect(a).not.toContain("Gruppe Adler");
    expect(a).toContain("Noch nicht angebunden: Programm, Gesundheitsangaben");
    expect(a).toContain("Teilnehmenden sind im Koffer noch nicht erfasst");
    expect(m.k.sim.zugriffe).toEqual([]);
  });

  it("holt Wissen aus der gemeinsamen Suche und nennt die Quelle", async () => {
    const m = await mitModell("luchs");
    expect(await m.ende("Wie macht man einen Maurerknoten?")).toMatchObject({
      quellen: [{ titel: "Maurerknoten", pfad: "/wissen/wiki/artikel/maurerknoten" }],
    });
    expect(m.auftrag()).toContain("Maurerknoten (Cevi-Wiki):");
    // Fragen zum Lager selbst brauchen keine Suche
    const n = await mitModell("luchs");
    await n.ende("Wer ist im Lager, und wie viele sind es?");
    expect(n.auftrag()).not.toMatch(/[(](Cevi-Wiki|Wikipedia|Erste Hilfe|Medikamente|Unterlagen)[)]/);
  });

  it("hält Auftrag und Übersicht zwischen Fragen gleich, damit Ollama sie zwischenspeichert", async () => {
    const m = await mitModell("fuchs");
    await m.ende("Wer ist im Lager, und wie viele sind es?");
    await m.ende("Wie macht man einen Maurerknoten?");
    const system = (n: number) => JSON.parse(JSON.stringify(JSON.parse(m.aufruf.mock.calls[n][1].body as string).messages.slice(0, 2)));
    expect(system(1)).toEqual(system(0));
    // Verlauf: nur die letzten zwei Fragen, die Ausschnitte stehen hinten
    const nachrichten = JSON.parse(m.aufruf.mock.calls[1][1].body as string).messages;
    expect(nachrichten.map((x: { role: string }) => x.role)).toEqual(["system", "system", "user", "assistant", "user"]);
  });

  it("begrenzt die Antwort und schreibt nur Zeiten ins Log", async () => {
    const m = await mitModell("fuchs");
    await m.ende("Wer ist im Lager, und wie viele sind es?");
    const body = JSON.parse(m.aufruf.mock.calls[0][1].body as string);
    expect(body.options.num_predict).toBeLessThanOrEqual(250);
    const zeile = m.log.mock.calls.map((a) => String(a[0])).find((z) => z.startsWith("KI:"))!;
    expect(zeile).toMatch(/^KI: fertig kontext=\d+ms erstesWort=\d+ms gesamt=\d+ms laden=0ms prompt=120tok\/1600ms ausgabe=30tok\/2300ms quellen=1$/);
    expect(zeile).not.toMatch(/Personen|Antwort/);
  });

  it("zerlegt Fragen in Suchwörter", () => {
    expect(suchwoerter("Wie lösche ich ein Feuer richtig?")).toEqual(["lösch", "feuer", "richtig"]);
    expect(suchwoerter("Wie viele Personen sind im Lager?")).toEqual([]);
    expect(suchwoerter("Was gibt es heute zum Mittagessen?")).toEqual([]);
  });
});
