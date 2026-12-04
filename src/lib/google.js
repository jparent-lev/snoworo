import {
  GoogleAuthProvider,
  getAdditionalUserInfo,
  linkWithPopup,
  signInWithPopup,
  signInWithRedirect,
} from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { auth, db } from "./firebase";
import { mesurer } from "./mesure";

// « Continuer avec Google » (VITE_CONNEXION_GOOGLE). Un compte existant avec
// la même adresse Gmail retrouve ses données : Firebase relie la connexion
// Google au compte. La fiche d'un nouveau compte est créée par onUserCreate
// (Cloud Function) ; le choix Client / Déneigeur se fait au tableau de bord.
export const CONNEXION_GOOGLE = import.meta.env.VITE_CONNEXION_GOOGLE === "1";

const fournisseur = () => {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: "select_account" });
  return p;
};

// Renvoie true si la connexion est faite, false si la personne a fermé la
// fenêtre ; lance une erreur avec un message en français sinon.
export async function continuerAvecGoogle() {
  try {
    const resultat = await signInWithPopup(auth, fournisseur());
    const nouveau = getAdditionalUserInfo(resultat)?.isNewUser;
    if (nouveau) {
      // merge : onUserCreate complète la fiche sans toucher aux rôles.
      await setDoc(doc(db, "users", resultat.user.uid), { displayName: resultat.user.displayName ?? "" }, { merge: true });
    }
    mesurer(nouveau ? "sign_up" : "login", { method: "google" });
    return true;
  } catch (err) {
    if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") return false;
    if (err.code === "auth/popup-blocked") {
      await signInWithRedirect(auth, fournisseur());
      return false;
    }
    throw new Error(messageGoogle(err.code));
  }
}

// Paramètres : relier Google à un compte créé avec un mot de passe.
export async function relierGoogle() {
  try {
    await linkWithPopup(auth.currentUser, fournisseur());
    return true;
  } catch (err) {
    if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") return false;
    throw new Error(messageGoogle(err.code));
  }
}

export const estRelieGoogle = (user) => Boolean(user?.providerData?.some((p) => p.providerId === "google.com"));

function messageGoogle(code) {
  switch (code) {
    case "auth/account-exists-with-different-credential":
      return "Un compte Snowro existe déjà avec ce courriel. Connectez-vous avec votre mot de passe, puis reliez Google dans vos paramètres.";
    case "auth/credential-already-in-use":
    case "auth/provider-already-linked":
      return "Ce compte Google est déjà relié à un compte Snowro.";
    case "auth/user-disabled":
      return "Ce compte est désactivé. Écrivez-nous si vous croyez que c'est une erreur.";
    default:
      return "La connexion avec Google n'a pas fonctionné. Réessayez, ou utilisez votre courriel.";
  }
}
