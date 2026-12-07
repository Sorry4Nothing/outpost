#!/bin/sh
# Läuft in cage und startet Chromium so, dass die Oberfläche auf jeder Auflösung mindestens 1440×900 CSS-Pixel hat:
# Faktor = kleinerer Wert aus Breite/1440 und Höhe/900. 2880×1800 gibt 2, 1280×800 gibt 0.8888.
# Fest vorgeben: OUTPOST_SKALIERUNG=1.5 in /etc/outpost/kiosk.env.
#
# Der Faktor wirkt als Seitenzoom im Chromium-Profil. «--force-device-scale-factor» taugt dafür nicht:
# Unter Wayland bleibt das Fenster damit gleich viele CSS-Pixel breit.
#
# Aufruf: cage -- sh kiosk-start.sh <Schalter für Chromium und Adresse>     (outpost-kiosk.service)
#         sh kiosk-start.sh --faktor                                       zeigt den Faktor
set -eu

# Die erste Zeile in «modes» ist die bevorzugte Auflösung, die auch cage wählt
faktor() {
  if [ -n "${OUTPOST_SKALIERUNG:-}" ]; then
    printf '%s\n' "$OUTPOST_SKALIERUNG"
    return
  fi
  for anschluss in "${OUTPOST_DRM:-/sys/class/drm}"/card*-*; do
    [ "$(cat "$anschluss/status" 2>/dev/null)" = connected ] || continue
    # Abgeschnitten statt gerundet, damit nie ein Pixel an 1440×900 fehlt
    head -n 1 "$anschluss/modes" 2>/dev/null |
      awk -Fx '$1 > 0 && $2 + 0 > 0 { b = $1 / 1440; h = ($2 + 0) / 900; print int((b < h ? b : h) * 10000) / 10000 }'
    return
  done
}

if [ "${1:-}" = --faktor ]; then
  faktor
  exit
fi

# Flüchtig (/run): Das Profil enthält nur den Zoom, das Fenster läuft ohnehin mit --incognito
profil=${XDG_RUNTIME_DIR:?}/outpost-chromium
f=$(faktor)
while :; do
  echo "Skalierung: ${f:-unbekannt, 1}"
  mkdir -p "$profil/Default"
  # Chromium zählt den Zoom in Stufen von 1.2
  awk -v f="${f:-1}" 'BEGIN { if (f + 0 <= 0) f = 1; printf "{\"partition\":{\"default_zoom_level\":{\"x\":%.6f}}}", log(f) / log(1.2) }' \
    >"$profil/Default/Preferences"
  "${OUTPOST_BROWSER:-/usr/bin/chromium}" --user-data-dir="$profil" "$@" &
  pid=$!
  # Ändert sich die Auflösung (virtuelle Maschine, anderer Bildschirm), startet Chromium mit neuem Faktor
  neu=$f
  while kill -0 "$pid" 2>/dev/null && [ "$neu" = "$f" ]; do
    sleep 5
    neu=$(faktor)
    # Beim Umstecken ist kurz gar nichts angeschlossen
    neu=${neu:-$f}
  done
  if [ "$neu" = "$f" ]; then
    # Chromium hat sich selbst beendet: Der Dienst startet alles neu
    wait "$pid"
    exit
  fi
  f=$neu
  kill "$pid" 2>/dev/null || true
  wait "$pid" || true
done
