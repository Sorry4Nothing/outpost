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

## Einstellungen

| Datei | Inhalt |
|---|---|
| `/etc/outpost/server.env` | optional: `OUTPOST_KARTEN=/opt/outpost/daten/karte.mbtiles`, `OUTPOST_OLLAMA=http://127.0.0.1:11434`, `OUTPOST_OLLAMA_MODELL=…` |
| `/etc/outpost/kiosk.env` | `OUTPOST_CHROMIUM=…`, zusätzliche Chromium-Schalter; `OUTPOST_SKALIERUNG=…`, fester Faktor. Wird nur beim ersten Mal angelegt |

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

`installieren.sh` bespielt den Pico, wenn er steckt (neuer Pico: BOOTSEL gedrückt einstecken), auch einzeln mit `sudo sh pico-flashen.sh`. Der Server findet ihn als `/dev/outpost-sensor`; ohne Pico läuft die Simulation.

Beides zeigt die Anleitung auf dem Bildschirm des Koffers:

```
sudo sh sensor.sh erstfinger Dachs   # erster Finger einer Entwicklerperson
sudo sh sensor.sh probe              # Sensor prüfen
```

Mit Beispieldaten ist «Dachs» die Entwicklerperson, mit Cevi OS dein Ceviname. Weitere Finger erfasst und löschst du danach unter «Einstellungen».

## Personen aus Cevi OS

Personen und Fingerabdrücke liegen in `/var/lib/outpost` und bleiben bei Updates und Neustarts.

In `/etc/outpost/server.env`, nur direkt auf dem Gerät eintragen:

```
OUTPOST_CEVI_URL=https://cevi.example.invalid
OUTPOST_CEVI_SCHLUESSEL=…
```

Danach `sudo sh installieren.sh`: Das gibt dem Server den Weg ins Netz. Er gleicht bei jedem Start ab, sobald die Sync-Taste verdrahtet ist auch bei jedem Druck.

Sobald beides eingetragen ist, gibt es keine Simulation mehr, also auch keine simulierten Finger. **Ohne Fingerabdrucksensor kann sich dann niemand anmelden.**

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
- **Router-API, BIOS «Start bei Strom», KI-Tempo:** erst mit der Hardware.
- **Updates des Betriebssystems:** Die Richtlinien schalten nur die Prüfungen von Chromium ab. Die apt-Timer von Debian bleiben wie sie sind.
