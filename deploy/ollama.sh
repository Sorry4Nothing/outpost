#!/bin/sh
# Richtet Ollama auf dem Koffer ein, damit die KI-Seite echte Fragen beantwortet. Braucht Internet (einmalig).
# Aufruf auf dem Koffer:  sudo sh ollama.sh            (Standardmodell qwen3:30b-a3b-instruct-2507-q4_K_M, rund 19 GB)
# Kleineres Modell:       sudo sh ollama.sh qwen3:4b   (rund 2,5 GB, schneller, schwächer)
# Mehrfach ausführbar. Fasst weder SSH noch Plattenverschlüsselung noch Startabbild an.
set -eu
umask 022
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo ausführen." >&2; exit 1; }

modell=${1:-qwen3:30b-a3b-instruct-2507-q4_K_M}
case $modell in
  "" | *[!A-Za-z0-9._:/_-]*) echo "Ungültiger Modellname." >&2; exit 1 ;;
esac
[ "$(dpkg --print-architecture)" = amd64 ] || { echo "Nur für amd64 vorbereitet." >&2; exit 1; }

# Prüfsumme aus https://github.com/ollama/ollama/releases (sha256sum.txt); beim Anheben der Version beide ersetzen.
VERSION=0.40.21
SUMME=cd138f8e33433ad7d5c227859e7dc04f6333e69fb1ad1729da5d972602064d7b
# Modelle und Schlüssel liegen unter /opt/outpost/daten, auf der verschlüsselten Platte. Nur dort darf der Dienst schreiben.
daten=/opt/outpost/daten/ollama
ziel=/opt/outpost/ollama-v$VERSION
unit=/etc/systemd/system/ollama.service
pull=/etc/systemd/system/ollama.service.d/laden.conf
env=/etc/outpost/server.env
adresse=http://127.0.0.1:11434

sichern() {
  [ -f "$1" ] && [ ! -e "$1.vor-ollama" ] && cp -p "$1" "$1.vor-ollama"
  return 0
}

# Auch bei Abbruch bekommt der Dienst das Netz wieder weggenommen, das er nur zum Laden des Modells hat
aufraeumen() {
  if [ -e "$pull" ]; then
    rm -f "$pull"
    systemctl daemon-reload
    systemctl restart ollama.service || true
  fi
  [ -z "${tmp:-}" ] || rm -rf "$tmp"
}
trap aufraeumen EXIT
trap 'exit 1' HUP INT TERM

warten() {
  n=0
  until curl -fs -o /dev/null "$adresse/api/version"; do
    n=$((n + 1))
    if [ "$n" -ge 60 ]; then
      journalctl -u ollama.service -n 30 --no-pager >&2
      echo "Ollama antwortet nicht." >&2
      exit 1
    fi
    sleep 1
  done
}

dpkg -s zstd curl ca-certificates >/dev/null 2>&1 || {
  apt-get update
  apt-get install -y zstd curl ca-certificates
}

mkdir -p /opt/outpost/daten /etc/outpost
if [ ! -x "$ziel/bin/ollama" ]; then
  tmp=$(mktemp -d -p /opt/outpost/daten)
  echo "Lade Ollama $VERSION (rund 1,7 GB) …"
  curl -fL --proto '=https' -o "$tmp/ollama.tar.zst" \
    "https://github.com/ollama/ollama/releases/download/v$VERSION/ollama-linux-amd64.tar.zst"
  echo "$SUMME  $tmp/ollama.tar.zst" | sha256sum -c -
  mkdir "$tmp/neu"
  zstd -dc "$tmp/ollama.tar.zst" | tar -x -C "$tmp/neu" --no-same-owner
  [ -x "$tmp/neu/bin/ollama" ] || { echo "Im Paket fehlt bin/ollama." >&2; exit 1; }
  chmod -R u=rwX,go=rX "$tmp/neu"
  rm -rf "$ziel"
  mv "$tmp/neu" "$ziel"
  rm -rf "$tmp"
  tmp=
fi

id ollama >/dev/null 2>&1 ||
  useradd --system --user-group --no-create-home --home-dir "$daten" --shell /usr/sbin/nologin ollama
mkdir -p "$daten/modelle"
chown -R ollama:ollama "$daten"
chmod 700 "$daten"

# Wie der Server gehärtet: nur der eigene Rechner, schreiben nur in den Datenordner, keine Rechte.
# Kein Systemaufruf-Filter und kein MemoryDenyWriteExecute: Das Rechenprogramm von Ollama ist nicht darauf geprüft.
sichern "$unit"
mkdir -p /etc/systemd/system/ollama.service.d
cat >"$unit" <<EOF
[Unit]
Description=Ollama (KI, nur 127.0.0.1)
After=network.target

[Service]
User=ollama
Group=ollama
ExecStart=/opt/outpost/ollama/bin/ollama serve
Restart=on-failure
RestartSec=3
# Bindung bleibt auf 127.0.0.1:11434, OLLAMA_HOST wird nie gesetzt
Environment=HOME=$daten
Environment=OLLAMA_MODELS=$daten/modelle
# Das Modell bleibt geladen: die erste Frage wartet sonst über eine Minute
Environment=OLLAMA_KEEP_ALIVE=-1
Environment=OLLAMA_NO_CLOUD=1
# Eine Frage nach der anderen mit kleinem Kontext: begrenzt Arbeitsspeicher und Wartezeit
Environment=OLLAMA_NUM_PARALLEL=1
Environment=OLLAMA_MAX_LOADED_MODELS=1
Environment=OLLAMA_CONTEXT_LENGTH=4096

ReadWritePaths=$daten
NoNewPrivileges=yes
CapabilityBoundingSet=
AmbientCapabilities=
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
SystemCallArchitectures=native
IPAddressDeny=any
IPAddressAllow=localhost
SocketBindDeny=any
# Ollama startet das Rechenprogramm (llama-server) auf einem zufälligen Port von 127.0.0.1
SocketBindAllow=ipv4:tcp:1024-65535
UMask=0077

[Install]
WantedBy=multi-user.target
EOF
chmod 644 "$unit"

# Nur zum Laden des Modells darf der Dienst ins Internet; aufraeumen() nimmt es wieder weg
printf '[Service]\nIPAddressAllow=any\n' >"$pull"
ln -sfn "$ziel" /opt/outpost/ollama
systemctl daemon-reload
systemctl enable ollama.service
systemctl restart ollama.service
warten

echo "Lade Modell $modell …"
runuser -u ollama -- env HOME="$daten" OLLAMA_HOST=127.0.0.1:11434 /opt/outpost/ollama/bin/ollama pull "$modell"

rm -f "$pull"
systemctl daemon-reload
systemctl restart ollama.service
warten

for alt in /opt/outpost/ollama-v*; do
  [ "$alt" = "$ziel" ] || rm -rf "$alt"
done

# Server: Adresse und Modell eintragen. Die Datei liest nur root.
umask 077
touch "$env"
sichern "$env"
sed -i '/^OUTPOST_OLLAMA=/d;/^OUTPOST_OLLAMA_MODELL=/d' "$env"
printf 'OUTPOST_OLLAMA=%s\nOUTPOST_OLLAMA_MODELL=%s\n' "$adresse" "$modell" >>"$env"
chown root:root "$env"
chmod 600 "$env"

# Modell in den Arbeitsspeicher laden, dann ein Probelauf mit Tempo
echo "Lade das Modell in den Arbeitsspeicher (kann eine Minute dauern) …"
curl -fs -m 600 -o /dev/null -d "{\"model\":\"$modell\",\"keep_alive\":-1}" "$adresse/api/chat" || echo "Vorladen hat nicht geklappt." >&2
systemctl restart outpost-server.service
# shellcheck disable=SC2016  # Das Dollarzeichen gehört JavaScript
curl -fs -m 300 -d "{\"model\":\"$modell\",\"stream\":false,\"think\":false,\"keep_alive\":-1,\"options\":{\"num_predict\":60},\"messages\":[{\"role\":\"user\",\"content\":\"Nenne drei Dinge für ein Lagerfeuer.\"}]}" \
  "$adresse/api/chat" |
  /opt/outpost/node/bin/node -e '
    let s = "";
    process.stdin.on("data", (d) => (s += d)).on("end", () => {
      const r = JSON.parse(s);
      console.log(r.message.content);
      console.log(`Tempo: ${(r.eval_count / (r.eval_duration / 1e9)).toFixed(1)} Tokens pro Sekunde`);
    });' || echo "Probelauf hat nicht geklappt." >&2
echo "Fertig. Die KI-Seite beantwortet jetzt echte Fragen, sobald Cevi OS eingetragen ist."
