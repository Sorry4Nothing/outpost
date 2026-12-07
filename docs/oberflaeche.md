# Oberfläche

## Starten

```
npm ci
npm start        # oder: npm run dev (startet bei Änderungen neu)
```

- Oberfläche: http://127.0.0.1:8080/ (anderer Port: `PORT`)
- Simulation: http://127.0.0.1:8080/sim (Finger, Sync-Taste, Netz, Lager, Fehler, Strom)
- Komponenten: http://127.0.0.1:8080/sim/muster.html
- Karten: `OUTPOST_KARTEN=<Pfad zur .mbtiles>` zeigt eine echte Grundkarte aus einer Datei ausserhalb des Repos (Zoomstufen 6 bis 17). Ohne die Variable liefert der Server Beispielkacheln.

Prüfen: `npm run lint`, `npm run typecheck`, `npm test`.

Passt alles auf eine Seite? `npm run bildschirme` klickt die 49 Bildschirme bei 1440×900 mit allen Rollen durch und meldet, was rollt, abgeschnitten ist oder ausserhalb liegt. Es braucht Chrome und `playwright-core`, das bewusst nicht in `package.json` steht: `npm install --no-save playwright-core`. Dauert rund 4 Minuten.

Unter Windows scheitert Vitest, wenn der Pfad mit kleinem Laufwerksbuchstaben beginnt (`f:\`). Dann zuerst `cd F:\...` mit grossem Buchstaben.

## Aufbau

| Ort | Inhalt |
|---|---|
| `apps/ui/css/tokens.css` | Farben, Schriften, Radien |
| `apps/ui/css/basis.css` | Gestaltung der Komponenten und Seiten |
| `apps/ui/js/komponenten.js` | Kopfzeile, Knopf, Kachel, Listenzeile, Chip, Textfeld, Suchfeld, Dialog, Hinweisband, Leer- und Fehlerzustand, Fortschrittsliste |
| `apps/ui/js/seiten/` | Eine Datei je Bildschirm |
| `apps/ui/js/router.js`, `zustand.js`, `api.js` | Seitenwechsel, Zustand vom Server, Aufrufe |
| `apps/ui/js/ruhe.js` | Schwarzer Bildschirm ohne Eingabe |
| `apps/ui/js/blaettern.js` | Seitenweise statt rollen |
| `apps/ui/js/bewegung.js`, `css/bewegung.css` | Übergänge; Dauer und Kurve in `tokens.css` |
| `apps/ui/js/bildschirmtastatur.js` | Tastatur mit Schweizer Belegung für Eingabefelder |
| `apps/ui/js/rechte.js` | `darf(person, recht)` für die Anzeige |
| `apps/ersatz-server/src/rechte.ts` | Rechte, Rollen und die Prüfung `verlangt(sim, recht)` |
| `apps/ui/symbole.svg` | Zeichen und Symbole aus den Entwürfen |
| `apps/ui/js/module/<modul>/`, `css/module/<modul>.css` | Seiten und Gestaltung eines Moduls |
| `apps/ersatz-server/src/<modul>/` | Routen, Zustand und Beispieldaten eines Moduls |
| `apps/ersatz-server/` | Ersatz-Server und Simulation |
| `openapi.yaml`, `openapi/<modul>.yaml` | Vertrag; `vertrag.test.ts` hält Dateien und Server gleich |

## Regeln

- Kein Build, keine CDNs, keine externen Schriften, keine Telemetrie.
- CSP ohne Inline-Skripte und `style`-Attribute; Elemente entstehen über `dom.js`, nie über `innerHTML`.
- Fehlt ein Recht, fehlt der Knopf. `rechte.js` steuert nur die Anzeige, der Server setzt durch.
- Neue Route: zuerst im Vertrag mit `x-recht`, im Server mit `verlangt(sim, "<recht>")`.
- Neue Seite: im Modul unter `seiten` eintragen. Ohne Anmeldung ist sie nur erreichbar, wenn sie auch unter `offen` steht.

## So fügst du ein Modul hinzu

Für die Issues 4 bis 11 sind die Module schon angelegt und eingetragen (`lager-holen`, `heute`, `notfall`, `wissen`, `karten`, `ki`, `einstellungen`, `rueckgabe`). Du änderst dann nur Dateien mit dem Namen deines Moduls; so lassen sich mehrere Issues gleichzeitig bauen.

| Was | Datei |
|---|---|
| Routen und Zustand | `apps/ersatz-server/src/<modul>/routen.ts` (weitere Dateien im selben Ordner) |
| Vertrag | `openapi/<modul>.yaml` mit `paths` und `components.schemas`; Namen von Schemas sind über alle Dateien eindeutig |
| Vertragstest | `apps/ersatz-server/test/vertrag/<modul>.ts`: Pfadparameter, Body, Vorbereitung (`Fall` in `faelle.ts`) |
| Eigene Tests | `apps/ersatz-server/test/<modul>.test.ts` |
| Seiten | `apps/ui/js/module/<modul>/index.js`: `export default { seiten, offen }` |
| Gestaltung | `apps/ui/css/module/<modul>.css`, Klassen mit dem Modulnamen beginnen |

Der Vertrag, die Teile und die Fälle werden selbst gefunden. Nur ein wirklich neues Modul braucht je eine Zeile in `src/module.ts`, `apps/ui/js/module.js` und `apps/ui/index.html`.

Was der Kern den Modulen gibt:

- Server: `sim.status()`, `sim.netzStand()`, `sim.setzeLager(lager | null)`, `sim.fingerLesen()` (Bestätigung per Finger). Ein Modul kann `knoepfe` und `stand` für `/sim` anbieten und mit `lagerWeg()` seine Lagerdaten löschen.
- Oberfläche: Eine Seite unter `/wissen` bekommt für `#/wissen/medikamente/12` als zweites Argument `["medikamente", "12"]`. Variablen ausserhalb der Seitenfunktion überleben das Abmelden: dort nie Personendaten ablegen.

Eine Seite kann beim Bauen oder später setzen (`app.js` setzt beides vor jedem Bauen zurück):

- `zustand.sensorBelegt`: Der Finger meldet niemanden an, die Seite liest ihn selbst (Lager verwerfen).
- `zustand.seiteBleibt`: Der schwarze Bildschirm führt nicht auf `/` (laufendes Lager holen). Eine offene Seite überlebt damit auch das Ende der Sitzung (Rückgabe).

Die Sync-Taste beendet die Sitzung im Server und führt auf `#/lager-holen`. Ein Modul erfährt davon mit `sync()`.

## Nie rollen

Jeder Bildschirm passt in 1440×900. Was länger werden kann (Listen, Treffer, Artikel, Verlauf), kommt in `blaettern(inhalt)`: grosse Knöpfe, ganze Zeilen, alles bleibt im Dokument. Das Element darum muss eine feste Höhe haben (Flex-Spalte oder Gitterzeile mit `minmax(0, 1fr)`). Beim Ersetzen des Inhalts `zumAnfang()` rufen.

## Bewegung

Bewegung erklärt, was passiert, und steht nur an zwei Orten: `css/bewegung.css` und `js/bewegung.js`. Nur `transform` und `opacity`, Dauer aus den Tokens, ohne Federn. Alles in `css/bewegung.css` gilt nur ohne `prefers-reduced-motion`. Bei jedem Status-Abfragen darf sich nichts bewegen: Elemente nur ersetzen, wenn sich wirklich etwas ändert.

## Seiten und Zustand

Die Oberfläche fragt den Zustand jede Sekunde ab. Eine Seite ist eine Funktion `seite(zustand, teile)`:

| Rückgabe | Verhalten | Wofür |
|---|---|---|
| Liste von Elementen | wird bei jeder Zustandsänderung neu gebaut | reine Anzeige des Zustands (Sperrbildschirm) |
| `{ elemente, nachfuehren(zustand) }` | wird einmal gebaut, danach nur `nachfuehren` | Eingaben, Listen mit Scrollposition, geladene Daten |

- Neu gebaut wird auch eine bleibende Seite beim Wechsel der Adresse oder der Person. Was sie sich merkt, lebt in Variablen der Funktion und ist damit nach dem Abmelden weg.
- Netz-Angabe in der Kopfzeile und Hinweisband «Keine Verbindung» führt `app.js` selbst nach.
- `nachfuehren` ändert nur, was sich geändert hat: vorhandene Elemente anpassen, nicht ersetzen. `status` kann dort `null` sein.
- Daten beim Bauen laden, Elemente sofort zurückgeben und später füllen (Beispiel: `seiten/start.js`, `seiten/wlan.js`).
- Dialoge hängen am `body` und bleiben bei jedem Nachführen stehen.
- Eingabefelder: Bei `status.tastatur === false` `bildschirmtastatur(eingabe)` darunter zeigen.

## Abmelden und Ruhe

- «Abmelden» steht in der Kopfzeile, sobald sie eine Person bekommt. `POST /api/koffer/abmelden` beendet die Sitzung und löscht das Cookie.
- Nach 5 Minuten ohne Eingabe endet die Sitzung **im Server**. Die Oberfläche meldet Eingaben (Zeiger, Taste, Rad) höchstens einmal pro Sekunde mit `POST /api/koffer/aktiv`; das Abfragen verlängert nichts. Auch eine hängende Oberfläche hält also keine Sitzung offen.
- Nach 10 Minuten (`status.schwarzNach`) wird der Bildschirm schwarz. Antippen, Taste, Finger oder Sync-Taste wecken; zu sehen ist der Sperrbildschirm.
- Zum Testen unter `/sim` abkürzen (15 s und 30 s).

## Anmeldung und Rechte

Der Sensor wird so simuliert: `/sim` legt einen Finger für 5 Sekunden auf, `status.finger` meldet ihn, der Sperrbildschirm ruft `POST /api/koffer/finger` ohne Body auf. Die Antwort setzt das Sitzungs-Cookie.

| Recht | Wofür | Entwickler | Lagerleitung | Mitglied |
|---|---|---|---|---|
| `koffer.zugang` | anmelden, Startseite, Lager heute, Wissen, Karten, KI, Notfall ohne Blatt, Netz, Handys, Lager anzeigen | ja | ja | je Person |
| `gesundheit.lesen` | Notfallblatt, Medikamentenabgabe | ja | ja | je Person |
| `ecamp.aktualisieren` | Programm aktualisieren | ja | ja | nein |
| `finger.verwalten` | Fingerabdrücke im Lager | ja | ja | nein |
| `lager.zurueckgeben` | Lager zurückgeben | ja | ja | nein |
| `system.verwalten` | System anzeigen, neu starten | ja | ja | nein |
| `entwickler` | Lager verwerfen, Fingerabdrücke ohne Lager, Systemupdate, WLAN-Passwort, Entwicklermodus | ja | nein | nein |

Ohne geladenes Lager hat nur der Entwickler Rechte.

Ohne Anmeldung offen: Status, Finger, Herunterfahren und «WLAN verbinden» (`/api/netz`, `/api/netz/wlans`, `/api/netz/verbinden`). Ebenfalls offen ist Lager holen (`/api/lager-holen/*`), beginnen lässt es sich aber nur nach der Sync-Taste; `DELETE /api/lager` prüft den Finger auf dem Sensor. Von der Rückgabe sind Stand und «Später» offen (`/api/lager/zurueckgeben/lauf`, `/abbrechen`), beginnen braucht `lager.zurueckgeben`. Die Simulation kennt vier feste WLANs; das Passwort steht unter `/sim`.
