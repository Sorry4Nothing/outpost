# Outpost auf die Test-VM bringen

Ziel: Debian 13 mit Xfce (lightdm), darauf der Kiosk (cage + Chromium) mit dem Ersatz-Server auf `127.0.0.1`.

Stand: In einem Debian-13-Container mit systemd geprüft (Installation, Update, anderer Port, Neustart, Kiosk ohne echten Bildschirm). Auf der VM selbst ist das noch nicht gelaufen.

## 1. Paket bauen (auf dem Entwicklungsrechner)

```
npm ci
npm run paket
scp dist/outpost-paket.tar.gz <benutzer>@<vm>:
```

Das Paket enthält die Oberfläche, den Ersatz-Server, die Produktions-Abhängigkeiten (nur JavaScript) und die Skripte aus diesem Ordner.

## 2. Installieren (auf der VM)

Beim ersten Mal braucht die VM Internet (apt und Node von nodejs.org).

```
rm -rf ~/outpost-paket
tar -xzf ~/outpost-paket.tar.gz -C ~
sudo sh ~/outpost-paket/installieren.sh
sudo reboot
```

Ohne Startbild und GRUB (nur Server und Kiosk): `sudo OHNE_BOOT=1 sh ~/outpost-paket/installieren.sh`.

Anderer Port als 8080: `sudo PORT=8123 sh ~/outpost-paket/installieren.sh` (bei jedem Update wieder angeben).

Das Skript:

- installiert `cage`, `chromium`, `curl`, falls sie fehlen,
- lädt Node 24.23.0 von nodejs.org, prüft die SHA-256-Summe und legt es nach `/opt/outpost` (Debian 13 liefert nur Node 20; das System-Node bleibt unberührt),
- kopiert die Anwendung nach `/opt/outpost/app` (gehört `root`),
- richtet `outpost-server.service` (Benutzer `outpost-server` ohne Login) und `outpost-kiosk.service` (Benutzer `outpost`) ein,
- legt `kiosk-start.sh` nach `/opt/outpost`: Es skaliert die Oberfläche nach der Auflösung (unten),
- legt die Chromium-Richtlinien nach `/etc/chromium/policies/managed/outpost.json`,
- richtet Startbild und stillen Start ein (`boot-setup.sh`, unten).

Es lässt sich beliebig oft ausführen. Ein Update sind dieselben Befehle ohne `reboot`: Server und Kiosk starten selbst neu.

## 3. Was du danach sehen musst

Am Bildschirm der VM: den Sperrbildschirm mit «OUTPOST», Uhr, «Sommerlager 2027» und «Finger auflegen». Kein Desktop, keine Adresszeile.

Über SSH:

```
systemctl is-active outpost-server outpost-kiosk     # zweimal «active»
curl -s http://127.0.0.1:8080/api/koffer/status      # JSON mit "lager"
sudo journalctl -b -u outpost-server -u outpost-kiosk -n 50
```

## 4. Bedienen und simulieren

Tasten am Kiosk (auch über die Proxmox-Konsole):

| Tasten | Wirkung |
|---|---|
| Alt+Umschalt+1 bis 5 | Finger auflegen: Dachs (Entwickler), Fuchs (Lagerleitung), Specht (Lagersanität), Luchs, Biber (ohne Zugang) |
| Alt+Umschalt+0 | unbekannter Finger |
| Alt+Umschalt+S | Sync-Taste |
| Alt+Umschalt+N | Netz wechseln |
| Alt+Umschalt+F | API-Fehler an oder aus |
| Alt+Umschalt+P | Stecker einstecken (nach «Herunterfahren») |

Alle Schalter (Lager, Zeiten, Fehler der Module) stehen unter `/sim`. Der Server hört nur auf `127.0.0.1`; von deinem Rechner aus über einen SSH-Tunnel:

```
ssh -L 8080:127.0.0.1:8080 <benutzer>@<vm>
```

Dann im Browser `http://127.0.0.1:8080/sim`. «Herunterfahren» ist simuliert, die VM läuft weiter. Der Zustand liegt im Arbeitsspeicher: `sudo systemctl restart outpost-server` setzt alles zurück.

## 5. Zurück zum Desktop

```
sudo sh ~/outpost-paket/kiosk-zurueck.sh
sudo reboot
```

Das schaltet Kiosk und Server ab, entfernt die Chromium-Richtlinien (sonst dürfte auch das Chromium auf dem Desktop nur den Koffer öffnen) und aktiviert lightdm.

Ohne SSH und mit hängendem Kiosk: beim Start `Esc`, im GRUB-Menü `e`, an die Zeile mit `linux` das Wort `systemd.unit=multi-user.target` anhängen, mit Ctrl+X starten, anmelden und die zwei Befehle oben ausführen. Der Kiosk lässt absichtlich keinen Wechsel auf eine andere Konsole zu.

## Start bis Sperrbildschirm

Stecker rein, BIOS, Startanimation (auch während die Platte entsperrt wird), Sperrbildschirm. Kein Menü, kein Text, keine Anmeldung.

| Was | Wie |
|---|---|
| Startbild | Plymouth-Theme `plymouth/outpost`, im initramfs, mit `amdgpu` |
| Passphrase | Feld erscheint, wenn die Platte nach 8 s noch zu ist oder sobald man tippt. Es braucht eine Tastatur, Touch geht dort nicht |
| Ende der Animation | `outpost-ready.service` wartet höchstens 30 s auf `/api/koffer/status`, dann `plymouth quit --retain-splash` |
| Server antwortet nicht | Der Kiosk zeigt `fehler.html` und wechselt selbst zur Oberfläche |
| Herunterfahren, Neustart | Die Animation läuft rückwärts; das Ausschalten dauert dadurch 7 s länger |
| GRUB | Wartet 1 s unsichtbar, `Esc` zeigt das Menü |

Gesichert wird nach `/var/backups/outpost`, das alte Startabbild als `/boot/initrd.img-<Version>.vor-outpost`. Fehlt Clevis im neu gebauten Startabbild, stellt das Skript das alte wieder her und bricht ab. `kiosk-zurueck.sh` nimmt alles zurück (Plymouth selbst bleibt installiert).

**Startet das Gerät nicht mehr:** beim Start `Esc`, im Menü `e`, in der Zeile `initrd` an den Dateinamen `.vor-outpost` anhängen, mit Ctrl+X starten.

Prüfen, ohne etwas zu ändern: `sudo sh ~/outpost-paket/pruefen.sh`.

Stand: Skripte, Rückweg und Animation (mit Passphrase-Feld und Rückwärtslauf) in einem Debian-13-Container geprüft. Auf echter Hardware noch nicht.

**Mauszeiger:** Der Kiosk nimmt keine Maus an, darum steht kein Zeiger im Bild. Zum Testen mit Maus, bis die Datei wieder weg ist:

```
sudo touch /etc/outpost/maus-erlaubt   # zurück: sudo rm /etc/outpost/maus-erlaubt
sudo sh installieren.sh && sudo reboot
```

## Wissen: Wikipedia und Cevi-Wiki (Kiwix)

«Wissen → Wikipedia» und «Wissen → Cevi-Wiki» zeigen echte Artikel aus ZIM-Dateien. `kiwix-serve` liefert sie nur auf `127.0.0.1:8081` aus, der Ersatz-Server holt die Seiten dort und gibt der Oberfläche nur Text, Abschnitte und Links ins selbe Buch weiter (nie fremdes HTML, keine Skripte). Ohne `OUTPOST_KIWIX` bleibt es bei den Beispielartikeln (Simulation) beziehungsweise «Noch nicht angebunden» (Cevi OS eingetragen). Erste Hilfe, Medikamente, J+S und Unterlagen sind davon unabhängig.

`kiwix.sh` ist im Paket. Es installiert `kiwix-serve` 3.8.2 nach `/opt/outpost/kiwix-3.8.2` (statisches Programm von download.kiwix.org, SHA-256 gepinnt; das Paket von Debian 13 ist 3.7.0, ob es die neuen ZIM liest, ist nicht geprüft), legt den Benutzer `kiwix` ohne Login an, richtet `outpost-kiwix.service` ein (gehärtet, nur lesen, nur `127.0.0.1`) und trägt `OUTPOST_KIWIX`, `OUTPOST_KIWIX_WIKIPEDIA` und `OUTPOST_KIWIX_WIKI` in `/etc/outpost/server.env` ein (`root:root`, `600`). Die ZIM-Dateien liegen in `/opt/outpost/daten/zim` (gehört `root`, `755`/`644`; `/opt/outpost/daten` selbst gehört dem Dienst `outpost-server`) und überleben Updates von `installieren.sh`. Systemdateien, die das Skript ändert, sichert es vorher nach `/var/backups/outpost/*.vor-kiwix`. SSH, Plattenverschlüsselung und Startabbild fasst es nie an.

```
sudo sh ~/outpost-paket/kiwix.sh wikipedia                                  # lädt die deutsche Wikipedia, rund 45 GB
sudo sh ~/outpost-paket/kiwix.sh datei ~/ceviwiki_de_2026-12.zim            # bindet eine kopierte ZIM-Datei ein
sh ~/outpost-paket/kiwix.sh status
```

- `wikipedia` braucht Internet und Platz (es prüft vorher, ob der Platz reicht). Es lädt `wikipedia_de_all_maxi_2026-10.zim` (Stand 9.12.2026 die neuste Ausgabe mit Bildern; Bilder zeigt die Oberfläche noch nicht, mit `nopic` wären es 17 GB) mit Fortsetzung (`curl -C -`): Bricht die Verbindung ab, dieselbe Zeile nochmals ausführen. Danach prüft es die SHA-256-Summe, die Kiwix neben die Datei legt, und die ZIM-Kennung. Eine andere Ausgabe: `DATEI=wikipedia_de_all_nopic_2026-10.zim sudo -E sh kiwix.sh wikipedia` (Namen: https://download.kiwix.org/zim/wikipedia/). Die alte Ausgabe wird danach gelöscht (anders bei `update`, siehe «Daten beim Lager holen auffrischen»).
- `datei` nimmt Dateien von einem Stick oder per `scp`. Der Dateiname beginnt für die Wikipedia mit `wikipedia_`, sonst gilt sie als Cevi-Wiki; ausdrücklich: `kiwix.sh datei <Pfad> wiki|wikipedia`.
- `update`, `zurueck` und `aufraeumen`: siehe «Daten beim Lager holen auffrischen».
- Beides startet `outpost-kiwix` und `outpost-server` neu. Kiwix lässt sich von Hand prüfen: `curl -s 'http://127.0.0.1:8081/suggest?content=<ZIM-Name>&term=Pilz'`.

### Cevi-Wiki als ZIM bauen

Es gibt kein fertiges ZIM. Auf einem Rechner mit Internet und Docker baut `mwoffliner` es aus wiki.cevi.ch (MediaWiki 1.43; `--getCategories` nimmt die Kategorieseiten mit, aus ihnen baut der Server die Übersicht; `nopic`, weil die Oberfläche keine Bilder zeigt):

```
mkdir zim
docker run --rm -v "$PWD/zim:/out" ghcr.io/openzim/mwoffliner mwoffliner \
  --mwUrl=https://wiki.cevi.ch/ --mwActionApiPath=/api.php \
  --adminEmail=<deine-adresse> --outputDirectory=/out \
  --customZimName=ceviwiki --customZimFilename="ceviwiki_de_{period}.zim" \
  --customZimTitle="Cevi-Wiki" --customZimLanguage=deu \
  --getCategories --format=nopic --speed=0.3
scp zim/ceviwiki_de_*.zim <benutzer>@<Koffer-Adresse>:
```

`<deine-adresse>` steht im User-Agent der Anfragen an wiki.cevi.ch. `--speed=0.3` hält die Last auf dem Wiki klein. Der Befehl ist mit vier Seiten (`--pageList=Hauptseite,Maurerknoten,Mastwurf,Samariterknoten`) gelaufen und hat ein ZIM geliefert, das der Server liest; der Lauf über das ganze Wiki (rund 120 Artikel, dazu Kategorien und Hilfsseiten) ist nicht gemacht. Das Wiki ändert sich: für neue Inhalte neu bauen und mit `kiwix.sh datei` einspielen (die alte Datei wird ersetzt).

### Lizenzen

- **Wikipedia:** CC BY-SA 4.0. Jeder Artikel nennt unten Quelle, Lizenz und Ausgabe («Autorenliste in der Online-Version»), die Wikipedia-Startseite im Abschnitt «Lizenz» ausführlich, mit dem Hinweis, dass der Text für die Anzeige umgebaut ist. Bilder haben eigene Lizenzen und werden nicht gezeigt.
- **Cevi-Wiki:** Das Wiki nennt keine Lizenz (weder in der Fusszeile noch unter «Über CeviWiki» noch in `Special:Version`; mwoffliner schreibt «unbekannte Lizenz» ins ZIM). Die Oberfläche sagt das so und verweist auf die Versionsgeschichte als Autorenliste. **Vor dem Einsatz mit Cevi Schweiz klären, ob die Inhalte so weitergegeben werden dürfen.**

### Grenzen

Bilder, Tabellen der Wikipedia (Infoboxen, Navigationsleisten) und Einzelnachweise fehlen; Tabellen des Cevi-Wikis erscheinen als Absätze. Die Themen unter «Wikipedia» sind feste Titel (`kiwix-echt.ts`), die beim ersten Aufruf gegen das ZIM geprüft werden; was fehlt, fällt weg. `outpost-kiwix.service` (Härtung, Systemaufruf-Filter) ist auf dem Koffer noch nicht gelaufen: Ein Fehler steht dann in `journalctl -u outpost-kiwix`.

## Einstellungen

| Datei | Inhalt |
|---|---|
| `/etc/outpost/server.env` | optional: `OUTPOST_AIPS_BEDINGUNGEN=akzeptiert` (nur nach Lesen der Bedingungen, siehe «Daten beim Lager holen auffrischen»), `OUTPOST_KARTEN=/opt/outpost/daten/karte.mbtiles`, `OUTPOST_MEDIKAMENTE=/opt/outpost/daten/medikamente.db`, `OUTPOST_OLLAMA=http://127.0.0.1:11434`, `OUTPOST_OLLAMA_MODELL=…` (beides setzt `ollama.sh`, siehe «KI (Ollama)»); Ruhezeiten in Sekunden, 10 bis 3600: `OUTPOST_ABMELDEN_SEKUNDEN` (Standard 120), `OUTPOST_SCHWARZ_SEKUNDEN` (120), `OUTPOST_VERSCHIEBEN_SEKUNDEN` (60); Wissen (setzt `kiwix.sh`): `OUTPOST_KIWIX=http://127.0.0.1:8081`, `OUTPOST_KIWIX_WIKIPEDIA=<ZIM-Name>`, `OUTPOST_KIWIX_WIKI=<ZIM-Name>` |
| `/etc/outpost/kiosk.env` | `OUTPOST_CHROMIUM=…`, zusätzliche Chromium-Schalter; `OUTPOST_SKALIERUNG=…`, fester Faktor; `XKB_DEFAULT_LAYOUT=…`, Tastaturlayout (Standard `ch`, Schweiz; z. B. `us`, `de`). Wird nur beim ersten Mal angelegt |

Danach `sudo systemctl restart outpost-server outpost-kiosk`.

## Karte des Lagergebiets (swisstopo)

Im Echtbetrieb (Cevi OS eingetragen) zeigt «Karten» die Pixelkarte der swisstopo aus einer lokalen MBTiles-Datei, im Lager ganz ohne Internet. Die Kacheln holst du vorher, einmal je Lagerort:

```
sudo sh ~/outpost-paket/karten.sh "<Ort>" [Radius_km] [maxzoom]
sudo sh ~/outpost-paket/karten.sh "<Ort>" 10 16      # Standard: 20 x 20 km, Zoom 10 bis 16
```

- Das Skript sucht den Ort über die Ortssuche von geo.admin.ch (ein Aufruf), holt die Kacheln der Reihe nach (höchstens 5 pro Sekunde, kein paralleler Abruf) und schreibt `/opt/outpost/daten/karte.mbtiles` erst unter `.part`, dann umbenannt. Statt des Orts geht auch `"47.05,8.31"`.
- Vorab steht die Zahl der Kacheln mit geschätzter Grösse; 5 Sekunden Zeit zum Abbrechen (Strg+C). Standard: rund 3200 Kacheln, 80 MB, etwa 11 Minuten. Zoom 17 braucht rund das Vierfache. Mehr als 20 000 Kacheln lehnt das Skript ab.
- Bei zweimal 429 oder 403 oder fünf Fehlern hintereinander bricht es ab; die alte Karte bleibt. Wiederholt wird nichts im Sturm.
- Es trägt `OUTPOST_KARTEN=/opt/outpost/daten/karte.mbtiles` in `/etc/outpost/server.env` ein (vorher gesichert als `server.env.vor-karten-<Zeit>`, Datei `root:root`, `600`) und startet `outpost-server` neu. `/opt/outpost/daten` überlebt Updates.
- Frei geschaltet sind damit `/api/karten/tiles` und `/api/karten/gebiet`. Orte und Touren bleiben «Noch nicht angebunden»; die Karte zeigt das geholte Gebiet und «© swisstopo».
- Die Quellenangabe «© swisstopo» ist Pflicht (Nutzungsbedingungen der swisstopo). Die Bedingungen sagen nichts zur Offline-Speicherung von Kacheln; darum nur ein kleines Gebiet, gedrosselt und mit einem allgemeinen User-Agent ohne Personendaten.
- Prüfen: im Kiosk «Karten» öffnen. Die Kacheln liefert der Server nur an angemeldete Personen.

## Daten beim «Lager holen» auffrischen

Im Echtbetrieb erneuert der Koffer beim «Lager holen» selbst, was er kann, statt dass du Skripte von Hand startest. Nach den Mitgliedern und Rollen laufen drei Schritte im Hintergrund (das Lager ist dabei schon geladen). Jeder endet für sich als **fertig**, **übersprungen** (mit Grund) oder **fehlgeschlagen**; ein Fehler bricht das Lager nicht ab und steht danach in den Hinweisen. Bei einem Fehler bleiben die vorhandenen Daten unverändert. Die Skripte `karten.sh`, `medikamente.sh` und `kiwix.sh` bleiben der Weg von Hand.

| Schritt | Was der Server tut | Übersprungen, wenn |
|---|---|---|
| Karte | Sucht den Lagerort (aus Cevi OS) bei geo.admin.ch und holt die Kacheln wie `karten.sh` (Radius 10 km, Zoom 10 bis 16, höchstens 5 Abrufe pro Sekunde, rund 3200 Kacheln, etwa 15 Minuten) | der Lagerort in Cevi OS fehlt («Lagerort fehlt in Cevi OS»), oder die vorhandene Karte deckt das Gebiet schon (Mittelpunkt innerhalb von rund 1,5 km, Zoom 10 bis 16) |
| Medikamente | Lädt OGD (frei) und AIPS und baut `/opt/outpost/daten/medikamente.db` neu auf (10 bis 15 Minuten), erst fertig, dann umbenannt | die Datenbank jünger als 30 Tage ist («aktuell»), oder die AIPS-Bedingungen nicht bestätigt sind |
| Wikipedia | Liest einmal das Verzeichnis https://download.kiwix.org/zim/wikipedia/ und zeigt, ob es eine neuere Ausgabe der eingebundenen Datei gibt («Stand Oktober 2026, neuere Ausgabe vom Dezember 2026 verfügbar»). Die Datei lädt der Server **nie** selbst (45 GB): das macht `kiwix.sh update` | Wikipedia nicht eingerichtet ist |

Der Ablauf dauert also bis zu rund 20 Minuten; der Koffer bleibt dabei eingeschaltet und am Netz. Abbrechen lässt die übrigen Inhalte auf dem alten Stand.

### AIPS-Bedingungen bestätigen (nur du, von Hand)

Die AIPS-Datei von Swissmedic (download.swissmedicinfo.ch) gibt es nur, wenn ein Mensch die Nutzungsbedingungen bestätigt. Der Server tut das nie von sich aus. Lies die Bedingungen (https://www.refdata.ch/de/terms-of-use-aips-sai und die «Nutzungsbestimmungen» auf der Seite von Swissmedic). Bist du einverstanden, trägst **du** in `/etc/outpost/server.env` ein:

```
OUTPOST_AIPS_BEDINGUNGEN=akzeptiert
```

Danach `sudo systemctl restart outpost-server`. Ohne diese Zeile zeigt «Lager holen» bei den Medikamenten «übersprungen: AIPS-Bedingungen nicht bestätigt, Datei von Hand einspielen mit medikamente.sh». Der Ablauf bei Swissmedic (Seite öffnen, Bedingungen bestätigen, Download bestätigen) ist dem Downloader des Ruby-Pakets oddb2xml nachgebaut und nur mit einem Stub geprüft, **nie gegen die echte Seite**. Ändert Swissmedic die Seite, scheitert der Schritt mit einer Meldung und die alte Datenbank bleibt.

### Rechte

- `outpost-server.service` hat `ReadWritePaths=-/opt/outpost/daten` (sonst bleibt alles wie vorher: `ProtectSystem=strict`, `UMask=0077`). `installieren.sh` legt den Ordner an (`outpost-server:outpost-server`, `755`); die Dateien darin setzt der Server nach dem Umbenennen auf `644`, damit Kiwix, Ollama und der Dienst sie lesen. `karten.sh`, `medikamente.sh` und `kiwix.sh` lassen den Ordner dem Dienst; `zim/` bleibt `root`.
- Ins Internet darf der Dienst nur, wenn Cevi OS eingetragen ist (`installieren.sh` legt dann `IPAddressAllow=any` als Drop-in an, siehe «Personen aus Cevi OS»). Ohne Cevi OS gibt es das Auffrischen nicht.
- Es läuft nur im Ablauf «Lager holen» (also ohne vorher geladenes Lager) und höchstens einmal gleichzeitig.
- Nach einer neuen Datei öffnet der Server Karte und Datenbank selbst neu, ein Neustart ist nicht nötig.

### Wikipedia aktualisieren (von Hand, nie im Lager)

```
sudo sh ~/outpost-paket/kiwix.sh update          # lädt die neue Ausgabe neben die alte, prüft die Summe, schaltet erst dann um
sudo sh ~/outpost-paket/kiwix.sh zurueck         # wieder die vorherige Ausgabe
sudo sh ~/outpost-paket/kiwix.sh aufraeumen      # löscht die aufbewahrten alten Ausgaben, nur auf diesen Befehl
```

`update` bricht ab, solange ein Lager geladen ist (liest `/api/koffer/status`); mit `--trotzdem` geht es doch. Die alte Datei liegt danach in `/opt/outpost/daten/zim/alt`, Platz für beide Ausgaben (rund 90 GB) muss da sein. `update`, `zurueck` und `aufraeumen` fassen nur Kiwix, `/opt/outpost/daten` und die Zeilen `OUTPOST_KIWIX*` in `server.env` an (vorher gesichert als `server.env.vor-update-<Zeit>`).

## Fingerabdrucksensor

Waveshare UART Fingerprint Sensor (D) an einem Raspberry Pi Pico H, 19200 Baud:

| Sensor | Pico H |
|---|---|
| VIN | 3V3 OUT (Pin 36) |
| GND | GND (Pin 38) |
| RX | GP0 (Pin 1) |
| TX | GP1 (Pin 2) |
| RST | GP2 (Pin 4) |
| WAKE | GP3 (Pin 5) |

Sync-Taste (RGB, gemeinsame Kathode) am selben Pico:

| Taste | Pico H |
|---|---|
| C− (LED gemeinsam) | GND (Pin 23) |
| R, G, B | GP16, GP17, GP18 (Pin 21, 22, 24) |
| Schalter | GP15 (Pin 20) und GND (Pin 18) |

LED: grün bereit, blau blinkend Lager holen oder Rückgabe läuft, rot dunkel gesperrt (Lager geladen), rot blinkend Fehler, aus ohne Server. Prüfen mit `sudo sh sensor.sh taste`.

`installieren.sh` bespielt den Pico, wenn er steckt (neuer Pico: BOOTSEL gedrückt einstecken), auch einzeln mit `sudo sh pico-flashen.sh`. Der Server findet ihn als `/dev/outpost-sensor`; ohne Pico läuft die Simulation.

Beides zeigt die Anleitung auf dem Bildschirm des Koffers:

```
sudo sh sensor.sh erstfinger Dachs   # erster Finger einer Entwicklerperson
sudo sh sensor.sh probe              # Sensor prüfen
sudo sh sensor.sh taste              # Sync-Taste und LED prüfen
```

Mit Beispieldaten ist «Dachs» die Entwicklerperson, mit Cevi OS dein Ceviname. Weitere Finger erfasst und löschst du danach unter «Einstellungen».

## Medikamente (Swissmedic)

Die Medikamentensuche braucht eine Datenbank, die du einmal aufbaust und bei Bedarf erneuerst. Ohne sie antwortet «Wissen > Medikamente» mit «Noch nicht angebunden» (Erste Hilfe geht ohne).

1. AIPS-Datei von refdata.ch (Bereich AIPS, «AIPS-Download», Zip oder XML) auf den Koffer kopieren. Sie steht nicht im Repo und nicht im Paket.
2. Auf dem Koffer:

```
sudo sh ~/outpost-paket/medikamente.sh ~/AipsDownload_<Datum>.zip
```

Das Skript lädt die OGD-Daten (Rezeptfreiheit, Wirkstoffe) selbst von Swissmedic, holt für jedes rezeptfreie Arzneimittel die deutsche Patienten- und Fachinformation (höchstens 5 Abrufe pro Sekunde, rund 10 bis 15 Minuten), schreibt `/opt/outpost/daten/medikamente.db` (gehört `root`, für alle lesbar) und startet den Server neu. Bricht es ab, startest du es nochmals: Bereits geholte Dokumente bleiben erhalten. Die alte Datenbank liegt danach als `/var/backups/outpost/medikamente.db.alt`.

Nur zum Probieren: `sudo AUSWAHL=dafalgan,ibuprofen sh medikamente.sh <Pfad>` (höchstens `MAX=20` Einträge). Dann enthält die Datenbank nur diese.

- Aufgenommen wird, was Swissmedic (OGD) als Humanarzneimittel mit Abgabekategorie **D** (nach Fachberatung) oder **E** (ohne Fachberatung) führt. Hat eine zugelassene Packung eine andere Kategorie (A, B, B/D), fehlt das ganze Arzneimittel.
- Die Texte stammen unverändert aus AIPS (Quelle und Stand stehen in der Oberfläche); der Wirkstoff aus den OGD-Deklarationen in der lateinischen Bezeichnung von Swissmedic.
- Eine andere Datei: `OUTPOST_MEDIKAMENTE=/Pfad/medikamente.db` in `/etc/outpost/server.env`.

## Personen aus Cevi OS

Personen und Fingerabdrücke liegen in `/var/lib/outpost` und bleiben bei Updates und Neustarts.

In `/etc/outpost/server.env`, nur direkt auf dem Gerät eintragen:

```
OUTPOST_CEVI_URL=https://cevi.example.invalid
OUTPOST_CEVI_SCHLUESSEL=…
```

Danach `sudo sh installieren.sh`: Das gibt dem Server den Weg ins Netz. Er gleicht bei jedem Start ab, sobald die Sync-Taste verdrahtet ist auch bei jedem Druck.

Sobald beides eingetragen ist, gibt es keine Simulation mehr, also auch keine simulierten Finger. **Ohne Fingerabdrucksensor kann sich dann niemand anmelden.**

## KI (Ollama)

Ohne Ollama bleibt die KI-Seite im Echtbetrieb bei «Noch nicht angebunden». Einmalig, mit Internet auf dem Koffer:

```
sudo sh ollama.sh                # Standardmodell qwen3:30b-a3b-instruct-2507-q4_K_M (rund 19 GB, braucht rund 20 GB Arbeitsspeicher)
sudo sh ollama.sh qwen3:4b       # kleiner (rund 2,5 GB), schneller, schwächer
```

Das Skript lädt Ollama in einer festen Version mit Prüfsumme nach `/opt/outpost/ollama`, legt den Benutzer `ollama` und den gehärteten Dienst `ollama.service` an und zieht das Modell. Ins Internet darf der Dienst nur dabei, danach nur noch `localhost`. Modelle liegen unter `/opt/outpost/daten/ollama`, auf der verschlüsselten Platte. Es trägt `OUTPOST_OLLAMA` und `OUTPOST_OLLAMA_MODELL` in `/etc/outpost/server.env` ein (die Datei vorher als `server.env.vor-ollama` gesichert), lädt das Modell in den Arbeitsspeicher, startet den Server neu und stellt zum Schluss eine Probefrage mit Tempo. SSH, Plattenverschlüsselung und Startabbild fasst es nicht an.

Die KI kennt die Lagerdaten, soweit die fragende Person sie in den Bildschirmen sehen darf. Der Server prüft die Rechte und stellt vor jedem Aufruf einen knappen Kontext zusammen (Übersicht des Lagers, bei Bedarf Programm, Personen und Rollen, Notfalladresse, Treffer aus Wissen, Erster Hilfe und Medikamenten). Was die Person nicht sehen darf, steht nie im Auftrag an Ollama. Gesundheitsangaben gibt es nur mit «gesundheit.lesen», für eine genannte Person, und der Zugriff wird wie beim Notfallblatt protokolliert. Im Echtbetrieb fehlt, was noch nicht angebunden ist (Programm, Gesundheitsangaben, Unterlagen); die KI sagt das, statt zu raten. Antworten sind auf drei Sätze und 220 Token begrenzt.

Tempo messen: Der Server schreibt je Frage eine Zeile ohne Frage- und Antworttext ins Journal: `journalctl -u outpost-server | grep 'KI:'`, zum Beispiel `KI: fertig kontext=95ms erstesWort=4210ms gesamt=9320ms laden=0ms prompt=412tok/5490ms ausgabe=64tok/4800ms quellen=2`. `laden` über einigen Hundert ms heisst, dass das Modell neu geladen wurde; `prompt` ist die Auswertung des Auftrags (rund 75 Token pro Sekunde), `ausgabe` das Schreiben (rund 13 Token pro Sekunde).
Prüfen: `systemctl status ollama`, `curl -s http://127.0.0.1:11434/api/version`, `/opt/outpost/ollama/bin/ollama ps` (das Modell steht geladen). Zurück: die zwei `OUTPOST_OLLAMA`-Zeilen aus `server.env` löschen und `sudo systemctl restart outpost-server`; `sudo systemctl disable --now ollama` gibt den Arbeitsspeicher frei.

## Bildschirm und Skalierung

Die Oberfläche ist für 1440×900 CSS-Pixel gebaut und braucht kein Scrollen. Der Kiosk rechnet den Faktor beim Start aus der Auflösung: kleinerer Wert aus Breite/1440 und Höhe/900.

| Auflösung | Faktor | Oberfläche | Knopf von 56 px wird |
|---|---|---|---|
| 2880×1800 (OLED) | 2 | 1440×900 | 112 Bildpunkte |
| 1920×1080 | 1.2 | 1600×900 | 67 |
| 1440×900 | 1 | 1440×900 | 56 |
| 1280×800 | 0.8888 | 1440×900 | 50 |
| 1024×768 | 0.7111 | 1440×1080 | 40 |

Unter 1440×900 sind Touch-Ziele und Schrift also kleiner als vorgesehen. Das ist nur für die Test-VM gedacht, nicht für den Koffer.

```
sudo journalctl -b -u outpost-kiosk | grep Skalierung      # gewählter Faktor
sh /opt/outpost/kiosk-start.sh --faktor                    # was die Auflösung ergibt
```

- Fester Faktor: `OUTPOST_SKALIERUNG=1` in `/etc/outpost/kiosk.env`.
- Ändert sich die Auflösung im Betrieb, startet Chromium nach spätestens 5 Sekunden mit dem neuen Faktor. Man muss sich neu anmelden.
- Stand früher `--force-device-scale-factor=…` in `OUTPOST_CHROMIUM`, den Schalter entfernen: Unter Wayland ändert er die Grösse der Oberfläche nicht.

## Test-VM: Ruckeln und Pixelfehler

Ohne Grafikkarte zeichnet der Prozessor der VM jedes Bild, und die Proxmox-Konsole (noVNC) überträgt es in Kacheln. Grosse Änderungen können dort stückweise erscheinen. Das hilft, nach Wirkung geordnet (nicht auf eurer VM gemessen):

1. **Anzeige:** In Proxmox unter Hardware → Display «VirtIO-GPU» statt «Default». Mit passender Hardware am Proxmox-Rechner «VirGL GPU»: Dann rechnet dessen Grafikkarte.
2. **Auflösung 1440×900** in der VM, dann muss nichts umgerechnet werden. Zum Beispiel `video=Virtual-1:1440x900` an `GRUB_CMDLINE_LINUX_DEFAULT` in `/etc/default/grub`, danach `sudo update-grub` und neu starten. Den Namen des Anschlusses zeigt `ls /sys/class/drm`.
3. **Prozessor:** Typ «host» statt «kvm64», mindestens 4 Kerne.
4. **Arbeitsspeicher:** mindestens 4 GB.
5. **Konsole:** SPICE (virt-viewer) überträgt flüssiger als noVNC.
6. **Bewegung ausschalten**, falls Übergänge stocken: in `/etc/outpost/kiosk.env` den Schalter anhängen, dann `sudo systemctl restart outpost-kiosk`.

```
OUTPOST_CHROMIUM=--enable-unsafe-swiftshader --force-prefers-reduced-motion
```

Die Karte ist ohne Grafikkarte immer träge: WebGL läuft dann ganz auf dem Prozessor.

## Offen

- **Karte (WebGL) in der VM:** Ohne Grafikkarte zeichnet Chromium WebGL nur mit `--enable-unsafe-swiftshader`. Das Skript setzt den Schalter, wenn es eine VM erkennt; auf echter Hardware nicht. Auf der VM prüfen: «Karten» zeigt die Beispielkarte.
- **Karte (swisstopo):** Das Skript ist mit einem Abrufstub und einer echten Probekachel geprüft, aber nicht auf dem Koffer. Dort einmal `karten.sh` mit einem kleinen Radius (2 km) laufen lassen und «Karten» öffnen.
- **Skalierung:** Mit cage und Chromium im Debian-13-Container geprüft, auf der VM und dem OLED noch nicht.
- **Touch:** Die VM hat keinen Touchbildschirm. Touch ist nur nachgestellt geprüft.
- **Router-API, BIOS «Start bei Strom», KI-Tempo:** erst mit der Hardware. `ollama.sh` gibt das Tempo bei der Probefrage aus.
- **Updates des Betriebssystems:** Die Richtlinien schalten nur die Prüfungen von Chromium ab. Die apt-Timer von Debian bleiben wie sie sind.
