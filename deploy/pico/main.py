# Raspberry Pi Pico H: reicht Befehle zwischen Server (USB) und Fingerabdrucksensor (UART) durch
# und bedient die Sync-Taste mit ihrer LED.
# Vom Server:  "<hex> <ms>" = Bytes an den Sensor, weckt ihn. Antwort: "R <hex>", leer nach <ms> ohne Antwort.
#              "S" legt den Sensor schlafen. Jede Zeile ausser "L" bricht ein laufendes Warten ab.
#              "L <zustand>" setzt die LED der Taste; bleibt er 10 s aus (Server weg), geht sie aus.
# Von selbst:  "T 1" Finger aufgelegt, "T 0" Finger weg. Das meldet der Sensor nur, solange er schläft.
#              "K" Sync-Taste gedrückt.
# Nur Text über USB: So unterbricht kein Byte 0x03 das Programm.
import binascii
import select
import sys
import time

from machine import PWM, UART, Pin

# GP0 an RX des Sensors (gelb), GP1 an TX (grün)
sensor = UART(0, baudrate=19200, tx=Pin(0), rx=Pin(1), rxbuf=1024)
rst = Pin(2, Pin.OUT, value=0)  # 0 = schläft, 1 = wach
wake = Pin(3, Pin.IN, Pin.PULL_DOWN)

eingang = select.poll()
eingang.register(sys.stdin, select.POLLIN)

# Sync-Taste: Schalter an GP15 gegen GND, LED an GP16 (rot), GP17 (grün), GP18 (blau), gemeinsame Kathode
taste = Pin(15, Pin.IN, Pin.PULL_UP)
led = [PWM(Pin(nr), freq=1000, duty_u16=0) for nr in (16, 17, 18)]
VOLL = 65535
AUS = (0, 0, 0)
# Zustand: (rot, grün, blau), halbe Blinkzeit in ms (0 = dauernd)
FARBEN = {
    "aus": (AUS, 0),
    "bereit": ((0, VOLL, 0), 0),
    "laeuft": ((0, 0, VOLL), 500),
    "gesperrt": ((VOLL // 5, 0, 0), 0),
    "fehler": ((VOLL, 0, 0), 125),
}
zustand = "aus"
gehoert = time.ticks_ms()
unten = None
gemeldet = False


# Taste entprellen und LED nachführen; läuft in jeder Warteschleife mit
def takt():
    global unten, gemeldet
    jetzt = time.ticks_ms()
    if taste.value():
        unten = None
        gemeldet = False
    elif unten is None:
        unten = jetzt
    elif not gemeldet and time.ticks_diff(jetzt, unten) >= 30:
        gemeldet = True
        print("K")
    farbe, halb = FARBEN.get(zustand, FARBEN["aus"])
    if time.ticks_diff(jetzt, gehoert) > 10000 or (halb and (jetzt // halb) % 2):
        farbe = AUS
    for kanal, wert in zip(led, farbe):
        kanal.duty_u16(wert)


def warte(ms):
    ende = time.ticks_add(time.ticks_ms(), ms)
    while time.ticks_diff(ende, time.ticks_ms()) > 0:
        takt()
        time.sleep_ms(5)


# Eine Zeile vom Server; der LED-Zustand ist damit schon erledigt und ergibt eine leere Liste
def lesen():
    global zustand, gehoert
    zeile = sys.stdin.readline().split()
    if zeile[:1] != ["L"]:
        return zeile
    zustand = zeile[-1]
    gehoert = time.ticks_ms()
    return []


# Ist der Sensor nach dem Wecken bereit, meldet er sich von selbst mit 8 Byte (gemessen: nach 50 bis 80 ms).
# Erst danach fragen, sonst gilt diese Meldung als Antwort. Bleibt sie aus, wie bisher 500 ms warten.
def wecken():
    sensor.read()
    rst.value(1)
    gruss = b""
    ende = time.ticks_add(time.ticks_ms(), 500)
    while len(gruss) < 8 and time.ticks_diff(ende, time.ticks_ms()) > 0:
        if sensor.any():
            gruss += sensor.read()
        takt()
        time.sleep_ms(2)
    time.sleep_ms(20)


# Eine Antwort hat 8 Byte; nur beim Holen einer Vorlage (0x31) folgt ein Datenpaket
def vollstaendig(befehl, daten):
    if len(daten) < 8:
        return False
    if befehl[1] != 0x31 or daten[4] != 0:
        return True
    return len(daten) >= 11 + (daten[2] << 8 | daten[3])


# Antwort des Sensors und, falls das Warten abgebrochen wurde, die Zeile dazu
def antwort(befehl, frist_ms):
    daten = b""
    # Beim Aufnehmen und Erkennen wartet der Sensor, bis ein Finger aufliegt
    ende = time.ticks_add(time.ticks_ms(), frist_ms)
    while time.ticks_diff(ende, time.ticks_ms()) > 0:
        takt()
        if not daten and eingang.poll(0):
            zeile = lesen()
            if zeile:
                return daten, zeile
        if sensor.any():
            daten += sensor.read()
            # Nach dem ersten Byte nur noch auf den Rest warten
            ende = time.ticks_add(time.ticks_ms(), 200)
            if vollstaendig(befehl, daten):
                break
        time.sleep_ms(5)
    return daten, None


wach = False
beruehrt = 0
# Zeile, die ein Warten abgebrochen hat und noch auszuführen ist
offen = None
while True:
    takt()
    if not wach and wake.value() != beruehrt:
        beruehrt = wake.value()
        print("T", beruehrt)
    if offen or eingang.poll(20):
        zeile = offen or lesen()
        offen = None
        if zeile == ["S"]:
            rst.value(0)
            wach = False
            warte(300)
            # Liegt der Finger noch, zählt erst das nächste Auflegen
            beruehrt = wake.value()
            continue
        try:
            befehl = binascii.unhexlify(zeile[0])
            frist = int(zeile[1])
        except (ValueError, IndexError):
            continue
        if befehl:
            if not wach:
                wecken()
                wach = True
            sensor.read()  # Reste verwerfen
            sensor.write(befehl)
            daten, offen = antwort(befehl, frist)
            print("R", binascii.hexlify(daten).decode())
