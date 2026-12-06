// Tastenkürzel der Simulation (Alt+Umschalt; Ctrl+Alt ist auf Schweizer Tastaturen AltGr)
const senden = (aktion) =>
  fetch("/sim/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(aktion) });
const lesen = () => fetch("/sim/api").then((r) => r.json());

const NETZE = ["keins", "wlan", "kabel"];

window.addEventListener("keydown", async (e) => {
  if (!e.altKey || !e.shiftKey || e.repeat) return;
  const ziffer = /^Digit(\d)$/.exec(e.code)?.[1];
  if (!ziffer && !["KeyS", "KeyN", "KeyF", "KeyP"].includes(e.code)) return;
  e.preventDefault();
  if (e.code === "KeyS") return senden({ art: "sync" });
  if (e.code === "KeyP") return senden({ art: "strom" });
  const s = await lesen();
  if (e.code === "KeyN") return senden({ art: "netz", netz: NETZE[(NETZE.indexOf(s.netz) + 1) % NETZE.length] });
  if (e.code === "KeyF") return senden({ art: "fehler", an: !s.fehler });
  const person = ziffer === "0" ? "unbekannt" : s.personen[Number(ziffer) - 1]?.id;
  if (person) senden({ art: "finger", person });
});
