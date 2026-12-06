// Lager zurückgeben (Bildschirme 44 bis 47). Offen, damit Lauf und Ergebnis ohne Anmeldung stehen bleiben;
// beginnen lässt der Server nur mit «lager.zurueckgeben».
import { rueckgabe } from "./seite.js";

export default { seiten: { "/rueckgabe": rueckgabe }, offen: [rueckgabe] };
