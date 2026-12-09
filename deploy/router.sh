#!/bin/sh
# Trägt das Passwort des Reise-Routers ein, damit der Koffer ihn nach WLANs fragen darf.
# Aufruf auf dem Koffer: sudo sh router.sh
# Das Passwort steht danach nur in /etc/outpost/server.env (nur für root lesbar).
set -eu
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo ausführen." >&2; exit 1; }
adresse=192.168.8.1
datei=/etc/outpost/server.env

printf 'Passwort des Routers (bleibt unsichtbar): '
stty -echo
trap 'stty echo' EXIT
IFS= read -r passwort
stty echo
printf '\n'
[ -n "$passwort" ] || { echo "Nichts eingegeben, nichts geändert." >&2; exit 1; }

mkdir -p /etc/outpost /etc/systemd/system/outpost-server.service.d
umask 077
touch "$datei"
sed -i '/^OUTPOST_ROUTER_PASSWORT=/d' "$datei"
printf 'OUTPOST_ROUTER_PASSWORT="%s"\n' "$(printf '%s' "$passwort" | sed 's/[\\"]/\\&/g')" >>"$datei"
# Der Server darf ausser mit sich selbst auch mit dem Router reden
printf '[Service]\nIPAddressAllow=%s\n' "$adresse" >/etc/systemd/system/outpost-server.service.d/router.conf
chmod 644 /etc/systemd/system/outpost-server.service.d/router.conf
systemctl daemon-reload
systemctl restart outpost-server.service
echo "Gespeichert. Hängt der Koffer per Kabel am Router, zeigt «WLAN verbinden» jetzt die echten Netze."
