#!/bin/sh
# Wikipedia und Cevi-Wiki ohne Internet: kiwix-serve (nur 127.0.0.1) mit ZIM-Dateien in /opt/outpost/daten/zim.
# Deutsche Wikipedia laden (rund 45 GB, braucht Internet, setzt nach Abbruch fort):  sudo sh kiwix.sh wikipedia
# Kopierte ZIM-Datei einbinden (z. B. das Cevi-Wiki):  sudo sh kiwix.sh datei /pfad/ceviwiki_de_2026-12.zim [wiki|wikipedia]
# Neuere Wikipedia laden und umschalten:               sudo sh kiwix.sh update [--trotzdem]
#   Lädt die neue Ausgabe NEBEN die alte (setzt nach Abbruch fort), prüft die Prüfsumme und schaltet erst danach um.
#   Die alte Datei bleibt in /opt/outpost/daten/zim/alt. Läuft nie, solange ein Lager geladen ist (ausser mit --trotzdem).
# Zur alten Ausgabe zurück:                            sudo sh kiwix.sh zurueck
# Alte Ausgaben löschen (nur auf diesen Befehl):       sudo sh kiwix.sh aufraeumen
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
# Hier liegen die Ausgaben, die kiwix-serve nicht mehr ausliefert (er liest nur *.zim direkt in ZIM_ORDNER)
ALT_ORDNER=$ZIM_ORDNER/alt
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
  if [ -d "$ALT_ORDNER" ]; then
    echo "Aufbewahrt in $ALT_ORDNER (kiwix.sh zurueck / aufraeumen):"
    ls -lh "$ALT_ORDNER"
  fi
  grep '^OUTPOST_KIWIX' "$ENV_DATEI" 2>/dev/null || echo "Noch nichts in $ENV_DATEI eingetragen"
  curl -fs "http://127.0.0.1:$PORT/catalog/v2/root.xml" >/dev/null && echo "Antwortet auf 127.0.0.1:$PORT" || echo "Antwortet nicht auf 127.0.0.1:$PORT"
}

if [ "${1:-}" = status ]; then
  status
  exit 0
fi
case ${1:-} in
  wikipedia | datei | update | zurueck | aufraeumen) ;;
  *) fehler "Aufruf: sudo sh kiwix.sh wikipedia | datei <Pfad> [wiki|wikipedia] | update [--trotzdem] | zurueck | aufraeumen | status" ;;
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
  # Die ZIM-Dateien gehören root und sind für alle lesbar: /var/lib/outpost ist 0700 und für kiwix tabu.
  # /opt/outpost/daten überlebt Updates; dort schreibt der Server selbst (Karte, Medikamente), also gehört der Ordner ihm.
  mkdir -p "$ZIM_ORDNER"
  if id outpost-server >/dev/null 2>&1; then chown outpost-server:outpost-server /opt/outpost/daten; else chown root:root /opt/outpost/daten; fi
  chown root:root "$ZIM_ORDNER"
  chmod 755 /opt/outpost/daten "$ZIM_ORDNER"
  sichern /etc/systemd/system/outpost-kiwix.service
  install -m 644 -o root -g root "$hier/outpost-kiwix.service" /etc/systemd/system/outpost-kiwix.service
  systemctl daemon-reload
  systemctl enable outpost-kiwix.service >/dev/null 2>&1
}

# Startet beide Dienste neu und wartet, bis kiwix-serve antwortet
neustarten() {
  systemctl restart outpost-kiwix.service
  systemctl restart outpost-server.service 2>/dev/null || true
  versuche=0
  until curl -fs -o /dev/null "http://127.0.0.1:$PORT/catalog/v2/root.xml"; do
    versuche=$((versuche + 1))
    if [ "$versuche" -ge 30 ]; then
      journalctl -u outpost-kiwix.service -n 20 --no-pager >&2 || true
      fehler "kiwix-serve antwortet nicht. Zur alten Ausgabe zurück: sudo sh kiwix.sh zurueck"
    fi
    sleep 1
  done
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
  neustarten
  echo "Fertig: $name ist eingebunden (Buch «$buch»). Probe am Koffer: Wissen, dann Cevi-Wiki oder Wikipedia."
}

# Lädt die ZIM-Datei $1 aus ZIM_QUELLE nach ZIM_ORDNER, falls sie nicht schon da ist: Prüfsumme zuerst holen, Platz
# prüfen, mit Fortsetzung laden (curl -C -, nach einem Abbruch geht es an der Stelle weiter), Summe und Kopf prüfen.
zim_laden() {
  datei=$1
  command -v curl >/dev/null 2>&1 || fehler "curl fehlt."
  summe=$(curl -fsSL --proto '=https' --proto-redir '=https' "$ZIM_QUELLE/$datei.sha256" | awk '{print $1; exit}')
  case $summe in
    *[!0-9a-f]* | "") fehler "Keine Prüfsumme für $datei gefunden: Stimmt der Dateiname? Aktuelle Namen: $ZIM_QUELLE/" ;;
  esac
  [ "${#summe}" = 64 ] || fehler "Prüfsumme ungültig."
  if [ ! -f "$ZIM_ORDNER/$datei" ]; then
    groesse=$(curl -fsSIL --proto '=https' --proto-redir '=https' "$ZIM_QUELLE/$datei" | tr -d '\r' | awk 'tolower($1)=="content-length:" {g=$2} END {print g}')
    bisher=$(stat -c %s "$ZIM_ORDNER/$datei.part" 2>/dev/null || echo 0)
    frei=$(df --output=avail -B1 "$ZIM_ORDNER" | tail -n 1 | tr -d ' ')
    if [ -n "$groesse" ] && [ "$((groesse - bisher + 2000000000))" -gt "$frei" ]; then
      fehler "Zu wenig Platz auf dem Gerät: $groesse Byte nötig, frei sind $frei."
    fi
    echo "Lade $datei (setzt nach Abbruch beim nächsten Aufruf fort) …"
    # Fortsetzen mit -C -: Ein Abbruch kostet nur, was seit dem letzten Block fehlt
    curl -fL --proto '=https' --proto-redir '=https' -C - --retry 5 --retry-delay 10 -o "$ZIM_ORDNER/$datei.part" "$ZIM_QUELLE/$datei"
    echo "Prüfe die Summe (dauert einige Minuten) …"
    echo "$summe  $ZIM_ORDNER/$datei.part" | sha256sum -c - || {
      rm -f "$ZIM_ORDNER/$datei.part"
      fehler "Die Prüfsumme stimmt nicht, die Datei wurde gelöscht. Nochmals ausführen."
    }
    zim_pruefen "$ZIM_ORDNER/$datei.part"
    mv "$ZIM_ORDNER/$datei.part" "$ZIM_ORDNER/$datei"
  fi
  chown root:root "$ZIM_ORDNER/$datei"
  chmod 644 "$ZIM_ORDNER/$datei"
}

# Die eingetragene Wikipedia: setzt «aktuell» (Name ohne .zim) und «reihe» (Name ohne das Datum _JJJJ-MM)
wikipedia_lesen() {
  aktuell=$(env_lesen OUTPOST_KIWIX_WIKIPEDIA)
  [ -n "$aktuell" ] || fehler "In $ENV_DATEI steht noch keine Wikipedia: zuerst sudo sh kiwix.sh wikipedia"
  zim_ok "$aktuell.zim" || fehler "Ungültiger Name in $ENV_DATEI: $aktuell"
  reihe=$(echo "$aktuell" | sed -n 's/^\(.*\)_[0-9]\{4\}-[0-9]\{2\}$/\1/p')
  [ -n "$reihe" ] || fehler "Der Name $aktuell endet nicht auf _JJJJ-MM: Die Ausgabe ist nicht erkennbar."
}

# Nie umschalten, solange ein Lager geladen ist: Der Server wird dabei neu gestartet. Der Status kommt vom Server selbst.
kein_lager() {
  [ "${trotzdem:-}" != 1 ] || return 0
  port=$(sed -n 's/^Environment=PORT=//p' /etc/systemd/system/outpost-server.service 2>/dev/null | tail -n 1)
  stand=$(curl -fs --max-time 5 "http://127.0.0.1:${port:-8080}/api/koffer/status") ||
    fehler "Der Server antwortet nicht: Der Lagerstatus ist unbekannt. Wenn du sicher bist, nochmals mit --trotzdem."
  case $stand in
    *'"lager":null'*) ;;
    *'"lager":'*) fehler "Ein Lager ist geladen. Erst nach der Rückgabe des Lagers, sonst gehen Wikipedia-Artikel im Lager kurz verloren. Ausnahme: --trotzdem." ;;
    *) fehler "Der Lagerstatus ist nicht lesbar. Wenn du sicher bist, nochmals mit --trotzdem." ;;
  esac
}

# Legt eine Ausgabe aus ZIM_ORDNER nach ALT_ORDNER, damit kiwix-serve sie nicht mehr ausliefert
beiseite() {
  mkdir -p "$ALT_ORDNER"
  chown root:root "$ALT_ORDNER"
  chmod 755 "$ALT_ORDNER"
  mv "$ZIM_ORDNER/$1.zim" "$ALT_ORDNER/$1.zim"
}

# Systemdatei sichern, einmal je Aufruf mit Zeitstempel (die Datei kann Zugangsdaten enthalten, der Modus bleibt 600)
env_sichern() {
  [ -f "$ENV_DATEI" ] && cp -p "$ENV_DATEI" "$ENV_DATEI.vor-$1-$(date +%Y%m%d%H%M%S)"
  return 0
}

case $befehl in
  wikipedia)
    zim_ok "$DATEI" || fehler "Ungültiger Dateiname: $DATEI"
    einrichten
    zim_laden "$DATEI"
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
  update)
    trotzdem=
    case ${2:-} in
      "") ;;
      --trotzdem) trotzdem=1 ;;
      *) fehler "Aufruf: sudo sh kiwix.sh update [--trotzdem]" ;;
    esac
    [ -x /opt/outpost/kiwix/kiwix-serve ] || fehler "Kiwix ist nicht eingerichtet: zuerst sudo sh kiwix.sh wikipedia"
    wikipedia_lesen
    kein_lager
    liste=$(curl -fsSL --proto '=https' --proto-redir '=https' --max-time 60 "$ZIM_QUELLE/") ||
      fehler "Das Verzeichnis $ZIM_QUELLE/ ist nicht erreichbar."
    neu=$(echo "$liste" | sed -n "s/.*href=\"\(${reihe}_[0-9]\{4\}-[0-9]\{2\}\)\.zim\".*/\1/p" | sort | tail -n 1)
    [ -n "$neu" ] || fehler "Im Verzeichnis steht keine Ausgabe von $reihe."
    zim_ok "$neu.zim" || fehler "Ungültiger Dateiname im Verzeichnis: $neu"
    if [ "$(printf '%s\n%s\n' "$neu" "$aktuell" | sort | tail -n 1)" = "$aktuell" ]; then
      echo "Die eingebundene Ausgabe ($aktuell) ist schon die neueste."
      exit 0
    fi
    mkdir -p "$ZIM_ORDNER"
    # Die neue Ausgabe liegt neben der alten; geändert wird bis zur geprüften Summe nichts
    zim_laden "$neu.zim"
    env_sichern update
    [ ! -f "$ZIM_ORDNER/$aktuell.zim" ] || beiseite "$aktuell"
    env_setzen OUTPOST_KIWIX_WIKIPEDIA "$neu"
    neustarten
    echo "Fertig: $neu ist eingebunden. Die alte Ausgabe ($aktuell) liegt in $ALT_ORDNER."
    echo "Zurück: sudo sh kiwix.sh zurueck. Alte Ausgaben löschen: sudo sh kiwix.sh aufraeumen."
    ;;
  zurueck)
    trotzdem=
    [ "${2:-}" != --trotzdem ] || trotzdem=1
    wikipedia_lesen
    kein_lager
    vorher=$(find "$ALT_ORDNER" -maxdepth 1 -name "*.zim" -printf '%f\n' 2>/dev/null | sed -n "s/^\(${reihe}_[0-9]\{4\}-[0-9]\{2\}\)\.zim$/\1/p" | sort | tail -n 1)
    [ -n "$vorher" ] || fehler "In $ALT_ORDNER liegt keine andere Ausgabe von $reihe."
    zim_ok "$vorher.zim" || fehler "Ungültiger Dateiname: $vorher"
    zim_pruefen "$ALT_ORDNER/$vorher.zim"
    env_sichern zurueck
    [ ! -f "$ZIM_ORDNER/$aktuell.zim" ] || beiseite "$aktuell"
    mv "$ALT_ORDNER/$vorher.zim" "$ZIM_ORDNER/$vorher.zim"
    env_setzen OUTPOST_KIWIX_WIKIPEDIA "$vorher"
    neustarten
    echo "Fertig: wieder $vorher. Die Ausgabe $aktuell liegt in $ALT_ORDNER (nochmals zurueck wechselt wieder)."
    ;;
  aufraeumen)
    if ! ls "$ALT_ORDNER"/*.zim >/dev/null 2>&1; then
      echo "Nichts aufzuräumen: In $ALT_ORDNER liegt keine Ausgabe."
      exit 0
    fi
    for alt in "$ALT_ORDNER"/*.zim; do
      echo "Lösche $alt"
      rm -f "$alt"
    done
    rmdir "$ALT_ORDNER" 2>/dev/null || true
    ;;
esac
