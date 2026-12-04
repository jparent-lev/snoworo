// Agrégation des zones couvertes par les déneigeurs, pure et testable.
// Chaque domicile est d'abord ramené au centre de sa case (environ 1 km),
// puis chaque case dont le centre est à moins de `rayonKm` est couverte.
// Résultat : seulement des cases et un niveau (1, 2, 3 = « 3 ou plus »),
// jamais un compte, une adresse ni une position exacte.
export const PAS_LAT = 0.009; // environ 1 km
export const PAS_LON = 0.013; // environ 1 km à la latitude de Québec

const rad = (d) => (d * Math.PI) / 180;
function distanceKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
const centre = (i, j) => ({ lat: (i + 0.5) * PAS_LAT, lon: (j + 0.5) * PAS_LON });

export function zonesCouvertes(positions, rayonKm = 3) {
  const domiciles = positions.map((p) => [Math.floor(p.lat / PAS_LAT), Math.floor(p.lon / PAS_LON)]);
  const portee = [Math.ceil(rayonKm / 1) + 1, Math.ceil(rayonKm / 1) + 1];
  const compte = new Map();
  for (const [i0, j0] of domiciles) {
    const c0 = centre(i0, j0);
    for (let i = i0 - portee[0]; i <= i0 + portee[0]; i++) {
      for (let j = j0 - portee[1]; j <= j0 + portee[1]; j++) {
        if (distanceKm(c0, centre(i, j)) > rayonKm) continue;
        const cle = `${i},${j}`;
        compte.set(cle, (compte.get(cle) ?? 0) + 1);
      }
    }
  }
  return [...compte.entries()]
    .map(([cle, n]) => [...cle.split(",").map(Number), Math.min(n, 3)])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
