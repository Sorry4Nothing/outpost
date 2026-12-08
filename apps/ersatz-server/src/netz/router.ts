// Reise-Router (GL.iNet, Firmware 4): Er sucht fremde WLANs und verbindet sich, der Koffer hängt per Kabel an ihm.
// Nutzende sehen die Router-Oberfläche nie; das Passwort dafür kennt nur der Server.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";

export type Wlan = { ssid: string; signal: 1 | 2 | 3 | 4; gesichert: boolean };
export type Router = ReturnType<typeof routerVerbindung>;

// Nach einem falschen Passwort lange warten: Der Router sperrt sonst die Anmeldung
const SPERRE_MS = 5 * 60_000;
const VERBUNDEN = 2;
const FEHLGESCHLAGEN = 3;

const stufe = (dbm: number) => (dbm >= -55 ? 4 : dbm >= -65 ? 3 : dbm >= -75 ? 2 : 1);

// Wie /etc/shadow; Node hat das nicht. Das Passwort geht über die Eingabe, nie in die Befehlszeile.
function opensslCrypt(alg: number, salt: string, passwort: string) {
  return new Promise<string>((gut, schlecht) => {
    const lauf = execFile("openssl", ["passwd", `-${alg}`, "-salt", salt, "-stdin"], (f, aus) =>
      f ? schlecht(new Error("openssl fehlgeschlagen")) : gut(aus.trim()),
    );
    lauf.stdin!.end(`${passwort}\n`);
  });
}

export function routerVerbindung({
  passwort,
  adresse = "192.168.8.1",
  holen = fetch,
  crypt = opensslCrypt,
  takt = 1000,
}: {
  passwort: string;
  adresse?: string;
  holen?: typeof fetch;
  crypt?: typeof opensslCrypt;
  takt?: number;
}) {
  let sid: string | null = null;
  let gesperrtBis = 0;
  let verbunden: string | null = null;
  // Womit der Router ins Internet geht; null, solange er es nicht sagt
  let online: "kabel" | "wlan" | "keins" | null = null;

  async function rpc(method: string, params: unknown, ms = 10_000) {
    const r = await holen(`http://${adresse}/rpc`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      redirect: "error",
      signal: AbortSignal.timeout(ms),
    });
    const antwort = (await r.json()) as { result?: unknown; error?: { code?: number; message?: string } };
    if (antwort.error) throw new Error(`Router meldet ${antwort.error.code}: ${antwort.error.message}`);
    return antwort.result as Record<string, unknown> | null;
  }

  type Aufgabe = { alg: number; salt: string; nonce: string; "hash-method"?: string };
  const aufgabe = async () => (await rpc("challenge", { username: "root" })) as unknown as Aufgabe;

  async function anmelden() {
    if (!passwort) throw new Error("Router-Passwort fehlt (sudo sh router.sh)");
    if (Date.now() < gesperrtBis) throw new Error("Anmeldung am Router ist fehlgeschlagen, nächster Versuch später");
    const { alg, salt } = await aufgabe();
    if (![1, 5, 6].includes(alg) || !/^[./A-Za-z0-9]{1,16}$/.test(salt)) throw new Error("Unbekannte Anmeldung am Router");
    const geheim = await crypt(alg, salt, passwort);
    // Die Zufallszahl gilt nur rund eine Sekunde: erst rechnen, dann eine frische holen
    const frisch = await aufgabe();
    const hash = createHash(frisch["hash-method"] ?? "md5")
      .update(`root:${geheim}:${frisch.nonce}`)
      .digest("hex");
    try {
      sid = String((await rpc("login", { username: "root", hash }))!.sid);
    } catch (e) {
      gesperrtBis = Date.now() + SPERRE_MS;
      throw e;
    }
  }

  async function ruf(modul: string, methode: string, args: Record<string, unknown> = {}, ms?: number) {
    const neu = !sid;
    if (neu) await anmelden();
    try {
      return await rpc("call", [sid, modul, methode, args], ms);
    } catch (e) {
      sid = null;
      // Eine alte Anmeldung läuft nach wenigen Minuten ab: einmal neu versuchen
      if (neu) throw e;
      await anmelden();
      return rpc("call", [sid, modul, methode, args], ms);
    }
  }

  async function stand() {
    const s = await ruf("repeater", "get_status");
    verbunden = s?.state === VERBUNDEN ? String(s.ssid) : null;
    return s;
  }

  // «wan» ist das Kabel, «wwan» das fremde WLAN; USB oder Mobilfunk zählen wie Kabel: Es braucht dann kein WLAN
  async function internet() {
    type Anschluss = { interface?: string; up?: boolean; online?: boolean };
    const liste = (await ruf("system", "get_status"))?.network as Anschluss[] | undefined;
    const vorher = online;
    if (!Array.isArray(liste)) online = null;
    else {
      const da = liste.filter((a) => a.up && a.online).map((a) => String(a.interface));
      online = da.some((name) => !name.startsWith("wwan")) ? "kabel" : da.length ? "wlan" : "keins";
    }
    if (online !== vorher) console.log(`Router: Internet ${online ?? "unbekannt"}`);
  }

  return {
    // Zuletzt gesehenes WLAN, für die Anzeige oben
    ssid: () => verbunden,
    internet: () => online,
    async nachsehen() {
      try {
        await stand();
        await internet();
      } catch {
        verbunden = online = null;
      }
    },
    async wlans(): Promise<Wlan[]> {
      type Netz = { ssid?: string; signal?: number; encryption?: { enabled?: boolean } };
      const netze = ((await ruf("repeater", "scan", {}, 40_000))?.res ?? []) as Netz[];
      const beste = new Map<string, Netz>();
      // Dasselbe WLAN auf zwei Bändern oder Sendern steht nur einmal da, mit dem stärksten
      for (const n of netze) {
        if (n.ssid && (n.signal ?? -100) > (beste.get(n.ssid)?.signal ?? -Infinity)) beste.set(n.ssid, n);
      }
      return [...beste.values()]
        .sort((a, b) => (b.signal ?? -100) - (a.signal ?? -100))
        .map((n) => ({ ssid: n.ssid!, signal: stufe(n.signal ?? -100), gesichert: n.encryption?.enabled !== false }));
    },
    async verbinden(ssid: string, schluessel?: string): Promise<"ok" | "fehlgeschlagen"> {
      const r = await ruf("repeater", "connect", { ssid, ...(schluessel && { key: schluessel }), remember: true }, 20_000);
      if (r?.err_code) return "fehlgeschlagen";
      for (let i = 0; i < 30; i++) {
        await new Promise((fertig) => setTimeout(fertig, takt));
        const s = await stand();
        if (s?.state === VERBUNDEN && s.ssid === ssid) {
          await internet();
          return "ok";
        }
        if (s?.state === FEHLGESCHLAGEN) break;
      }
      return "fehlgeschlagen";
    },
  };
}
