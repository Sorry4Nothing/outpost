// WGS84 nach Landeskoordinaten LV95, Näherungsformel von swisstopo (auf etwa 1 m genau, nur in der Schweiz)
export function lv95(lon, lat) {
  const b = (lat * 3600 - 169028.66) / 10000;
  const l = (lon * 3600 - 26782.5) / 10000;
  return [
    2600072.37 + 211455.93 * l - 10938.51 * l * b - 0.36 * l * b ** 2 - 44.54 * l ** 3,
    1200147.07 + 308807.95 * b + 3745.25 * l ** 2 + 76.63 * b ** 2 - 194.56 * l ** 2 * b + 119.79 * b ** 3,
  ];
}

// «2'600'000 / 1'200'000»
export const koordinaten = (lon, lat) =>
  lv95(lon, lat)
    .map((wert) => String(Math.round(wert)).replace(/\B(?=(\d{3})+$)/g, "'"))
    .join(" / ");
