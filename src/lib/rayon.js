// Rayon d'opération du déneigeur : la distance qu'il accepte de parcourir
// depuis son adresse de service. Il filtre les demandes de son tableau de bord
// et les avis de nouvelles demandes (functions/src/alertesDemandes.js).
// Mêmes valeurs dans firestore.rules (validation de users.rayonKm).
export const RAYONS_KM = [1, 2, 3, 5, 10, 20];

export const rayonValide = (r) => RAYONS_KM.includes(r);

// Le jeune déneigeur a le rayon fixé par son parent (jeune.regles.rayonKm).
export const rayonRequis = (profile) => !profile?.parentId;

export const libelleRayon = (km) => `${km} km`;
