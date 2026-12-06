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
| `apps/ui/js/rechte.js` | Tabelle Recht → Rollen |
| `apps/ui/symbole.svg` | Zeichen und Symbole aus den Entwürfen |
| `apps/ersatz-server/` | Ersatz-Server und Simulation |
| `openapi.yaml` | Vertrag; `vertrag.test.ts` hält Datei und Server gleich |

## Regeln

- Kein Build, keine CDNs, keine externen Schriften, keine Telemetrie.
- CSP ohne Inline-Skripte und `style`-Attribute; Elemente entstehen über `dom.js`, nie über `innerHTML`.
- Fehlt ein Recht, fehlt der Knopf. `rechte.js` steuert nur die Anzeige, der Server setzt durch.
- Neue Route: zuerst in `openapi.yaml` mit `x-recht`.
