// Welche Rechte jemand hat, sagt der Server (GET /api/koffer/ich); die Namen stehen in openapi.yaml.
// Das hier ist nur Anzeige: Fehlt ein Recht, fehlt der Knopf. Durchsetzen muss es der Server.
export const darf = (person, recht) => person?.rechte?.includes(recht) ?? false;
