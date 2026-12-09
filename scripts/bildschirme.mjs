// Prüft, dass bei 1440×900 alles auf eine Seite passt: Kein Element rollt, ist abgeschnitten oder liegt ausserhalb.
// Erlaubt ist nur das Blättern («.blatt», js/blaettern.js), und nur mit sichtbaren Knöpfen.
// Aufruf:  npm install --no-save playwright-core  &&  npm run bildschirme     (braucht ein installiertes Chrome)
// playwright-core steht absichtlich nicht in package.json: PLAYWRIGHT=<Pfad zu index.mjs> geht auch.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import { join } from "node:path";

const modul = process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : "playwright-core";
const { chromium } = await import(modul);

const PORT = process.env.PORT ?? "8399";
const BASIS = `http://127.0.0.1:${PORT}`;
const BILDER = process.env.BILDER;
if (BILDER) mkdirSync(BILDER, { recursive: true });
const server = spawn(process.execPath, [fileURLToPath(new URL("../apps/ersatz-server/src/server.ts", import.meta.url))], {
  env: { ...process.env, PORT },
  stdio: ["ignore", "pipe", "inherit"],
});
await new Promise((fertig, fehler) => {
  server.stdout.once("data", fertig);
  server.once("exit", (code) => fehler(new Error(`Server beendet (${code}), ist Port ${PORT} belegt?`)));
});

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(15_000);
const befunde = new Set();
let wo = "Start";
let geprueft = 0;
page.on("pageerror", (e) => befunde.add(`${wo}: Seitenfehler ${e.message}`));
await page.exposeFunction("verstoss", (t) => befunde.add(`${wo}: CSP ${t}`));
await page.addInitScript(() => addEventListener("securitypolicyviolation", (e) => window.verstoss(`${e.violatedDirective} ${e.blockedURI}`)));

const sim = (aktion) => page.request.post(`${BASIS}/sim/api`, { data: aktion });
const knopfSim = (modul, knopf) => sim({ art: "modul", modul, knopf });
const pause = (ms = 400) => page.waitForTimeout(ms);
const warte = (text) => page.getByText(text).first().waitFor();
const tipp = (name) => page.getByRole("button", { name }).first().click();
const gehe = async (pfad) => {
  await page.evaluate((p) => (location.hash = `#${p}`), pfad);
  await pause();
};

function messen() {
  const funde = [];
  const name = (e) => `${e.tagName.toLowerCase()}${[...e.classList].map((k) => `.${k}`).join("")}`;
  const dialog = [...document.querySelectorAll("dialog[open]")].at(-1);
  const wurzel = dialog ?? document.body;
  const draussen = [];
  for (const e of [wurzel, ...wurzel.querySelectorAll("*")]) {
    if (e.closest(".nur-vorlesen, .maplibregl-map") || e.matches("input, select, option, svg *") || !e.checkVisibility()) continue;
    const s = getComputedStyle(e);
    const y = e.scrollHeight - e.clientHeight;
    const x = e.scrollWidth - e.clientWidth;
    if (e.classList.contains("blatt")) {
      const leiste = e.parentElement.querySelector(":scope > .blaettern-leiste");
      if (x > 1) funde.push(`${name(e)}: ${x}px zu breit`);
      if (y > 1 && !leiste?.checkVisibility()) funde.push(`${name(e)}: ${y}px zu hoch, ohne Knöpfe zum Blättern`);
      if (e.clientHeight < 140 && !e.parentElement.classList.contains("blaettern-quer")) funde.push(`${name(e)}: nur ${e.clientHeight}px zum Blättern`);
      continue;
    }
    const kappt = (art, mehr) => mehr > 1 && art !== "visible" && s.textOverflow !== "ellipsis";
    if (kappt(s.overflowY, y)) funde.push(`${name(e)}: ${y}px zu hoch (${s.overflowY})`);
    if (kappt(s.overflowX, x)) funde.push(`${name(e)}: ${x}px zu breit (${s.overflowX})`);
    const r = e.getBoundingClientRect();
    const aussen = r.height > 1 && (r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.top < -1);
    if (aussen && !e.closest(".blatt") && !draussen.some((d) => d.contains(e))) {
      draussen.push(e);
      funde.push(`${name(e)}: ausserhalb (${Math.round(r.top)} bis ${Math.round(r.bottom)})`);
    }
  }
  return funde;
}

async function pruefen(titel) {
  wo = titel;
  await pause();
  geprueft++;
  for (const f of await page.evaluate(messen)) befunde.add(`${titel}: ${f}`);
  if (BILDER) await page.screenshot({ path: join(BILDER, `${titel.replace(/[^\wäöü-]+/gi, "_")}.png`) });
}
// Dasselbe noch mit Bildschirmtastatur
async function mitTastatur(titel, feld) {
  await sim({ art: "tastatur", an: false });
  await pause(1300);
  if (feld) await page.locator(feld).first().click();
  await pruefen(`${titel}, Bildschirmtastatur`);
  await sim({ art: "tastatur", an: true });
  await pause(1300);
}
// Dasselbe noch mit dem Band «Keine Verbindung»
async function mitBand(titel) {
  await page.route("**/api/koffer/status", (r) => r.abort());
  await page.locator(".band-leiste").waitFor();
  await pruefen(`${titel}, keine Verbindung`);
  await page.unroute("**/api/koffer/status");
  await page.locator(".band-leiste").waitFor({ state: "detached" });
}
async function anmelden(person) {
  await sim({ art: "finger", person });
  await page.locator(".start").waitFor();
}
async function abmelden() {
  await gehe("/");
  await tipp("Abmelden");
  await warte("Finger auflegen");
}
const zu = async () => {
  await page.keyboard.press("Escape");
  await pause(300);
};
const api = (pfad) => page.evaluate((p) => fetch(p).then((r) => r.json()), pfad);

try {
  await page.goto(BASIS);
  await warte("Finger auflegen");
  await pruefen("01 Sperrbildschirm");
  await mitBand("01 Sperrbildschirm");
  for (const [nr, person] of [["02", "unbekannt"], ["03", "biber"]]) {
    await sim({ art: "finger", person });
    await page.locator(".sensor-fehler").waitFor();
    await pruefen(`${nr} Sperrbildschirm ${person}`);
    // Die Meldung am Sensor steht 20 s; ein Seitenwechsel braucht sie nicht
    await page.reload();
    await warte("Finger auflegen");
  }
  await gehe("/wlan");
  await warte("WLAN in der Nähe");
  await pruefen("04 WLAN verbinden");
  await mitTastatur("04 WLAN verbinden");
  await sim({ art: "tastatur", an: false });
  await pause(1300);
  await mitBand("04 WLAN verbinden mit Tastatur");
  await sim({ art: "tastatur", an: true });
  await tipp("Verbinden");
  await pruefen("04 WLAN verbinden mit Fehler");
  await gehe("/");
  await tipp("Herunterfahren");
  await pruefen("15 Herunterfahren");
  await zu();
  await sim({ art: "sync" });
  await warte("ist noch nicht zurückgegeben");
  await pruefen("14 Sync-Taste gesperrt");
  await mitBand("14 Sync-Taste gesperrt");
  await tipp("Abbrechen");

  // Lager holen
  await sim({ art: "lager", geladen: false });
  await sim({ art: "netz", netz: "keins" });
  await pause(1300);
  await sim({ art: "sync" });
  await warte("braucht der Koffer Internet");
  await pruefen("05 Lager holen kein Internet");
  await mitBand("05 Lager holen kein Internet");
  await knopfSim("lager-holen", "Keine Lager freigegeben");
  await sim({ art: "netz", netz: "wlan" });
  await warte("Kein Lager zum Holen");
  await pruefen("07 Lager holen kein Lager");
  await knopfSim("lager-holen", "Keine Lager freigegeben");
  await tipp("Nochmals prüfen");
  await warte("Welches Lager soll auf den Koffer?");
  await pruefen("06 Lager holen Auswahl");
  await mitBand("06 Lager holen Auswahl");
  await tipp("Sommerlager 2027 holen");
  await page.locator(".ecamp-rahmen").waitFor();
  await pruefen("08 eCamp-Anmeldung");
  await knopfSim("lager-holen", "eCamp schlägt fehl");
  await tipp("Anmeldung nachstellen");
  await warte("Ohne Programm weiter");
  await pruefen("09 eCamp fehlgeschlagen");
  await knopfSim("lager-holen", "eCamp schlägt fehl");
  await tipp("Erneut anmelden");
  await knopfSim("lager-holen", "Verbindung bricht bei Wikipedia ab");
  await tipp("Anmeldung nachstellen");
  await page.locator(".lager-holen-lauf .schritt").first().waitFor();
  await pruefen("10 Lager wird geholt");
  await mitBand("10 Lager wird geholt");
  await page.getByText("Lager holen abgebrochen").waitFor({ timeout: 90_000 });
  await pruefen("11 Lager holen abgebrochen");
  await knopfSim("lager-holen", "Verbindung bricht bei Wikipedia ab");
  await knopfSim("lager-holen", "Tour nicht öffentlich");
  await tipp("Erneut versuchen");
  await page.getByText("ist auf dem Koffer").waitFor({ timeout: 90_000 });
  await pruefen("13 Lager geholt mit Hinweis");
  await knopfSim("lager-holen", "Tour nicht öffentlich");
  await tipp("Zum Sperrbildschirm");
  await sim({ art: "lager", geladen: false });
  await pause(1300);
  await sim({ art: "sync" });
  await tipp("Sommerlager 2027 holen");
  await tipp("Anmeldung nachstellen");
  await page.getByText("ist auf dem Koffer").waitFor({ timeout: 90_000 });
  await pruefen("12 Lager geholt");
  await tipp("Zum Sperrbildschirm");

  await knopfSim("heute", "Uhrzeit 10:00");
  await page.reload();
  const rollen = ["dachs", "fuchs", "specht", "luchs"];
  for (const person of rollen) {
    const n = (titel) => `${titel} (${person})`;
    const leitung = person === "dachs" || person === "fuchs";
    const gesundheit = person !== "luchs";
    await anmelden(person);
    await pause(600);
    await pruefen(n("16 Startseite"));
    await gehe("/heute");
    await page.locator(".heute-programm").waitFor();
    await pruefen(n("17 Lager heute"));
    for (const tag of (await api("/api/lager/heute")).tage) {
      await gehe(`/heute/${tag}`);
      await pruefen(n(`17 Lager heute ${tag}`));
      for (const p of (await api(`/api/lager/heute?tag=${tag}`)).punkte) {
        if (person !== "fuchs") break;
        await gehe(`/heute/punkt/${p.id}`);
        await pruefen(n(`18 Programmpunkt ${p.id}`));
      }
    }
    await gehe("/heute/punkt/se-3-postenlauf-0930");
    await pruefen(n("18 Programmpunkt"));

    await gehe("/notfall");
    await pruefen(n(gesundheit ? "20 Notfall" : "19 Notfall ohne Gesundheitszugriff"));
    if (gesundheit) {
      await page.fill("input[type=search]", "an");
      await pause(600);
      await pruefen(n("20 Notfall Treffer"));
      await mitTastatur(n("20 Notfall"), "input[type=search]");
      await page.fill("input[type=search]", "emil");
      await pause(600);
      await tipp(/Emil Widmer/);
      await page.locator(".notfall-blatt[open]").waitFor();
      await pruefen(n("21 Notfallblatt"));
      await zu();
    }

    await gehe("/wissen");
    await pruefen(n("22 Wissen"));
    await gehe("/wissen/suche");
    await page.fill("input[type=search]", "e");
    await pause(600);
    await pruefen(n("22 Wissen Suche"));
    await mitTastatur(n("22 Wissen Suche"));
    await gehe("/wissen/erste-hilfe");
    await pruefen(n("23 Erste Hilfe"));
    await gehe("/wissen/erste-hilfe/blutung");
    await pruefen(n("24 Starke Blutung"));
    // Die längsten Karten: viele Schritte, Material und «Das nicht»
    for (const id of ["reanimation", "hitzschlag", "diabetes"]) {
      await gehe(`/wissen/erste-hilfe/${id}`);
      await pruefen(n(`24 Karte ${id}`));
    }
    await gehe("/wissen/medikamente");
    await pruefen(n("25 Medikamente"));
    await mitTastatur(n("25 Medikamente"));
    await gehe("/wissen/medikamente/mustergel");
    await pruefen(n("26 Medikament"));
    // Das lange Beispiel: jeder Abschnitt vieler Seiten, beide Dokumente, bis ans Ende geblättert
    await gehe("/wissen/medikamente/beispiramol");
    await pruefen(n("26 Medikament lang, Auf einen Blick"));
    for (const abschnitt of ["Wann nicht", "Vorsicht", "Dosierung", "Nebenwirkungen", "Zusammensetzung und Packung", ...(gesundheit ? ["Abgaben"] : [])]) {
      await page.getByRole("button", { name: abschnitt, exact: true }).click();
      await pruefen(n(`26 Medikament lang, ${abschnitt}`));
    }
    await page.getByRole("button", { name: "Vorsicht", exact: true }).click();
    while ((await page.locator(".med-lesen .blaettern-vor").getAttribute("aria-disabled")) !== "true") await page.locator(".med-lesen .blaettern-vor").click();
    await pruefen(n("26 Medikament lang, Vorsicht, letzte Seite"));
    // Der Sprung zu einer Zwischenüberschrift liegt nicht auf der ersten Seite
    await page.getByRole("button", { name: "Vorsicht", exact: true }).click();
    const sprung = page.locator(".med-sprung");
    if ((await sprung.count()) > 1) {
      await sprung.last().click();
      await pruefen(n("26 Medikament lang, Vorsicht, Sprung zur letzten Zwischenüberschrift"));
    }
    await tipp("Fachinformation");
    await pruefen(n("26 Medikament lang, Fachinformation"));
    await page.getByRole("button", { name: "Warnhinweise", exact: true }).click();
    await pruefen(n("26 Medikament lang, Fachinformation, Warnhinweise"));
    if (gesundheit) {
      await tipp("Abgabe eintragen");
      await pause();
      await pruefen(n("27 Abgabe eintragen leer"));
      await page.selectOption("#wissen-person", "t3");
      await pause(600);
      await pruefen(n("27 Abgabe eintragen"));
      await mitTastatur(n("27 Abgabe eintragen"), "dialog input");
      await tipp("Abgabe speichern");
      await pruefen(n("27 Abgabe Fehler"));
      await zu();
    }
    await gehe("/wissen/wiki");
    await pruefen(n("28 Cevi-Wiki"));
    await gehe("/wissen/wiki/artikel/maurerknoten");
    await pruefen(n("29 Wiki-Artikel"));
    await gehe("/wissen/js");
    await pruefen(n("30 J+S und Sicherheit"));
    await gehe("/wissen/dokument/grundlagen");
    await pruefen(n("31 Dokument"));
    await gehe("/wissen/unterlagen");
    await pruefen(n("32 Unterlagen"));
    await gehe("/wissen/wikipedia");
    await pruefen(n("33 Wikipedia"));
    await mitTastatur(n("33 Wikipedia"));
    await gehe("/wissen/wikipedia/thema/pflanzen");
    await pruefen(n("33 Wikipedia Thema"));
    await gehe("/wissen/wikipedia/artikel/fliegenpilz");
    await pruefen(n("34 Wikipedia-Artikel"));
    if (person === "fuchs") {
      for (let i = 0; i < 3; i++) await tipp("A+ Schrift grösser");
      await pruefen(n("34 Wikipedia-Artikel grösste Schrift"));
    }
    await gehe("/karten");
    await pause(800);
    await pruefen(n("35 Karten"));
    await gehe("/karten/1000000001");
    await pause(800);
    await pruefen(n("36 Karten Tour"));
    await gehe("/ki");
    await pruefen(n("37 KI leer"));
    for (const frage of ["Wer hat heute Nachtwache?", "Was gibt es zum Znacht?", "Wann ist der Postenlauf?"]) {
      await page.locator("main input").fill(frage);
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => !document.querySelector(".ki-eingabe button").disabled);
    }
    await pruefen(n("37 KI Verlauf"));
    await mitTastatur(n("37 KI"));

    await gehe("/einstellungen/netz");
    await pruefen(n("38 Netz"));
    if (leitung) {
      await gehe("/einstellungen/finger");
      await pruefen(n("39 Fingerabdrücke"));
      await page.fill("input[type=search]", "an");
      await pause(700);
      await pruefen(n("39 Fingerabdrücke Suche"));
      await mitTastatur(n("39 Fingerabdrücke Suche"), "input[type=search]");
      await page.fill("input[type=search]", "");
      await pause(500);
      await tipp(/^(Neu erfassen|Erfassen):/);
      await pause(500);
      await pruefen(n("41 Fingerabdruck erfassen"));
      await tipp("Abbrechen");
    }
    await gehe("/einstellungen/handys");
    await pruefen(n("42 Handys"));
    await gehe("/einstellungen/lager");
    await pruefen(n("43 Lager"));
    if (leitung) {
      await gehe("/einstellungen/system");
      await pruefen(n("48 System"));
      await tipp("Neu starten");
      await pruefen(n("48 Neustart"));
      await zu();
      if (person === "dachs") {
        await tipp("Updates suchen").catch(() => {});
        await tipp("Passwort ändern");
        await pruefen(n("48 Passwort"));
        await zu();
        await mitTastatur(n("48 System"));
        await sim({ art: "tastatur", an: false });
        await pause(1300);
        await tipp("Passwort ändern");
        await page.locator("dialog[open] .knopf-primaer").click();
        await pruefen(n("48 Passwort mit Bildschirmtastatur und Fehler"));
        await zu();
        await sim({ art: "tastatur", an: true });
        await pause(1300);
        await tipp("Entwicklermodus");
        await pruefen(n("49 Entwicklermodus"));
        await sim({ art: "finger", person: "fuchs" });
        await pause(1800);
        await pruefen(n("49 Entwicklermodus falscher Finger"));
        await zu();
      }
    }
    await abmelden();
  }

  // Rückgabe
  await anmelden("fuchs");
  await sim({ art: "netz", netz: "keins" });
  await pause(1300);
  await gehe("/rueckgabe");
  await warte("Änderungen bereit");
  await pruefen("44 Rückgabe ohne Netz");
  await sim({ art: "netz", netz: "kabel" });
  await page.getByRole("button", { name: "Lager zurückgeben" }).waitFor();
  await pruefen("44 Rückgabe");
  await knopfSim("rueckgabe", "Langsam zurückgeben");
  await tipp("Lager zurückgeben");
  await page.locator(".rueckgabe .schritt").first().waitFor();
  await pause(1000);
  await pruefen("45 Rückgabe läuft");
  await mitBand("45 Rückgabe läuft");
  // Kommt die Verbindung zurück, gilt die Person wieder als neu angemeldet und die Startseite steht
  await gehe("/rueckgabe");
  await sim({ art: "netz", netz: "keins" });
  await page.getByText("Rückgabe unterbrochen").waitFor({ timeout: 30_000 });
  await pruefen("47 Rückgabe unterbrochen");
  await mitBand("47 Rückgabe unterbrochen");
  await gehe("/rueckgabe");
  await knopfSim("rueckgabe", "Langsam zurückgeben");
  await sim({ art: "netz", netz: "kabel" });
  await page.getByText("ist zurückgegeben").waitFor({ timeout: 90_000 });
  await pruefen("46 Rückgabe fertig");
  await tipp("Zum Sperrbildschirm");

  // Ohne Lager
  await sim({ art: "lager", geladen: false });
  await page.reload();
  await warte("Finger auflegen");
  await pruefen("Sperrbildschirm ohne Lager");
  await anmelden("dachs");
  for (const pfad of ["/", "/notfall", "/heute", "/ki", "/karten", "/wissen/unterlagen", "/einstellungen/finger", "/einstellungen/system"]) {
    await gehe(pfad);
    await pause(500);
    await pruefen(`${pfad === "/einstellungen/finger" ? "40 " : ""}ohne Lager ${pfad}`);
  }
} catch (f) {
  befunde.add(`${wo}: Ablauf abgebrochen: ${f.message.split("\n")[0]}`);
} finally {
  await browser.close();
  server.kill();
}

console.log(`${geprueft} Ansichten geprüft, ${befunde.size} Befunde`);
for (const b of befunde) console.log(`  ${b}`);
process.exit(befunde.size ? 1 : 0);
