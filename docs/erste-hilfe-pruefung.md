# Erste-Hilfe-Karten: Quellen und Prüfung

Die Karten stehen in `apps/ersatz-server/src/wissen/erste-hilfe.ts`. Sie sind **in eigenen Worten** nach den Unterlagen von Samariter Schweiz geschrieben und gekürzt, nicht übernommen. Was die Quellen nicht sagen, steht nicht auf den Karten; leere Felder (Material, «Das nicht», «Sofort 144, wenn») bleiben leer.

**Vor dem Einsatz im Lager muss eine fachkundige Person (zum Beispiel eine Samariterin oder ein Samariter) jede Karte prüfen.** Bis dahin zeigt die Übersicht «Noch nicht von einer Fachperson geprüft» (Konstante `ERSTE_HILFE_QUELLE`). Nach der Prüfung diesen Satz streichen und das Datum der Prüfung nachtragen.

Jede Karte nennt in der Oberfläche: «Nach Samariter Schweiz, frei neu formuliert, Stand 09.12.2026» und die Seiten der Quelle.

## Quellen (abgerufen am 09.12.2026)

| Quelle | Adresse |
|---|---|
| Grundlagen (Ampel, Zustand einschätzen, Notruf, Meldeschema) | https://www.samariter.ch/de/erste-hilfe-grundlagen |
| Übersicht der Tipps | https://www.samariter.ch/de/erste-hilfe-tipps |
| Rechtliche Aspekte | https://www.samariter.ch/de/rechtliche-aspekte |
| Haftung des Laienretters | https://www.samariter.ch/de/zur-haftung-des-laienretters |
| Ampelschema (PDF) | https://www.samariter.ch/de/dokument/ampelschema |
| Notrufnummern (PDF) | https://www.samariter.ch/de/dokument/notrufnummern |
| BLS-AED-SRC-Algorithmus 2021 (PDF) | https://www.samariter.ch/de/dokument/bls-aed-src-algorithmus-2021 |
| Auffinden einer Person (PDF, fast nur Bild: 144 und AED holen) | https://www.samariter.ch/de/dokument/auffinden-einer-person |
| Themenseiten | `https://www.samariter.ch/de/<Seite>`: allergien-anaphylaxie, asthmaanfall, bewusstlosigkeit, blutungen, diabetischer-notfall, epileptischer-anfall, erstickungsgefahr, herzinfarkt, hirnhautentzuendung-meningitis, hirnschlag, hitzschlag, knochenbruch, psychische-belastung, schaedel-hirn-trauma, stich-und-bissverletzungen, unterkuehlung, verbrennungen, vergiftungen-gesundheitsgefaehrdende-stoffe, zerrungen-und-verstauchungen |

Nicht verwendet: «Kindernotfälle» (nur Kursangebote und Werbung) und die Seite zur Frühdefibrillation.

## Karten und Quellen

Jede Karte nennt ihre Seiten selbst (`quellen` in der Datei). Karten: So gehst du vor, Notruf absetzen, Bewusstlos und atmet nicht, Bewusstlos und atmet, Starke Blutung, Schwere allergische Reaktion, Asthmaanfall, Erstickungsgefahr, Herzinfarkt, Hirnschlag, Hirnhautentzündung, Epileptischer Anfall, Diabetischer Notfall, Vergiftung, Psychische Belastung, Helfen: Pflicht und Schutz, Verbrennung, Knochenbruch, Zerrung und Verstauchung, Kopfverletzung, Stich und Biss, Hitzschlag, Unterkühlung.

Die früheren Platzhalter «Ertrinken», «Wunde», «Zecke», «Blitzschlag» und «Bauchschmerzen» sind weg: Die Quellen sagen dazu nichts.

## Notrufnummern

- **144** Sanitätsnotruf und **145** Tox Info Suisse: in den Quellen belegt (Grundlagen, Notrufnummern, Ampelschema).
- **117**, **118**, **1414** und **112** stehen in den Samariter-Unterlagen ebenfalls (Notrufnummern-PDF, Ampelschema, Haftung). Die Nummern in `apps/ersatz-server/src/notfall/` sind nicht verändert.

## Worauf die Prüfung besonders achten soll

- **Wiederbelebung:** 30 Mal drücken (5 bis 6 cm, 100 bis 120 pro Minute), 2 Beatmungen; nur Drücken ist erlaubt. Bei Kindern nach dem BLS-AED-SRC-Algorithmus 2021: 1 Minute Wiederbelebung vor der Alarmierung, wenn kein Mobiltelefon da ist; 5 Beatmungen zu Beginn; 15 zu 2; Tiefe «¹/³ Brustkorbdurchmesser». Die Quelle nennt kein Alter für «Kinder».
- **Ampelfarbe:** Die Webseite nennt die zweite Stufe «Orange», das Ampelschema-PDF «Gelb». Die Karte schreibt «orange».
- **Aspirin beim Herzinfarkt:** nur auf Anweisung der Sanitätsnotrufzentrale, wenn vorhanden und ohne Allergie.
- **Erstickungsgefahr:** Rückenschläge und Oberbauchkompressionen für Erwachsene und Kinder über 1 Jahr, anderes Vorgehen unter 1 Jahr.
- **Vergiftung:** kein Erbrechen auslösen und nichts zu trinken geben, sofern Tox Info Suisse nichts anderes sagt.
- **Hitzschlag:** Abkühlen mit kalten Umschlägen und Eis an Gelenken, Leiste, Nacken und Achselhöhlen.
- **Unterkühlung, Kopfverletzung, Knochenbruch, Verbrennung, Asthma, Krampfanfall, Diabetes:** die Alarmbedingungen stammen sinngemäss aus den Themenseiten; die Quellen nennen oft nur «wenn nötig» oder «erforderlichenfalls».
- **Rechtliches:** Aussagen nach Samariter Schweiz, keine Rechtsberatung.
- Die Quellen sind kurz. Wer die Karten im Lager braucht, sollte die Lücken (zum Beispiel Wunden, Zecken, Ertrinken) selbst mit einer Fachperson klären.

## Medikamente

Die Medikamentenseite zeigt die Texte von Swissmedic (AIPS) unverändert und nennt «Quelle: Swissmedic AIPS, Stand …» und «ersetzt keine ärztliche Beratung». Dosierungen stehen nur als Text aus dem Dokument. Aufbau und Betrieb: `deploy/README.md`, Abschnitt «Medikamente (Swissmedic)».
