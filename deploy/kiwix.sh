#!/bin/sh
# Wikipedia und Cevi-Wiki ohne Internet: kiwix-serve (nur 127.0.0.1) mit ZIM-Dateien in /opt/outpost/daten/zim.
# Deutsche Wikipedia laden (rund 45 GB, braucht Internet, setzt nach Abbruch fort):  sudo sh kiwix.sh wikipedia
# Kopierte ZIM-Datei einbinden (z. B. das Cevi-Wiki):  sudo sh kiwix.sh datei /pfad/ceviwiki_de_2026-12.zim [wiki|wikipedia]
# Stand zeigen, ändert nichts:                         sh kiwix.sh status
# Fasst nur Kiwix, /opt/outpost/daten und die Zeilen OUTPOST_KIWIX* in /etc/outpost/server.env an:
# nie SSH, Plattenverschlüsselung oder Startabbild.
set -eu
umask 022

KIWIX_VERSION=3.8.2
# Prüfsummen der Pakete von https://download.kiwix.org/release/kiwix-tools/ (Kiwix selbst liefert nur MD5);
# beim Anheben der Version beide ersetzen
SUMME_X86_64=b0ae98dd344aa0469a15ab42feff6d5aafb79541a82fb4e2647c74b073123815
SUMME_AARCH64=a9898fc5363437327350db669bbc03dcc7ecfd498dae727d7184bebe77019514
PORT=8081
ZIM_ORDNER=/opt/outpost/daten/zim
ENV_DATEI=/etc/outpost/server.env
# Andere Ausgabe: DATEI=wikipedia_de_all_nopic_2026-10.zim sudo -E sh kiwix.sh wikipedia
DATEI=${DATEI:-wikipedia_de_all_maxi_2026-10.zim}
ZIM_QUELLE=${ZIM_QUELLE:-https://download.kiwix.org/zim/wikipedia}

hier=$(cd "$(dirname "$0")" && pwd)
fehler() { echo "$*" >&2; exit 1; }

# Jede geänderte Systemdatei vorher sichern, einmal je Stand
sichern() {
  [ -f "$1" ] || return 0
  [ -d /var/backups/outpost ] || mkdir -p /var/backups/outpost
  ziel=/var/backups/outpost/$(basename "$1").vor-kiwix
  [ -f "$ziel" ] || cp -p "$1" "$ziel"
}

# Eine Zeile NAME=Wert in server.env setzen; nur root darf die Datei lesen
env_setzen() {
  mkdir -p /etc/outpost
  sichern "$ENV_DATEI"
  (umask 077; touch "$ENV_DATEI")
  sed -i "/^$1=/d" "$ENV_DATEI"
  printf '%s=%s\n' "$1" "$2" >>"$ENV_DATEI"
  chown root:root "$ENV_DATEI"
  chmod 600 "$ENV_DATEI"
}
env_lesen() { sed -n "s/^$1=//p" "$ENV_DATEI" 2>/dev/null | tail -n 1; }

status() {
  echo "kiwix-serve: $(systemctl is-active outpost-kiwix.service 2>/dev/null || true)"
  ls -lh "$ZIM_ORDNER" 2>/dev/null || echo "Noch keine ZIM-Dateien in $ZIM_ORDNER"
  grep '^OUTPOST_KIWIX' "$ENV_DATEI" 2>/dev/null || echo "Noch nichts in $ENV_DATEI eingetragen"
  curl -fs "http://127.0.0.1:$PORT/catalog/v2/root.xml" >/dev/null && echo "Antwortet auf 127.0.0.1:$PORT" || echo "Antwortet nicht auf 127.0.0.1:$PORT"
}

if [ "${1:-}" = status ]; then
  status
  exit 0
fi
case ${1:-} in
  wikipedia | datei) ;;
  *) fehler "Aufruf: sudo sh kiwix.sh wikipedia | datei <Pfad> [wiki|wikipedia] | status" ;;
esac
[ "$(id -u)" = 0 ] || fehler "Bitte mit sudo ausführen."
befehl=$1

# Name eines ZIM-Buches: Dateiname ohne .zim, nur diese Zeichen
zim_ok() {
  case $1 in
    *[!A-Za-z0-9._-]* | "" | .*) return 1 ;;
    *.zim) return 0 ;;
    *) return 1 ;;
  esac
}
# Eine ZIM-Datei beginnt mit «ZIM» und der Nummer 4
zim_pruefen() { [ "$(head -c 4 "$1" | od -An -tx1 | tr -d ' \n')" = 5a494d04 ] || fehler "Das ist keine ZIM-Datei: $1"; }

# Debian 13 hat kiwix-tools 3.7.0; hier das gepinnte, statisch gebaute Paket (läuft ohne Abhängigkeiten)
kiwix_installieren() {
  ziel=/opt/outpost/kiwix-$KIWIX_VERSION
  if [ ! -x "$ziel/kiwix-serve" ]; then
    case $(dpkg --print-architecture) in
      amd64) paket=linux-x86_64; summe=$SUMME_X86_64 ;;
      arm64) paket=linux-aarch64; summe=$SUMME_AARCH64 ;;
      *) fehler "Nicht unterstützte Architektur." ;;
    esac
    command -v curl >/dev/null 2>&1 || { apt-get update && apt-get install -y ca-certificates curl; }
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    curl -fsSL --proto '=https' --proto-redir '=https' -o "$tmp/kiwix.tar.gz" \
      "https://download.kiwix.org/release/kiwix-tools/kiwix-tools_$paket-$KIWIX_VERSION.tar.gz"
    echo "$summe  $tmp/kiwix.tar.gz" | sha256sum -c -
    mkdir "$tmp/k"
    tar -xzf "$tmp/kiwix.tar.gz" -C "$tmp/k" --strip-components=1 --no-same-owner
    mkdir -p "$ziel.neu"
    install -m 755 -o root -g root "$tmp/k/kiwix-serve" "$ziel.neu/kiwix-serve"
    rm -rf "$ziel"
    mv "$ziel.neu" "$ziel"
  fi
  ln -sfn "$ziel" /opt/outpost/kiwix
}

einrichten() {
  mkdir -p /opt/outpost
  kiwix_installieren
  id kiwix >/dev/null 2>&1 ||
    useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin kiwix
  # Gehört root, für alle lesbar: /var/lib/outpost ist 0700 und für kiwix tabu. /opt/outpost/daten überlebt Updates.
  mkdir -p "$ZIM_ORDNER"
  chown root:root /opt/outpost/daten "$ZIM_ORDNER"
  chmod 755 /opt/outpost/daten "$ZIM_ORDNER"
  sichern /etc/systemd/system/outpost-kiwix.service
  install -m 644 -o root -g root "$hier/outpost-kiwix.service" /etc/systemd/system/outpost-kiwix.service
  systemctl daemon-reload
  systemctl enable outpost-kiwix.service >/dev/null 2>&1
}

# Trägt das Buch beim Server ein, entfernt die Datei, die es bisher war, und startet beide Dienste neu
einbinden() {
  buch=$1
  datei=$2
  name=${datei%.zim}
  var=OUTPOST_KIWIX_$(echo "$buch" | tr '[:lower:]' '[:upper:]')
  alt=$(env_lesen "$var")
  env_setzen OUTPOST_KIWIX "http://127.0.0.1:$PORT"
  env_setzen "$var" "$name"
  if [ -n "$alt" ] && [ "$alt" != "$name" ] && zim_ok "$alt.zim" && [ -f "$ZIM_ORDNER/$alt.zim" ]; then
    rm -f "$ZIM_ORDNER/$alt.zim"
    echo "Alte Ausgabe entfernt: $alt.zim"
  fi
  systemctl restart outpost-kiwix.service
  systemctl restart outpost-server.service 2>/dev/null || true
  versuche=0
  until curl -fs -o /dev/null "http://127.0.0.1:$PORT/catalog/v2/root.xml"; do
    versuche=$((versuche + 1))
    if [ "$versuche" -ge 30 ]; then
      journalctl -u outpost-kiwix.service -n 20 --no-pager >&2 || true
      fehler "kiwix-serve antwortet nicht."
    fi
    sleep 1
  done
  echo "Fertig: $name ist eingebunden (Buch «$buch»). Probe am Koffer: Wissen, dann Cevi-Wiki oder Wikipedia."
}

case $befehl in
  wikipedia)
    zim_ok "$DATEI" || fehler "Ungültiger Dateiname: $DATEI"
    einrichten
    # Ordner prüfen, bevor 45 GB geladen werden
    command -v curl >/dev/null 2>&1 || fehler "curl fehlt."
    summe=$(curl -fsSL --proto '=https' --proto-redir '=https' "$ZIM_QUELLE/$DATEI.sha256" | awk '{print $1; exit}')
    case $summe in
      *[!0-9a-f]* | "") fehler "Keine Prüfsumme für $DATEI gefunden: Stimmt der Dateiname? Aktuelle Namen: $ZIM_QUELLE/" ;;
    esac
    [ "${#summe}" = 64 ] || fehler "Prüfsumme ungültig."
    if [ ! -f "$ZIM_ORDNER/$DATEI" ]; then
      groesse=$(curl -fsSIL --proto '=https' --proto-redir '=https' "$ZIM_QUELLE/$DATEI" | tr -d '\r' | awk 'tolower($1)=="content-length:" {g=$2} END {print g}')
      bisher=$(stat -c %s "$ZIM_ORDNER/$DATEI.part" 2>/dev/null || echo 0)
      frei=$(df --output=avail -B1 "$ZIM_ORDNER" | tail -n 1 | tr -d ' ')
      if [ -n "$groesse" ] && [ "$((groesse - bisher + 2000000000))" -gt "$frei" ]; then
        fehler "Zu wenig Platz auf dem Gerät: $groesse Byte nötig, frei sind $frei."
      fi
      echo "Lade $DATEI (setzt nach Abbruch beim nächsten Aufruf fort) …"
      # Fortsetzen mit -C -: Ein Abbruch kostet nur, was seit dem letzten Block fehlt
      curl -fL --proto '=https' --proto-redir '=https' -C - --retry 5 --retry-delay 10 -o "$ZIM_ORDNER/$DATEI.part" "$ZIM_QUELLE/$DATEI"
      echo "Prüfe die Summe (dauert einige Minuten) …"
      echo "$summe  $ZIM_ORDNER/$DATEI.part" | sha256sum -c - || {
        rm -f "$ZIM_ORDNER/$DATEI.part"
        fehler "Die Prüfsumme stimmt nicht, die Datei wurde gelöscht. Nochmals ausführen."
      }
      zim_pruefen "$ZIM_ORDNER/$DATEI.part"
      mv "$ZIM_ORDNER/$DATEI.part" "$ZIM_ORDNER/$DATEI"
    fi
    chown root:root "$ZIM_ORDNER/$DATEI"
    chmod 644 "$ZIM_ORDNER/$DATEI"
    einbinden wikipedia "$DATEI"
    ;;
  datei)
    quelle=${2:-}
    [ -f "$quelle" ] || fehler "Datei fehlt: sudo sh kiwix.sh datei <Pfad zur .zim-Datei> [wiki|wikipedia]"
    datei=$(basename "$quelle")
    zim_ok "$datei" || fehler "Der Dateiname darf nur Buchstaben, Ziffern, Punkt, Strich und Unterstrich enthalten und muss auf .zim enden."
    zim_pruefen "$quelle"
    buch=${3:-}
    if [ -z "$buch" ]; then
      case $datei in wikipedia_*) buch=wikipedia ;; *) buch=wiki ;; esac
    fi
    case $buch in wiki | wikipedia) ;; *) fehler "Buch ist «wiki» oder «wikipedia»." ;; esac
    einrichten
    if [ "$(cd "$(dirname "$quelle")" && pwd)/$datei" != "$ZIM_ORDNER/$datei" ]; then
      # Erst unter anderem Namen, dann umbenennen: Ein Abbruch lässt keine halbe Datei als Buch zurück
      cp "$quelle" "$ZIM_ORDNER/$datei.part"
      mv "$ZIM_ORDNER/$datei.part" "$ZIM_ORDNER/$datei"
    fi
    chown root:root "$ZIM_ORDNER/$datei"
    chmod 644 "$ZIM_ORDNER/$datei"
    einbinden "$buch" "$datei"
    ;;
esac
