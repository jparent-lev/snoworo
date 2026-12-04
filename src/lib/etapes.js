import { PAIEMENT_REEL, profilStripe } from "./paiements";
import { ROLE_DENEIGEUR } from "./mode";
import { rayonRequis, rayonValide } from "./rayon";

const TEXTOS = import.meta.env.VITE_TEXTOS === "1";

// Étapes de démarrage du déneigeur, affichées tant qu'une étape obligatoire
// manque (tableau de bord) et signalées sur le lien « Paramètres » de
// l'en-tête. Chaque étape mène à sa section des paramètres (ancre).
// Le client n'a aucune étape obligatoire : sa carte est demandée à la
// publication de sa première demande.
export function etapesDemarrage(profile) {
  if (!(profile?.role ?? []).includes(ROLE_DENEIGEUR)) return [];
  const statut = profilStripe(profile)?.connectStatus ?? "non_demarre";
  return [
    {
      cle: "adresse",
      titre: "Ajouter votre adresse de service",
      detail: "Elle détermine votre ville : vous ne voyez que les demandes de votre ville.",
      fait: Boolean(profile.villeGeoId),
      requis: true,
      lien: "/parametres#adresse",
      action: "Ajouter mon adresse",
    },
    // Obligatoire depuis décembre 2026 : sans rayon, la liste des demandes
    // reste masquée (les avis par courriel continuent pour toute la ville).
    rayonRequis(profile) && {
      cle: "rayon",
      titre: "Choisir votre rayon d'opération",
      detail: "La distance que vous acceptez de parcourir depuis votre adresse : vous voyez seulement les demandes à l'intérieur.",
      fait: rayonValide(profile.rayonKm),
      requis: true,
      lien: "/parametres#rayon",
      action: "Choisir mon rayon",
    },
    // Jeune déneigeur : les paiements vont au compte de son parent.
    PAIEMENT_REEL && !profile.parentId && {
      cle: "versement",
      titre: "Configurer votre compte de versement",
      detail:
        statut === "non_demarre"
          ? "Stripe vérifie votre identité et votre compte bancaire, une seule fois. L'argent de vos demandes y est versé."
          : "Commencé : terminez l'inscription chez Stripe (identité, compte bancaire).",
      fait: statut === "actif",
      requis: true,
      lien: "/parametres#paiement",
      action: statut === "non_demarre" ? "Configurer" : "Terminer",
    },
    TEXTOS && {
      cle: "cellulaire",
      titre: "Vérifier votre cellulaire",
      detail: "Facultatif : pour recevoir un texto dès qu'une demande est publiée près de chez vous.",
      fait: Boolean(profile.telephoneVerifie),
      requis: false,
      lien: "/parametres#cellulaire",
      action: "Ajouter mon cellulaire",
    },
  ].filter(Boolean);
}

export const etapesRequisesManquantes = (profile) => etapesDemarrage(profile).filter((e) => e.requis && !e.fait).length;
