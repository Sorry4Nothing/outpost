// Lager heute: #/heute, #/heute/<datum> und #/heute/punkt/<id>
import { liste } from "./liste.js";
import { punkt } from "./punkt.js";

const heute = (zustand, teile) => (teile[0] === "punkt" ? punkt(zustand, teile[1]) : liste(zustand, teile[0]));

export default { seiten: { "/heute": heute } };
