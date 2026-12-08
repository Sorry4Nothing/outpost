# Misst, wie lange der Sensor nach dem Wecken braucht, bis er antwortet. Ohne Finger, ändert nichts.
# Aufruf auf dem Koffer: sudo sh sensor.sh messen
import binascii
import time

from machine import UART, Pin

sensor = UART(0, baudrate=19200, tx=Pin(0), rx=Pin(1), rxbuf=1024)
rst = Pin(2, Pin.OUT, value=0)
ANZAHL = b"\xf5\x09\x00\x00\x00\x00\x09\xf5"
LAEUFE = 5

for warten in (20, 50, 80, 120, 180, 250, 350, 500):
    gut = 0
    langsamste = 0
    vorab = b""
    for _ in range(LAEUFE):
        rst.value(0)
        time.sleep_ms(300)
        sensor.read()
        rst.value(1)
        time.sleep_ms(warten)
        # Was beim Aufwachen von selbst kommt, noch vor jeder Frage
        vorab = sensor.read() or vorab
        von = time.ticks_ms()
        sensor.write(ANZAHL)
        daten = b""
        while len(daten) < 8 and time.ticks_diff(time.ticks_ms(), von) < 300:
            if sensor.any():
                daten += sensor.read()
        if len(daten) == 8 and daten[1] == 9 and daten[4] == 0:
            gut += 1
            langsamste = max(langsamste, time.ticks_diff(time.ticks_ms(), von))
    print("%3d ms: %d von %d, Antwort in %d ms, vorab: %s" % (warten, gut, LAEUFE, langsamste, binascii.hexlify(vorab).decode() or "-"))
rst.value(0)
