import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import geohash from "ngeohash";
import { db } from "./admin.js";
import { RAYONS_KM } from "./alertesDemandes.js";

// Carte des zones couvertes (accueil). Chaque heure, les domiciles des
// déneigeurs sont ramenés au centre de leur case (environ 1 km), puis chaque
// case dont le centre est à l'intérieur de leur rayon d'opération est
// couverte. Seules les cases à portée d'au moins MINIMUM_DENEIGEURS sont
// publiées, avec un niveau (2, ou 3 pour « 3 ou plus ») : une zone couverte
// par un seul déneigeur laisserait deviner son secteur. Jamais un compte, une
// adresse ni une position exacte. Un seul document, lisible par tous
// (firestore.rules), écrit seulement ici. Les jeunes déneigeurs ne sont pas
// comptés.
export const PAS_LAT = 0.009; // environ 1 km
export const PAS_LON = 0.013; // environ 1 km à la latitude de Québec
export const MINIMUM_DENEIGEURS = 2;
export const RAYON_PAR_DEFAUT_KM = 3; // rayon pas encore choisi
const ROLE_DENEIGEUR = "deneigeur_x";

const rad = (d) => (d * Math.PI) / 180;
function distanceKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
const centre = (i, j) => ({ lat: (i + 0.5) * PAS_LAT, lon: (j + 0.5) * PAS_LON });

// domiciles : [{ lat, lon, rayonKm, ville? }] → [[i, j, niveau]] (cases
// publiables) ; avec `parVille`, la ville majoritaire de chaque case aussi.
export function zonesCouvertes(domiciles, minimum = MINIMUM_DENEIGEURS, parVille = null) {
  const compte = new Map();
  const villes = new Map();
  for (const d of domiciles) {
    const i0 = Math.floor(d.lat / PAS_LAT);
    const j0 = Math.floor(d.lon / PAS_LON);
    const c0 = centre(i0, j0);
    const portee = Math.ceil(d.rayonKm) + 1;
    for (let i = i0 - portee; i <= i0 + portee; i++) {
      for (let j = j0 - portee; j <= j0 + portee; j++) {
        if (distanceKm(c0, centre(i, j)) > d.rayonKm) continue;
        const cle = `${i},${j}`;
        compte.set(cle, (compte.get(cle) ?? 0) + 1);
        if (parVille && d.ville) {
          const v = villes.get(cle) ?? new Map();
          v.set(d.ville, (v.get(d.ville) ?? 0) + 1);
          villes.set(cle, v);
        }
      }
    }
  }
  if (parVille) {
    for (const [cle, n] of compte) {
      if (n < minimum || !villes.has(cle)) continue;
      const [nom] = [...villes.get(cle).entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"))[0];
      parVille.set(cle, nom);
    }
  }
  return [...compte.entries()]
    .filter(([, n]) => n >= minimum)
    .map(([cle, n]) => [...cle.split(",").map(Number), Math.min(n, 3)])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

// Filtre de la carte : chaque ville qui a au moins une case publiée, avec le
// cadre de ses cases (indices de case), la plus couverte en premier.
export function villesCouvertes(cellules, parVille) {
  const cadres = new Map();
  for (const [i, j] of cellules) {
    const nom = parVille.get(`${i},${j}`);
    if (!nom) continue;
    const c = cadres.get(nom) ?? { nom, i0: i, j0: j, i1: i, j1: j, cases: 0 };
    Object.assign(c, { i0: Math.min(c.i0, i), j0: Math.min(c.j0, j), i1: Math.max(c.i1, i), j1: Math.max(c.j1, j), cases: c.cases + 1 });
    cadres.set(nom, c);
  }
  return [...cadres.values()].sort((a, b) => b.cases - a.cases || a.nom.localeCompare(b.nom, "fr"));
}

export async function publierCouvertureMaintenant() {
  const snap = await db
    .collection("users")
    .where("role", "array-contains", ROLE_DENEIGEUR)
    .select("addressGeohash", "rayonKm", "parentId", "suspect", "compteFerme", "ville")
    .get();
  const domiciles = [];
  for (const doc of snap.docs) {
    const u = doc.data();
    if (!u.addressGeohash || u.parentId || u.suspect || u.compteFerme) continue;
    const { latitude, longitude } = geohash.decode(u.addressGeohash);
    domiciles.push({ lat: latitude, lon: longitude, rayonKm: RAYONS_KM.includes(u.rayonKm) ? u.rayonKm : RAYON_PAR_DEFAUT_KM, ville: u.ville });
  }
  const parVille = new Map();
  const cellules = zonesCouvertes(domiciles, MINIMUM_DENEIGEURS, parVille);
  const villes = villesCouvertes(cellules, parVille);
  await db.doc("statsPubliques/couverture").set({
    cellules: cellules.flat(),
    pasLat: PAS_LAT,
    pasLon: PAS_LON,
    minimum: MINIMUM_DENEIGEURS,
    villes,
    majAt: FieldValue.serverTimestamp(),
  });
  return { deneigeurs: domiciles.length, cellules: cellules.length };
}

export const publierCouverture = onSchedule(
  { schedule: "every 60 minutes", timeZone: "America/Toronto", region: "northamerica-northeast1" },
  async () => {
    const r = await publierCouvertureMaintenant();
    logger.info(`Couverture : ${r.cellules} case(s) publiée(s), ${r.deneigeurs} déneigeur(s) pris en compte.`);
  },
);
