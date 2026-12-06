# Oberfläche

## Starten

```
npm ci
npm start        # oder: npm run dev (startet bei Änderungen neu)
```

- Oberfläche: http://127.0.0.1:8080/ (anderer Port: `PORT`)
- Simulation: http://127.0.0.1:8080/sim (Finger, Sync-Taste, Netz, Lager, Fehler, Strom)
- Komponenten: http://127.0.0.1:8080/sim/muster.html

Prüfen: `npm run lint`, `npm run typecheck`, `npm test`.

Unter Windows scheitert Vitest, wenn der Pfad mit kleinem Laufwerksbuchstaben beginnt (`f:\`). Dann zuerst `cd F:\...` mit grossem Buchstaben.

## Aufbau

| Ort | Inhalt |
|---|---|
| `apps/ui/css/tokens.css` | Farben, Schriften, Radien |
| `apps/ui/css/basis.css` | Gestaltung der Komponenten und Seiten |
| `apps/ui/js/komponenten.js` | Kopfzeile, Knopf, Kachel, Listenzeile, Chip, Textfeld, Suchfeld, Dialog, Hinweisband, Leer- und Fehlerzustand, Fortschrittsliste |
| `apps/ui/js/seiten/` | Eine Datei je Bildschirm |
| `apps/ui/js/router.js`, `zustand.js`, `api.js` | Seitenwechsel, Zustand vom Server, Aufrufe |
| `apps/ui/js/rechte.js` | `darf(person, recht)` für die Anzeige |
| `apps/ersatz-server/src/rechte.ts` | Rechte, Rollen und die Prüfung `verlangt(sim, recht)` |
| `apps/ui/symbole.svg` | Zeichen und Symbole aus den Entwürfen |
| `apps/ersatz-server/` | Ersatz-Server und Simulation |
| `openapi.yaml` | Vertrag; `vertrag.test.ts` hält Datei und Server gleich |

## Regeln

- Kein Build, keine CDNs, keine externen Schriften, keine Telemetrie.
- CSP ohne Inline-Skripte und `style`-Attribute; Elemente entstehen über `dom.js`, nie über `innerHTML`.
- Fehlt ein Recht, fehlt der Knopf. `rechte.js` steuert nur die Anzeige, der Server setzt durch.
- Neue Route: zuerst in `openapi.yaml` mit `x-recht`, im Server mit `verlangt(sim, "<recht>")`.
- Neue Seite: in `app.js` eintragen. Ohne Anmeldung ist sie nur erreichbar, wenn sie in `OFFEN` steht.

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
