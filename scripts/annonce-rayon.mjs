// Annonce unique aux déneigeurs (4 décembre 2026) : rayon d'opération
// obligatoire et programme des jeunes déneigeurs. Lancée à la main par le
// workflow « Annonce du rayon d'opération » :
//   MODE=apercu : une copie [TEST] au compte admin (ADMIN_UIDS) seulement ;
//   MODE=envoi  : tous les déneigeurs de production (une clé d'unicité par
//                 compte : un second lancement n'envoie rien en double).
// Journaux publics : des totaux seulement, jamais une adresse ni un UID.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { echapperHtml, envoyerCourriel, gabaritCourriel } from "../functions/src/courriels.js";

if (process.env.GCLOUD_PROJECT !== "snowro-app") throw new Error("Production seulement (snowro-app).");
const MODE = process.env.MODE;
if (!["apercu", "envoi"].includes(MODE)) throw new Error("MODE : apercu ou envoi.");

const URL_SITE = "https://snowro.com";
const bouton = (lien, texte) =>
  `<a href="${echapperHtml(lien)}" style="display:inline-block;background:#9E4E23;color:#FFFDF8;font-weight:700;text-decoration:none;padding:14px 22px;border-radius:12px;">${echapperHtml(texte)}</a>`;

export function courrielAnnonce(prenom) {
  const bonjour = prenom ? `Bonjour ${prenom},` : "Bonjour,";
  const lienRayon = `${URL_SITE}/parametres#rayon`;
  const lienJeunes = `${URL_SITE}/#jeunes`;
  const p = {
    intro: "Snowro a deux nouveautés pour vous.",
    rayon1: "Vous choisissez maintenant la distance que vous acceptez de parcourir depuis votre adresse : 1, 2, 3, 5, 10 ou 20 km. Vous recevez seulement les demandes à l'intérieur de ce rayon, donc moins d'avis pour des demandes trop loin de chez vous.",
    rayon2: "Ce choix est maintenant obligatoire : tant qu'il n'est pas fait, la liste des demandes reste masquée dans votre tableau de bord. Ça prend dix secondes.",
    jeunes: "Vous avez un jeune de 14 à 17 ans qui aimerait se faire un peu d'argent ? Vous pouvez l'inviter depuis vos Paramètres. Vous fixez ses règles (heures, distance autour de la maison, nombre de demandes par jour), vous êtes avisé de chaque demande qu'il accepte, et ses paiements sont versés dans votre compte.",
    merci: "Merci de faire partie des premiers déneigeurs de quartier de Snowro.",
  };
  return {
    sujet: "Nouveau : choisissez votre rayon d'opération",
    html: gabaritCourriel({
      titre: "Deux nouveautés pour vous",
      paragraphes: [
        echapperHtml(bonjour),
        echapperHtml(p.intro),
        `<strong>1. Votre rayon d'opération</strong><br>${echapperHtml(p.rayon1)}`,
        echapperHtml(p.rayon2),
        bouton(lienRayon, "Choisir mon rayon"),
        `<strong>2. Vos ados peuvent déneiger avec vous</strong><br>${echapperHtml(p.jeunes)}`,
        `<a href="${echapperHtml(lienJeunes)}" style="color:#9E4E23;font-weight:700;">En savoir plus</a>`,
        echapperHtml(p.merci),
        "Jonathan Parent, fondateur<br>Snowro",
      ],
      piedDePage: "Vous recevez ce courriel parce que vous êtes inscrit comme déneigeur de quartier sur Snowro.",
    }),
    texte: [
      bonjour, p.intro, "1. Votre rayon d'opération", p.rayon1, p.rayon2, `Choisir mon rayon : ${lienRayon}`,
      "2. Vos ados peuvent déneiger avec vous", p.jeunes, `En savoir plus : ${lienJeunes}`, p.merci,
      "Jonathan Parent, fondateur\nSnowro",
    ].join("\n\n"),
  };
}

const exiger = createRequire(new URL("../functions/package.json", import.meta.url));
const { initializeApp } = exiger("firebase-admin/app");
const { getAuth } = exiger("firebase-admin/auth");
const { GoogleAuth } = exiger("google-auth-library");
const client = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
const app = initializeApp(
  { projectId: "snowro-app", credential: { getAccessToken: async () => ({ access_token: (await client.getAccessToken()).token, expires_in: 3000 }) } },
  "annonce",
);
const prenomDe = (nom) => String(nom ?? "").trim().split(/\s+/)[0] ?? "";

if (MODE === "apercu") {
  const env = readFileSync(new URL("../functions/.env.snowro-app", import.meta.url), "utf8");
  const uid = env.match(/^ADMIN_UIDS=([^,\s]+)/m)?.[1];
  const admin = await getAuth(app).getUser(uid);
  const c = courrielAnnonce(prenomDe(admin.displayName));
  await envoyerCourriel({ a: admin.email, sujet: `[TEST] ${c.sujet}`, html: c.html, texte: c.texte, type: "apercu_annonce_rayon" });
  console.log("Copie [TEST] envoyée au compte admin.");
  process.exit(0);
}

// Envoi : même contournement que l'analyse des comptes pour Firestore.
const fichierIdentifiants = process.env.GOOGLE_APPLICATION_CREDENTIALS;
delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
const { db } = await import("../functions/src/admin.js");
if (fichierIdentifiants) process.env.GOOGLE_APPLICATION_CREDENTIALS = fichierIdentifiants;
const snap = await db.collection("users").where("role", "array-contains", "deneigeur_x").get();
let envoyes = 0;
let ignores = 0;
let echecs = 0;
for (const d of snap.docs) {
  const u = d.data();
  if (u.parentId || u.suspect || u.compteFerme) { ignores++; continue; }
  const compte = await getAuth(app).getUser(d.id).catch(() => null);
  const courriel = compte?.email ?? u.email;
  if (!courriel) { ignores++; continue; }
  const c = courrielAnnonce(prenomDe(u.displayName ?? compte?.displayName));
  try {
    await envoyerCourriel({ a: courriel, sujet: c.sujet, html: c.html, texte: c.texte, cleIdempotence: `annonce-rayon-${d.id}`, type: "annonce_rayon" });
    envoyes++;
  } catch {
    echecs++;
  }
  await new Promise((r) => setTimeout(r, 600));
}
console.log(`Déneigeurs : ${snap.size} ; envoyés : ${envoyes} ; ignorés : ${ignores} ; échecs : ${echecs}.`);
process.exit(echecs ? 1 : 0);
