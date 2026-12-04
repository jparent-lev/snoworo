// Simulation de la carte des zones couvertes (accueil, test seulement), à
// partir des déneigeurs inscrits en production. Lecture seule, lancée à la
// main par le workflow « Simulation de couverture ». Journaux publics : des
// totaux seulement. Le fichier produit (artefact d'un jour) ne contient que
// des cases d'environ 1 km et un niveau de couverture (scripts/couverture.mjs).
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { zonesCouvertes, PAS_LAT, PAS_LON } from "./couverture.mjs";

const exiger = createRequire(new URL("../functions/package.json", import.meta.url));
const geohash = exiger("ngeohash");

if (process.env.GCLOUD_PROJECT !== "snowro-app") throw new Error("Production seulement (snowro-app).");
// Même contournement que l'analyse des comptes : firebase-admin 12 ne lit pas
// les identifiants de la fédération GitHub à l'initialisation.
const fichierIdentifiants = process.env.GOOGLE_APPLICATION_CREDENTIALS;
delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
const { db } = await import("../functions/src/admin.js");
if (fichierIdentifiants) process.env.GOOGLE_APPLICATION_CREDENTIALS = fichierIdentifiants;

const RAYON_KM = Number(process.env.RAYON_KM || 3);
const snap = await db.collection("users").where("role", "array-contains", "deneigeur_x").get();
const positions = [];
let sansAdresse = 0;
let exclus = 0;
for (const d of snap.docs) {
  const u = d.data();
  if (u.suspect || u.compteFerme) { exclus++; continue; }
  if (!u.addressGeohash) { sansAdresse++; continue; }
  const { latitude, longitude } = geohash.decode(u.addressGeohash);
  positions.push({ lat: latitude, lon: longitude });
}
const cellules = zonesCouvertes(positions, RAYON_KM);
writeFileSync(
  "couverture.json",
  JSON.stringify({ genereLe: new Date().toISOString().slice(0, 10), rayonKm: RAYON_KM, pasLat: PAS_LAT, pasLon: PAS_LON, cellules }),
);
const parNiveau = [1, 2, 3].map((n) => cellules.filter((c) => c[2] === n).length);
console.log(`Déneigeurs : ${snap.size} (avec adresse : ${positions.length}, sans adresse : ${sansAdresse}, exclus : ${exclus}).`);
console.log(`Cases couvertes (rayon ${RAYON_KM} km) : ${cellules.length} (1 déneigeur : ${parNiveau[0]}, 2 : ${parNiveau[1]}, 3 ou plus : ${parNiveau[2]}).`);
