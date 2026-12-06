// Elemente bauen ohne innerHTML: Texte landen immer als Text im Dokument, nie als HTML
const SVG = "http://www.w3.org/2000/svg";

export function el(tag, attribute = {}, ...kinder) {
  const knoten = document.createElement(tag);
  for (const [name, wert] of Object.entries(attribute)) {
    if (wert === undefined || wert === null || wert === false) continue;
    if (name.startsWith("on")) knoten.addEventListener(name.slice(2), wert);
    else knoten.setAttribute(name, wert === true ? "" : wert);
  }
  knoten.append(...kinder.flat().filter((k) => k !== undefined && k !== null && k !== false));
  return knoten;
}

// Symbol aus dem Sprite; ohne eigenen Text, den trägt die Umgebung
export function symbol(name, klasse = "symbol") {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", klasse);
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG, "use");
  use.setAttribute("href", `/symbole.svg#${name}`);
  svg.append(use);
  return svg;
}
