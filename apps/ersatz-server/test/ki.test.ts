import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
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
    expect(await zeilen(await fragen(k, { frage: "Hallo" }))).toEqual([{ fehler: "ABGEBROCHEN" }]);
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
    expect(await zeilen(antwort)).toEqual([{ fehler: "ABGEBROCHEN" }]);
    expect(abgebrochen).toBe(true);
  });
});
