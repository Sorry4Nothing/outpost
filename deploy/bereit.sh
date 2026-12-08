#!/bin/sh
# Wartet auf den Server (höchstens 30 s), lässt die Startanimation zu Ende laufen und hält das schwarze Bild.
# Antwortet der Server nicht, geht es trotzdem weiter: Der Kiosk zeigt dann die Fehlerseite.
versuche=0
until curl -fs -m 2 -o /dev/null "$1"; do
  versuche=$((versuche + 1))
  if [ "$versuche" -ge "${OUTPOST_VERSUCHE:-60}" ]; then
    echo "Der Server antwortet nicht." >&2
    break
  fi
  sleep 0.5
done
plymouth --ping || exit 0
plymouth display-message --text=outpost-ready
# Längster Weg: Rest des Intros 2 s, Ring schliessen 0.9 s, Outro 3.6 s
sleep "${OUTPOST_OUTRO:-7}"
# Das letzte Bild bleibt stehen, bis der Kiosk den Bildschirm übernimmt
plymouth quit --retain-splash
