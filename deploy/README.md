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

Anderer Port als 8080: `sudo PORT=8123 sh ~/outpost-paket/installieren.sh` (bei jedem Update wieder angeben).

Das Skript:

- installiert `cage`, `chromium`, `curl`, falls sie fehlen,
- lädt Node 24.23.0 von nodejs.org, prüft die SHA-256-Summe und legt es nach `/opt/outpost` (Debian 13 liefert nur Node 20; das System-Node bleibt unberührt),
- kopiert die Anwendung nach `/opt/outpost/app` (gehört `root`),
- richtet `outpost-server.service` (Benutzer `outpost-server` ohne Login) und `outpost-kiosk.service` (Benutzer `outpost`) ein,
- legt die Chromium-Richtlinien nach `/etc/chromium/policies/managed/outpost.json`.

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

Ohne SSH und mit hängendem Kiosk: im GRUB-Menü `e`, an die Zeile mit `linux` das Wort `systemd.unit=multi-user.target` anhängen, mit Ctrl+X starten, anmelden und die zwei Befehle oben ausführen. Der Kiosk lässt absichtlich keinen Wechsel auf eine andere Konsole zu.

## Einstellungen

| Datei | Inhalt |
|---|---|
| `/etc/outpost/server.env` | optional: `OUTPOST_KARTEN=/opt/outpost/daten/karte.mbtiles`, `OUTPOST_OLLAMA=http://127.0.0.1:11434`, `OUTPOST_OLLAMA_MODELL=…` |
| `/etc/outpost/kiosk.env` | `OUTPOST_CHROMIUM=…`, zusätzliche Chromium-Schalter. Wird nur beim ersten Mal angelegt |

Danach `sudo systemctl restart outpost-server outpost-kiosk`.

## Offen

- **Karte (WebGL) in der VM:** Ohne Grafikkarte zeichnet Chromium WebGL nur mit `--enable-unsafe-swiftshader`. Das Skript setzt den Schalter, wenn es eine VM erkennt; auf echter Hardware nicht. Auf der VM prüfen: «Karten» zeigt die Beispielkarte.
- **Auflösung:** Abgenommen ist 1440×900. Die VM-Anzeige darauf stellen. Auf dem OLED mit 2880×1800 braucht es `OUTPOST_CHROMIUM=--force-device-scale-factor=2`.
- **Touch:** Die VM hat keinen Touchbildschirm. Touch ist nur nachgestellt geprüft.
- **Router-API, BIOS «Start bei Strom», KI-Tempo:** erst mit der Hardware.
- **Updates des Betriebssystems:** Die Richtlinien schalten nur die Prüfungen von Chromium ab. Die apt-Timer von Debian bleiben wie sie sind.
