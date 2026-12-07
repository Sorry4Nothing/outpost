# Abnahme der 49 Bildschirme

Geprüft am Ersatz-Server unter Windows mit Chromium (Playwright), 1440×900, Bedienung mit nachgestelltem Touch, Tastatur zusätzlich je Bildschirm. Nicht in der Test-VM, nicht am echten Touchbildschirm, kein Screenreader.

Ergebnis: **erreicht** heisst Aufbau, Texte und Ablauf wie im Entwurf (Beispieldaten dürfen abweichen). **abweichend** nennt, was anders ist. **fehlt** hiesse nicht erreichbar.

| Stand | Anzahl |
|---|---|
| erreicht | 40 |
| abweichend | 9 |
| fehlt | 0 |

Personen: Dachs (Entwickler), Fuchs (Lagerleitung), Specht (Lagersanität, mit Gesundheitszugriff), Luchs (nur Zugang), Biber (ohne Zugang). «Sim» meint die Schalter unter `/sim`. Ausgangslage: Lager geladen, kein Netz.

## Ohne Anmeldung

| Nr. | Titel | So erreichbar | Ergebnis |
|---|---|---|---|
| 01 | Sperrbildschirm | Start | erreicht |
| 02 | Nicht erkannt | Sim: unbekannter Finger | **abweichend**: Uhr, Lager und Fusszeile bleiben stehen, nur die rechte Karte wechselt |
| 03 | Kein Zugang | Sim: Finger Biber | **abweichend**: wie 02 |
| 04 | WLAN verbinden | «WLAN verbinden», Netz wählen; Sim «Ohne Tastatur» zeigt die Bildschirmtastatur | erreicht |
| 05 | Lager holen, kein Internet | Sim: Ohne Lager, Sync-Taste | erreicht |
| 06 | Lager holen, Auswahl | wie 05, dann Netz WLAN | erreicht (Auswahlpunkt statt Häkchen) |
| 07 | Lager holen, kein Lager | Sim «Keine Lager freigegeben» | erreicht |
| 08 | eCamp-Anmeldung | in 06 «Sommerlager 2027 holen» | erreicht (Platzhalter mit Knopf «Anmeldung nachstellen») |
| 09 | eCamp fehlgeschlagen | Sim «eCamp schlägt fehl» | erreicht |
| 10 | Lager wird geholt | nach der Anmeldung in 08 | erreicht |
| 11 | Lager holen abgebrochen | Sim «Verbindung bricht bei Wikipedia ab» | erreicht |
| 12 | Lager geholt | Ablauf zu Ende | erreicht |
| 13 | Lager geholt mit Hinweis | Sim «Tour nicht öffentlich» | erreicht |
| 14 | Sync-Taste gesperrt | Sync-Taste mit geladenem Lager | erreicht |
| 15 | Herunterfahren | «Herunterfahren» auf dem Sperrbildschirm | erreicht |

## Startseite, Lager heute, Notfall

| Nr. | Titel | So erreichbar | Ergebnis |
|---|---|---|---|
| 16 | Startseite | Fuchs; Sim «Uhrzeit 10:00» | **abweichend**: Programmzeilen nennen den Ort statt Dienste, «Zuletzt: …» erst nach dem ersten Nachschlagen. Der 5.7.2027 ist ein Montag (Entwurf: Mittwoch) |
| 17 | Lager heute | Kachel «Lager heute» | erreicht (alle zehn Tage als Knöpfe) |
| 18 | Programmpunkt | in 17 antippen | erreicht |
| 19 | Notfall ohne Gesundheitszugriff | Luchs, Kachel «Notfall» | erreicht (Kopfzeile zusätzlich mit Netz und «Abmelden») |
| 20 | Notfall mit Gesundheitszugriff | Specht, Name suchen | erreicht (Kopfzeile wie 19) |
| 21 | Notfallblatt offen | Treffer antippen | erreicht |

## Wissen

| Nr. | Titel | So erreichbar | Ergebnis |
|---|---|---|---|
| 22 | Wissen | Kachel «Wissen» | erreicht |
| 23 | Erste Hilfe, Übersicht | «Erste Hilfe» | erreicht |
| 24 | Starke Blutung | Eintrag antippen | **abweichend**: Platzhalter statt Anleitung (so vorgegeben, Texte folgen) |
| 25 | Medikamente | Specht, «Medikamente» | erreicht (erfundene Namen; Listen füllen sich durch Nachschlagen und Abgeben) |
| 26 | Medikament, Detail | Suchen, Treffer antippen | erreicht (Beispieltexte) |
| 27 | Abgabe eintragen | «Abgabe eintragen» | **abweichend**: Person als Auswahlfeld des Browsers, Hintergrund deckend statt abgedunkelt |
| 28 | Cevi-Wiki, Kategorien | «Cevi-Wiki» | erreicht (leere Unterkategorien ausgeblendet) |
| 29 | Cevi-Wiki, Artikel | Knoten, Maurerknoten | erreicht (Beispieltexte) |
| 30 | J+S und Sicherheit | «J+S und Sicherheit» | **abweichend**: Berg, Wasser und Winter öffnen das Dokument, zeigen aber keinen Pfeil |
| 31 | J+S, Dokument | Dokument antippen | erreicht (öffnet auf Seite 1, Beispielseiten statt PDF) |
| 32 | Unterlagen zum Lager | «Unterlagen zum Lager» | erreicht |
| 33 | Wikipedia, Start | «Wikipedia» | erreicht |
| 34 | Wikipedia, Artikel | Pilze, Fliegenpilz | erreicht (Beispieltexte) |

## Karten und KI

| Nr. | Titel | So erreichbar | Ergebnis |
|---|---|---|---|
| 35 | Karten, Übersicht | Kachel «Karten» | erreicht (Beispielkacheln, keine swisstopo-Karte; keine Tour vorgewählt) |
| 36 | Karten, Tour | Tour antippen | erreicht |
| 37 | KI | Kachel «KI», Frage stellen | erreicht (Beispielantworten, Verlauf leer bis zur ersten Frage) |

## Einstellungen, Rückgabe, System

| Nr. | Titel | So erreichbar | Ergebnis |
|---|---|---|---|
| 38 | Netz | Fuchs, «Einstellungen» | erreicht |
| 39 | Fingerabdrücke | «Fingerabdrücke» | erreicht |
| 40 | Fingerabdrücke ohne Lager | Sim: Ohne Lager, Netz Kabel; Dachs | erreicht |
| 41 | Fingerabdruck erfassen | «Erfassen», Finger zweimal auflegen | erreicht |
| 42 | Verbundene Handys | «Verbundene Handys» | erreicht |
| 43 | Lager | «Lager» | erreicht |
| 44 | Lager zurückgeben | Netz Kabel, «Lager zurückgeben» | **abweichend**: warnt zusätzlich vor nicht abgeglichenen Handys, Knopf ohne Symbol |
| 45 | Rückgabe läuft | bestätigen | erreicht |
| 46 | Rückgabe fertig | Ablauf zu Ende | erreicht |
| 47 | Rückgabe unterbrochen | während 45: Netz «Kein Netz» | **abweichend**: kein «Jetzt erneut versuchen» (der Bildschirm besteht nur ohne Netz, mit Netz beginnt der Koffer selbst), zusätzlicher Satz zum neuen Versuch |
| 48 | System | Dachs, «System» | erreicht |
| 49 | Entwicklermodus bestätigen | «Entwicklermodus» | **abweichend**: Hintergrund deckend statt abgedunkelt |

## Rollen und Rechte

| | Dachs | Fuchs | Specht | Luchs |
|---|---|---|---|---|
| «Aktualisieren» in Lager heute | ja | ja | nein | nein |
| Notfallblatt suchen | ja | ja | ja | nein |
| «Abgabe eintragen» | ja | ja | ja | nein |
| Budget und Mietvertrag in den Unterlagen | ja | ja | nein | nein |
| Einstellungen: Fingerabdrücke, System | ja | ja | nein | nein |
| «Lager zurückgeben» | ja | ja | nein | nein |
| Systemupdate, WLAN-Passwort, Entwicklermodus | ja | nein | nein | nein |

- Biber: «Kein Zugang». Ohne Lager erhalten auch Fuchs und Specht «Kein Zugang».
- Eine direkte Adresse ohne Recht (`#/einstellungen/system` als Luchs) zeigt den ersten erlaubten Abschnitt.
- Der Server antwortet ohne Recht mit 403 (Stichproben im Browser; alle Routen im Vertragstest).
- Systemupdate mit geladenem Lager ist ausgegraut und nennt den Grund.

## Fehlerfälle

- Alle Datenrouten mit 500: Jede Seite mit Daten nennt den Fehler. Startseite und Wissen-Übersicht bleiben bedienbar, Notfall behält Nummern und Ablauf.
- Sim «API-Fehler an»: Band «Keine Verbindung zum Koffer», Sperrbildschirm; nach dem Ausschalten verschwindet das Band.
- Keine CSP-Verstösse und keine Anfragen nach ausserhalb von `127.0.0.1` in allen Läufen. In der Konsole nur erwartete 4xx und die absichtlich ausgelösten 500.

## Leerlauf

Mit abgekürzten Zeiten (Sim «Kurz: 15 s und 30 s»). Die echten 5 und 10 Minuten sind nicht abgewartet.

- Abgemeldet nach 16 s, offenes Notfallblatt geschlossen und nicht mehr im Dokument.
- Schwarz nach 33 s. Antippen, Taste und Finger wecken; die Taste löst darunter nichts aus.

## Barrierefreiheit

| Prüfpunkt | Wie | Ergebnis |
|---|---|---|
| Textkontrast 4,5:1 (gross 3:1) | je Bildschirm berechnet, ohne Karte und ausgegraute Elemente | erfüllt. Platzhaltertext der Suchfelder lag bei rund 3,8:1 und ist behoben |
| Zielgrösse 56 px | alle Knöpfe und Felder je Bildschirm gemessen | erfüllt, ausser Links im Fliesstext (34, 25 px hoch; bei WCAG 2.5.8 ausgenommen). Die Einträge des Auswahlfelds in 27 sind nicht gemessen |
| Tastatur | je Bildschirm mit Tab alle Elemente angesprungen; ein Weg ganz ohne Zeiger | erfüllt |
| Sichtbarer Fokus | je angesprungenem Element | erfüllt; Eingabefelder zeigen ihn als orangen Rahmen |
| Dialoge | Escape in 21, 49, Passwort, Neustart, Herunterfahren | schliessen, Fokus zurück auf den Auslöser. Neustart legte den Fokus auf die Aktion statt auf «Abbrechen», behoben |
| Namen für Screenreader | Accessibility-Baum je Bildschirm | keine Schaltfläche, kein Feld, kein Dialog ohne Namen; je Bildschirm eine Überschrift der Stufe 1 |
| Querscrollen, 1280×720 | sieben Seiten | kein Querscrollen, alle Knöpfe erreichbar |
| Nie rollen, 1440×900 | `npm run bildschirme` | nachgetragen nach der Abnahme: nichts rollt oder ist abgeschnitten; Längeres wird mit Knöpfen geblättert. Kleinere Auflösungen gleicht der Kiosk mit der Skalierung aus (`deploy/README.md`) |

Nicht geprüft: Vorlesen mit einem Screenreader, echter Touchbildschirm, Kontrast von Rahmen und Symbolen (1.4.11) über die Messungen der früheren Pull Requests hinaus, Textabstände und Vergrösserung.
