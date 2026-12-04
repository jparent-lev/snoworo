// Règles des mots de passe : 8 caractères au moins, dont au moins un chiffre.
// Les mêmes règles sont imposées par Firebase Authentication (console,
// Paramètres, Règles relatives aux mots de passe), qui les vérifie aussi côté
// serveur à l'inscription et au changement de mot de passe. Les mots de passe
// existants restent valides à la connexion.
export const LONGUEUR_MIN = 8;

export const EXIGENCES = [
  { cle: "longueur", libelle: `${LONGUEUR_MIN} caractères ou plus`, test: (m) => m.length >= LONGUEUR_MIN },
  { cle: "chiffre", libelle: "au moins un chiffre", test: (m) => /\d/.test(m) },
];

export const motDePasseValide = (m) => EXIGENCES.every((e) => e.test(m));

export const MESSAGE_REGLES = `Le mot de passe doit contenir au moins ${LONGUEUR_MIN} caractères, dont un chiffre.`;
export const MESSAGE_REGLES_TU = `Ton mot de passe doit contenir au moins ${LONGUEUR_MIN} caractères, dont un chiffre.`;

// Erreurs de Firebase liées à la règle (règle de la console ou ancienne
// limite de 6 caractères).
export const erreurRegles = (code) => code === "auth/weak-password" || code === "auth/password-does-not-meet-requirements";
