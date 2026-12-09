// Die Quellen der Medikamentendatenbank, wie der Server sie selbst holt: OGD (frei) und AIPS (mit Bedingungen).
// Die AIPS-Seite verlangt vor dem Download die Bestätigung der Nutzungsbedingungen (ASP.NET-Formular, zwei Schritte).
// Der Ablauf ist der des Downloaders im Ruby-Gem oddb2xml (SwissmedicInfoDownloader). Der Server tut das nur, wenn der
// Nutzer es in /etc/outpost/server.env ausdrücklich eingeschaltet hat (OUTPOST_AIPS_BEDINGUNGEN=akzeptiert, siehe
// deploy/README.md). Mit der echten Seite ist dieser Ablauf nie ausprobiert worden, nur mit einem Stub (test/swissmedic.test.ts).
import { open } from "node:fs/promises";

export const OGD_ADRESSE = "https://ogd.swissmedic.cloud/ogd-arzneimittel/Daten/OGD.zip";
export const AIPS_ADRESSE = "https://download.swissmedicinfo.ch/Accept.aspx?ReturnUrl=%2f";
const AIPS_HOST = "download.swissmedicinfo.ch";
// Zusage zu den Bedingungen und Ja-Knopf der zweiten Seite, wie sie die Seite benennt
const KNOPF_ZUSTIMMEN = "ctl00$MainContent$btnOK";
const KNOPF_JA = "ctl00$MainContent$BtnYes";
const AGENT = "Outpost-Import/1.0";
const MAX_SEITE = 2 * 1024 * 1024;
const MAX_UMLEITUNGEN = 5;

type Holen = typeof fetch;
type Optionen = { holen?: Holen; signal?: AbortSignal; maxBytes?: number };

export const aipsErlaubt = (env: Record<string, string | undefined> = process.env) => env.OUTPOST_AIPS_BEDINGUNGEN === "akzeptiert";

// Schreibt den Inhalt in die Datei, höchstens «maxBytes»; eine Zip-Datei beginnt mit «PK»
async function speichern(r: Response, ziel: string, maxBytes: number) {
  if (!r.body) throw new Error("Leere Antwort");
  const datei = await open(ziel, "w", 0o600);
  let summe = 0;
  let kopf = Buffer.alloc(0);
  try {
    for await (const stueck of r.body as unknown as AsyncIterable<Uint8Array>) {
      summe += stueck.length;
      if (summe > maxBytes) throw new Error("Datei zu gross");
      if (kopf.length < 2) kopf = Buffer.concat([kopf, stueck.subarray(0, 2)]);
      await datei.write(stueck);
    }
  } finally {
    await datei.close();
  }
  if (kopf.toString("latin1", 0, 2) !== "PK") throw new Error("Keine Zip-Datei");
  return summe;
}

export async function ogdHolen(ziel: string, { holen = fetch, signal, maxBytes = 100_000_000 }: Optionen = {}) {
  const r = await holen(OGD_ADRESSE, {
    headers: { "User-Agent": AGENT },
    redirect: "error",
    signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(300_000)]),
  });
  if (!r.ok) throw new Error(`OGD: Antwort ${r.status}`);
  await speichern(r, ziel, maxBytes).catch((e: Error) => {
    throw new Error(`OGD: ${e.message}`, { cause: e });
  });
}

// --- AIPS ---

const ENTITAETEN: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const entschluesseln = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (ganz, n: string) => {
    if (n[0] !== "#") return ENTITAETEN[n.toLowerCase()] ?? ganz;
    const code = n[1].toLowerCase() === "x" ? parseInt(n.slice(2), 16) : Number(n.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ganz;
  });

// Alle Attribute eines Tags; Namen klein geschrieben
function attribute(tag: string) {
  const a: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z_:][-\w:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[m[1].toLowerCase()] = entschluesseln(m[2] ?? m[3] ?? "");
  return a;
}
const tags = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((m) => attribute(m[0]));

// Das Formular «Form1»: wohin es geht, seine versteckten Felder (ViewState u. a.) und der gewünschte Knopf
export function formular(html: string, knopf: string) {
  const form = tags(html, "form").find((f) => f.id === "Form1");
  if (!form) throw new Error("Formular fehlt");
  const felder = new URLSearchParams();
  for (const i of tags(html, "input")) if (i.type?.toLowerCase() === "hidden" && i.name) felder.set(i.name, i.value ?? "");
  const taste = tags(html, "input").find((i) => i.type?.toLowerCase() === "submit" && i.name === knopf);
  if (!taste) throw new Error(`Knopf ${knopf} fehlt`);
  felder.set(knopf, taste.value ?? "");
  return { aktion: form.action ?? "", felder };
}

// Holt AIPS als Zip-Datei: Seite öffnen, Bedingungen bestätigen, Download bestätigen. Nur Adressen der Swissmedic-Seite.
export async function aipsHolen(ziel: string, { holen = fetch, signal, maxBytes = 600_000_000 }: Optionen = {}) {
  const sitzung = new Map<string, string>();
  const sig = () => AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(1_800_000)]);

  // Eine Anfrage mit eigener Weiterleitung: nur https auf dem Host von Swissmedic, Cookies der Sitzung mitgeben
  async function anfrage(adresse: string, post?: URLSearchParams): Promise<{ r: Response; url: string }> {
    let methode = post ? "POST" : "GET";
    let body: URLSearchParams | undefined = post;
    let url = adresse;
    for (let n = 0; n <= MAX_UMLEITUNGEN; n++) {
      const u = new URL(url);
      if (u.protocol !== "https:" || u.hostname !== AIPS_HOST) throw new Error("Adresse ausserhalb von Swissmedic");
      const r = await holen(u, {
        method: methode,
        body,
        redirect: "manual",
        headers: {
          "User-Agent": AGENT,
          ...(sitzung.size ? { Cookie: [...sitzung].map(([k, v]) => `${k}=${v}`).join("; ") } : {}),
          ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        },
        signal: sig(),
      });
      for (const c of r.headers.getSetCookie?.() ?? []) {
        const [kv] = c.split(";");
        const i = kv.indexOf("=");
        if (i > 0) sitzung.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim());
      }
      const weiter = r.status >= 300 && r.status < 400 ? r.headers.get("Location") : null;
      if (!weiter) return { r, url: u.href };
      await r.body?.cancel();
      url = new URL(weiter, u).href;
      methode = "GET";
      body = undefined;
    }
    throw new Error("Zu viele Weiterleitungen");
  }

  async function seite(adresse: string, post?: URLSearchParams) {
    const { r, url } = await anfrage(adresse, post);
    if (!r.ok) throw new Error(`Antwort ${r.status}`);
    const html = await r.text();
    if (html.length > MAX_SEITE) throw new Error("Seite zu gross");
    return { html, url };
  }

  try {
    const erste = await seite(AIPS_ADRESSE);
    const zustimmen = formular(erste.html, KNOPF_ZUSTIMMEN);
    const zweite = await seite(new URL(zustimmen.aktion, erste.url).href, zustimmen.felder);
    const ja = formular(zweite.html, KNOPF_JA);
    const { r } = await anfrage(new URL(ja.aktion, zweite.url).href, ja.felder);
    if (!r.ok) throw new Error(`Antwort ${r.status}`);
    // Statt der Datei kommt wieder eine Seite, wenn sich der Ablauf geändert hat
    if (/html/i.test(r.headers.get("Content-Type") ?? "")) throw new Error("Statt der Datei kam eine Seite");
    await speichern(r, ziel, maxBytes);
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error(`AIPS: ${(e as Error).message}`, { cause: e });
  }
}
