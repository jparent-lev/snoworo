import { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { doc, setDoc } from "firebase/firestore";
import { signOut } from "firebase/auth";
import { auth, db } from "../lib/firebase";
import { ChoixRoles, Modale } from "./tableau/elements";
import { ROLE_CLIENT, ROLE_DENEIGEUR } from "../lib/mode";
import "./tableau/Tableau.css";
import { useAuth } from "../context/AuthContext";
import { grantConsent, revokeConsent } from "../lib/consents";
import { mettreAJourAdresseParPosition, mettreAJourAdresseParSaisie } from "../lib/adresse";
import { encoderGeohash } from "../lib/geo";
import { messageErreur } from "../lib/cycleDemande";
import {
  profilStripe,
  STATUTS_CONNECT,
  PAIEMENT_REEL,
  libelleCarte,
  lienCompteDeneigeur,
  synchroniserCompteDeneigeur,
} from "../lib/paiements";
import CarteDePaiement from "../components/CarteDePaiement";
import { fermerCompte, messageFermeture } from "../lib/compte";
import { envoyerCodeTelephone, formaterNumero, messageTelephone, retirerTelephone, verifierCodeTelephone } from "../lib/telephone";
import ChampAdresse from "../components/ChampAdresse";
import SectionJeunes from "../components/SectionJeunes";
import { JEUNES_PILOTE, resumeRegles } from "../lib/jeunes";
import LieuAdresse from "../components/LieuAdresse";
import { LIEU_VIDE, ajouterAdresse, ecouterCarnet, erreurLieu, libelleLien, supprimerAdresse } from "../lib/carnet";
import "./Parametres.css";
import "../components/Rangee.css";
import Pastille from "../components/Pastille";
import { messageServeur } from "../lib/erreurs";
import { RAYONS_KM, libelleRayon, rayonValide } from "../lib/rayon";
import { CONNEXION_GOOGLE, estRelieGoogle, relierGoogle } from "../lib/google";
import { LogoGoogle } from "../components/BoutonGoogle";

// Les consentements liés à Snowro Pro (zonesAgregees, offresCiblees) sont
// masqués jusqu'à la V2 : le modèle de données et les functions les gèrent
// toujours, il suffira de remettre les deux entrées ici et dans la politique
// de confidentialité (Confidentialite.jsx) pour les réactiver.
// Textos : section et consentement affichés si VITE_TEXTOS=1 (.env.test, .env.production).
const TEXTOS = import.meta.env.VITE_TEXTOS === "1";

const CONSENTS = [
  TEXTOS && {
    type: "notificationsSMS",
    titre: "Notifications SMS",
    // Texte de la version 2 (functions/src/consentVersions.js) : un accord
    // donné à une version antérieure est redemandé.
    version: 2,
    exigeTelephone: true,
    description:
      "Recevez un texto quand une demande est publiée près de chez vous (déneigeurs), quand votre demande est acceptée ou faite, et quand l'autre personne vous écrit. Votre numéro est vérifié par un code.",
  },
].filter(Boolean);

const ADRESSE_VIDE = { texte: "", placeId: null, libelle: null };

export default function Parametres() {
  const { user, profile } = useAuth();
  const consentSms = profile?.consents?.notificationsSMS;
  const smsActifs = Boolean(consentSms?.granted && (consentSms.version ?? 0) >= 2 && profile?.telephoneVerifie);
  const [enCours, setEnCours] = useState(null);
  const [erreurConsent, setErreurConsent] = useState(null);
  const [erreurAdresse, setErreurAdresse] = useState(null);
  const [majAdresseEnCours, setMajAdresseEnCours] = useState(false);
  const [adresse, setAdresse] = useState(ADRESSE_VIDE);
  const [adresseManuelle, setAdresseManuelle] = useState(false);
  const [adresseEnregistree, setAdresseEnregistree] = useState(null);
  // Adresse déjà enregistrée : le formulaire reste replié derrière « Changer
  // d'adresse », sinon il laisse croire que rien n'a été enregistré.
  const [modifierAdresse, setModifierAdresse] = useState(false);

  async function basculer(type, accorde) {
    setEnCours(type);
    setErreurConsent(null);
    try {
      if (accorde) await revokeConsent(type);
      else await grantConsent(type);
    } catch (err) {
      setErreurConsent(messageTelephone(err));
    } finally {
      setEnCours(null);
    }
  }

  function mettreAJourParPosition() {
    if (!navigator.geolocation) {
      setErreurAdresse("La géolocalisation n'est pas disponible sur cet appareil.");
      return;
    }
    setErreurAdresse(null);
    setMajAdresseEnCours(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const hash = encoderGeohash(pos.coords.latitude, pos.coords.longitude);
          await mettreAJourAdresseParPosition(hash);
          setAdresseEnregistree("votre position actuelle");
          setModifierAdresse(false);
        } catch {
          setErreurAdresse("Impossible de déterminer votre ville à partir de cette position. Réessayez, ou entrez votre adresse manuellement.");
        } finally {
          setMajAdresseEnCours(false);
        }
      },
      () => {
        setErreurAdresse("Localisation refusée ou indisponible : entrez votre adresse manuellement ci-dessous.");
        setMajAdresseEnCours(false);
      },
      { timeout: 10000 },
    );
  }

  // Comme pour une demande : une suggestion choisie, ou l'adresse écrite au
  // complet (« pas dans la liste »), que le serveur vérifie.
  const adresseManquante = !adresse.placeId && (!adresseManuelle || adresse.texte.trim().length < 8);

  async function mettreAJourParSaisie(e) {
    e.preventDefault();
    if (adresseManquante) {
      setErreurAdresse(
        adresseManuelle
          ? "Écrivez l'adresse au complet, avec le numéro civique."
          : "Choisissez votre adresse dans la liste de suggestions.",
      );
      return;
    }
    setErreurAdresse(null);
    setMajAdresseEnCours(true);
    try {
      await mettreAJourAdresseParSaisie(adresse);
      setAdresseEnregistree(adresse.placeId ? adresse.libelle : adresse.texte.trim());
      setAdresse(ADRESSE_VIDE);
      setAdresseManuelle(false);
      setModifierAdresse(false);
    } catch (err) {
      setErreurAdresse(
        err?.code === "functions/invalid-argument" ? messageServeur(err) : "Adresse introuvable. Vérifiez l'adresse et réessayez.",
      );
    } finally {
      setMajAdresseEnCours(false);
    }
  }

  // Lien d'une étape de démarrage (/parametres#paiement) : défile jusqu'à la
  // section une fois le profil chargé.
  const { hash } = useLocation();
  const profilCharge = Boolean(profile);
  useEffect(() => {
    if (!hash || !profilCharge) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [hash, profilCharge]);

  if (!profile) return null;

  const roles = profile.role ?? [];
  const alertesActives = profile.alertesDemandesCourriel !== false;
  const changerRoles = (r) => r.length && setDoc(doc(db, "users", user.uid), { role: r }, { merge: true });

  return (
    <div className="parametres__page">
      {profile.parentId ? (
        <>
          <h1>Ton compte de jeune déneigeur</h1>
          <div className="parametres__compte-jeune">
            <p>
              Ton compte est lié à celui de ton parent. Tu déneiges près de la maison : {resumeRegles(profile.jeune?.regles)}.
              Ton parent est avisé à chaque demande que tu acceptes, et les paiements arrivent dans son compte.
            </p>
            {profile.ville && <p className="parametres__meta">Secteur : {profile.ville}, celui de la maison.</p>}
          </div>
        </>
      ) : (
        <>
          <h1>Comment vous utilisez Snowro</h1>
          <p className="parametres__intro">Vous pouvez avoir les deux rôles : une bascule Client / Déneigeur apparaît alors en haut de la page.</p>
          <ChoixRoles valeur={roles} onChange={changerRoles} />
        </>
      )}

      {roles.includes(ROLE_DENEIGEUR) && !profile.parentId && (
        <>
      <h1 id="adresse">Votre adresse de service</h1>
      <p className="parametres__intro">
        Elle détermine votre ville et le centre de votre rayon d'opération : vous ne voyez jamais une demande
        hors de votre ville, même si la distance semble raisonnable.
      </p>

      <div className="parametres__item parametres__item--adresse">
        <div className="parametres__item-texte">
          <h3>{profile.ville ? profile.ville : "Aucune adresse enregistrée"}</h3>
          {profile.ville ? (
            <>
              <Pastille ton="ok">Enregistrée{profile.postalCodePrefix ? ` · secteur ${profile.postalCodePrefix}` : ""}</Pastille>
              <p>Vous voyez les demandes ouvertes dans cette ville, avec leur distance de chez vous.</p>
              <p className="parametres__meta">
                Pour votre vie privée, nous gardons seulement la ville, le secteur et une position approximative,
                jamais l'adresse exacte : c'est pourquoi elle ne s'affiche pas ici.
              </p>
            </>
          ) : (
            <p>Ajoutez votre adresse pour voir les demandes près de chez vous.</p>
          )}
          {adresseEnregistree && <p className="champ-adresse__ok">✓ Mise à jour à partir de : {adresseEnregistree}</p>}
          {erreurAdresse && <p className="message-erreur" role="alert">{erreurAdresse}</p>}
        </div>
        {profile.ville && !modifierAdresse ? (
          <button type="button" className="btn btn--fantome" onClick={() => setModifierAdresse(true)} style={{ flex: "none" }}>
            Changer d'adresse
          </button>
        ) : (
          <button
            type="button"
            className="auth-form__bouton"
            onClick={mettreAJourParPosition}
            disabled={majAdresseEnCours}
            style={{ flex: "none" }}
          >
            {majAdresseEnCours ? "Localisation…" : "Utiliser ma position"}
          </button>
        )}
      </div>

      {(!profile.ville || modifierAdresse) && (
        <form className="parametres__adresse-manuelle" onSubmit={mettreAJourParSaisie} noValidate>
          <div className="auth-form__champ" style={{ flex: 1 }}>
            <span>{profile.ville ? "Ou entrez votre nouvelle adresse" : "Ou entrez votre adresse"}</span>
            <ChampAdresse
              valeur={adresse}
              onChange={setAdresse}
              manuel={adresseManuelle}
              onManuel={(m) => {
                setAdresseManuelle(m);
                setAdresse(ADRESSE_VIDE);
              }}
              disabled={majAdresseEnCours}
            />
          </div>
          <button type="submit" className="auth-form__bouton" disabled={majAdresseEnCours || !adresse.texte.trim()}>
            {majAdresseEnCours ? "Vérification…" : "Utiliser cette adresse"}
          </button>
          {profile.ville && (
            <button
              type="button"
              className="btn btn--lien"
              onClick={() => {
                setModifierAdresse(false);
                setAdresse(ADRESSE_VIDE);
                setErreurAdresse(null);
              }}
            >
              Annuler
            </button>
          )}
        </form>
      )}

      <SectionRayon uid={user.uid} rayonKm={profile.rayonKm} />

      {/* Avis de nouvelles demandes (avertirDeneigeursNouvelleDemande) : actifs
          par défaut, au plus un courriel toutes les 20 minutes. */}
      <div className="parametres__item">
        <div className="parametres__item-texte">
          <h3>Avis de nouvelles demandes par courriel</h3>
          <p>
            Un courriel quand une demande est publiée dans votre rayon (au plus un toutes les 20 minutes). Jamais
            l'adresse exacte : le quartier, la distance et le montant.
          </p>
        </div>
        <button
          type="button"
          className={`parametres__toggle ${alertesActives ? "parametres__toggle--actif" : ""}`}
          onClick={() => setDoc(doc(db, "users", user.uid), { alertesDemandesCourriel: !alertesActives }, { merge: true })}
          role="switch"
          aria-checked={alertesActives}
          aria-label="Avis de nouvelles demandes par courriel"
        >
          <span className="parametres__toggle-pastille" />
        </button>
      </div>

        </>
      )}

      {JEUNES_PILOTE && roles.includes(ROLE_DENEIGEUR) && !profile.parentId && <SectionJeunes profile={profile} />}

      {roles.includes(ROLE_CLIENT) && <SectionCarnet uid={user.uid} />}

      {PAIEMENT_REEL && !profile.parentId && <SectionPaiement profile={profile} deneigeur={roles.includes(ROLE_DENEIGEUR)} />}

      {TEXTOS && (
        <>
          <h1 id="cellulaire">Votre cellulaire</h1>
          <p className="parametres__intro">
            Vérifié une seule fois par un code, il sert aux avis par texto si vous les activez ci-dessous.
          </p>
          <SectionTelephone profile={profile} smsActifs={smsActifs} />
        </>
      )}

      {roles.length > 0 && (
        <div className="parametres__item" id="courriels">
          <div className="parametres__item-texte">
            <h3>Rappels pour compléter mon compte</h3>
            <p>
              Au plus trois courriels, seulement tant qu'il manque une étape à votre compte. Les avis liés à vos demandes
              ne sont pas touchés.
            </p>
          </div>
          <button
            type="button"
            className={`parametres__toggle ${profile.rappelsCompteCourriel !== false ? "parametres__toggle--actif" : ""}`}
            onClick={() => setDoc(doc(db, "users", user.uid), { rappelsCompteCourriel: profile.rappelsCompteCourriel === false }, { merge: true })}
            role="switch"
            aria-checked={profile.rappelsCompteCourriel !== false}
            aria-label="Rappels pour compléter mon compte"
          >
            <span className="parametres__toggle-pastille" />
          </button>
        </div>
      )}

      {CONNEXION_GOOGLE && <SectionGoogle user={user} />}

      {CONSENTS.length > 0 && (
        <>
          <h1>Vos consentements</h1>
          <p className="parametres__intro">
            Chaque consentement est indépendant, daté et révocable en tout temps, et le retrait est aussi simple
            que l'octroi.
          </p>

          <div className="parametres__liste">
            {CONSENTS.map((c) => {
              const etat = profile.consents?.[c.type];
              const accorde = Boolean(etat?.granted);
              const sansTelephone = c.exigeTelephone && !profile.telephoneVerifie;
              const ancienneVersion = accorde && c.version && (etat?.version ?? 0) < c.version;
              return (
                <div key={c.type} className="parametres__item">
                  <div className="parametres__item-texte">
                    <h3>{c.titre}</h3>
                    <p>{c.description}</p>
                    {sansTelephone && !accorde && <p className="parametres__meta">Vérifiez d'abord votre cellulaire ci-dessus.</p>}
                    {ancienneVersion ? (
                      <div className="parametres__nouvelle-version">
                        <p>
                          Le texte de ce consentement a changé depuis votre accord. Rien ne vous est envoyé tant que vous
                          n'acceptez pas le nouveau texte.
                        </p>
                        <button type="button" className="btn btn--principal" onClick={() => basculer(c.type, false)} disabled={enCours === c.type || sansTelephone}>
                          Accepter le nouveau texte
                        </button>
                      </div>
                    ) : (
                      etat?.grantedAt && (
                        <Pastille ton={accorde ? "ok" : "neutre"}>
                          {dateConsentement(accorde ? "Activé" : "Désactivé", accorde ? etat.grantedAt : etat.revokedAt ?? etat.grantedAt)}
                        </Pastille>
                      )
                    )}
                    {erreurConsent && enCours === null && c.type === "notificationsSMS" && (
                      <p className="message-erreur" role="alert">{erreurConsent}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    className={`parametres__toggle ${accorde ? "parametres__toggle--actif" : ""}`}
                    onClick={() => basculer(c.type, accorde)}
                    disabled={enCours === c.type || (sansTelephone && !accorde)}
                    role="switch"
                    aria-checked={accorde}
                    aria-label={c.titre}
                  >
                    <span className="parametres__toggle-pastille" />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      <SectionFermeture />
    </div>
  );
}

// Carte du client et compte de versement du déneigeur (Stripe).
function SectionPaiement({ profile, deneigeur }) {
  const [params, setParams] = useSearchParams();
  const [changerCarte, setChangerCarte] = useState(false);
  const [carteAjoutee, setCarteAjoutee] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [info, setInfo] = useState(null);
  // Avant le formulaire de Stripe : il parle d'« entreprise », ce qui laisse
  // croire qu'il en faut une (retour d'un déneigeur, novembre 2026).
  const [avantStripe, setAvantStripe] = useState(false);
  const carte = carteAjoutee ?? profilStripe(profile).carte;
  const statut = profilStripe(profile).connectStatus ?? "non_demarre";
  const infoStatut = STATUTS_CONNECT[statut] ?? STATUTS_CONNECT.en_attente;

  // Retour de Stripe (?stripe=retour ou ?stripe=reprendre) : met le statut à
  // jour sans attendre le webhook.
  const retourStripe = params.get("stripe");
  useEffect(() => {
    if (!retourStripe) return;
    synchroniserCompteDeneigeur()
      .catch(() => {})
      .finally(() => setParams({}, { replace: true }));
  }, [retourStripe, setParams]);

  // Inscription : même onglet (Stripe ramène à /parametres?stripe=retour).
  // Compte actif : le tableau de bord Express (connect.stripe.com) n'a pas de
  // lien de retour, il s'ouvre donc dans un nouvel onglet et Snowro reste
  // ouvert. L'onglet est ouvert tout de suite, pendant le clic, sinon le
  // navigateur bloquerait la fenêtre ouverte après l'appel au serveur.
  async function ouvrirStripe() {
    const onglet = statut === "actif" ? window.open("", "_blank") : null;
    setEnCours(true);
    setErreur(null);
    try {
      const { url, type } = await lienCompteDeneigeur();
      if (type === "tableau" && onglet) {
        onglet.opener = null;
        onglet.location.href = url;
        setEnCours(false);
        return;
      }
      if (type === "tableau" && statut !== "actif") {
        // Statut affiché en retard (le compte vient d'être activé chez
        // Stripe) : on ne quitte pas le site ; le serveur a mis connectStatus
        // à jour, la pastille passe à « Actif » et le bouton devient « Voir
        // mes versements ».
        setInfo("Votre compte de versement est actif. Vous pouvez maintenant accepter des demandes.");
        setEnCours(false);
        return;
      }
      onglet?.close();
      window.location.assign(url);
    } catch (err) {
      onglet?.close();
      setErreur(messageErreur(err));
      setEnCours(false);
    }
  }

  return (
    <>
      <h1 id="paiement">Paiement</h1>
      <div className="parametres__liste">
        <div className="parametres__item parametres__item--colonne">
          <div className="parametres__item-texte">
            <h3>Carte pour vos demandes</h3>
            {/* Même pastille que le compte de versement : on voit d'un coup d'œil que c'est en place. */}
            <Pastille ton={carte ? "ok" : "neutre"}>{carte ? "Enregistrée" : "Aucune carte"}</Pastille>
            <p>
              {carte
                ? `${libelleCarte(carte)}. Elle n'est prélevée que lorsqu'un déneigeur de quartier accepte votre demande.`
                : "Vous pourrez en ajouter une en publiant votre première demande."}
            </p>
          </div>
          {changerCarte ? (
            <CarteDePaiement
              onEnregistree={(c) => {
                setCarteAjoutee(c);
                setChangerCarte(false);
              }}
            />
          ) : (
            <button type="button" className="btn btn--fantome btn--petit" onClick={() => setChangerCarte(true)}>
              {carte ? "Changer de carte" : "Ajouter une carte"}
            </button>
          )}
        </div>

        {deneigeur && (
          <div className="parametres__item parametres__item--empile-mobile">
            <div className="parametres__item-texte">
              <h3>Compte de versement</h3>
              <Pastille ton={infoStatut.ton}>{infoStatut.pastille}</Pastille>
              <p>{infoStatut.texte}</p>
              <p className="parametres__meta">
                Géré par Stripe : identité et compte bancaire, une seule fois. <strong>Obligatoire pour accepter des demandes.</strong>
              </p>
              {info && <p className="champ-adresse__ok" role="status">{info}</p>}
              {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
            </div>
            <button
              type="button"
              className="auth-form__bouton"
              style={{ flex: "none" }}
              disabled={enCours}
              onClick={() => (statut === "actif" ? ouvrirStripe() : setAvantStripe(true))}
            >
              {enCours ? "Ouverture…" : statut === "actif" ? "Voir mes versements" : statut === "non_demarre" ? "Configurer" : "Continuer"}
            </button>
          </div>
        )}
      </div>
      {avantStripe && (
        <Modale titre="Avant de passer chez Stripe" onFermer={() => setAvantStripe(false)}>
          <p>
            Stripe, notre fournisseur de paiement, va vous poser quelques questions sur votre « entreprise ». Comme déneigeur
            de quartier, c'est simplement vous, comme travailleur autonome : <strong>aucune entreprise n'est requise.</strong>
          </p>
          <ul className="parametres__liste-fermeture">
            <li>Le site Web (snowro.com) et la description sont déjà remplis pour vous : vous pouvez les laisser tels quels.</li>
            <li>Pour le secteur d'activité, choisissez celui qui ressemble le plus au déneigement ou à l'entretien.</li>
            <li>Entrez ensuite votre identité et votre compte bancaire, une seule fois.</li>
          </ul>
          <div className="modale__actions">
            <button type="button" className="btn btn--fantome" onClick={() => setAvantStripe(false)}>
              Plus tard
            </button>
            <button
              type="button"
              className="btn btn--principal"
              data-autofocus
              onClick={() => {
                setAvantStripe(false);
                ouvrirStripe();
              }}
            >
              Continuer vers Stripe
            </button>
          </div>
        </Modale>
      )}
    </>
  );
}

// Loi 25 : la personne peut faire effacer ses renseignements elle-même.
function SectionFermeture() {
  const naviguer = useNavigate();
  const [ouverte, setOuverte] = useState(false);
  const [saisie, setSaisie] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  async function fermer(e) {
    e.preventDefault();
    setEnCours(true);
    setErreur(null);
    try {
      await fermerCompte();
      await signOut(auth).catch(() => {});
      naviguer("/", { replace: true });
    } catch (err) {
      setErreur(messageFermeture(err));
      setEnCours(false);
    }
  }

  function annuler() {
    if (enCours) return;
    setOuverte(false);
    setSaisie("");
    setErreur(null);
  }

  return (
    <div className="parametres__fermeture">
      <h2>Fermer mon compte</h2>
      <p>
        Vos renseignements sont effacés ou rendus anonymes, sauf le registre des paiements que la loi nous oblige à
        conserver 6 ans. Impossible tant qu'une demande est en cours ou qu'un paiement n'est pas terminé.
      </p>
      <button type="button" className="btn btn--fantome parametres__bouton-fermer" onClick={() => setOuverte(true)}>
        Fermer mon compte
      </button>
      {ouverte && (
        <Modale titre="Fermer votre compte ?" onFermer={annuler}>
          <p>Cette action est définitive. Nous effaçons :</p>
          <ul className="parametres__liste-fermeture">
            <li>votre profil, votre adresse et votre carte enregistrée;</li>
            <li>dans vos demandes publiées et acceptées : votre prénom, les adresses, les photos, les évaluations et les messages;</li>
          </ul>
          <p>Vos demandes encore ouvertes sont annulées. Vous pourrez créer un nouveau compte plus tard.</p>
          <form onSubmit={fermer} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <label>
              Écrivez FERMER pour confirmer
              <input value={saisie} onChange={(e) => setSaisie(e.target.value)} autoComplete="off" data-autofocus />
            </label>
            {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
            <div className="modale__actions">
              <button type="button" className="btn btn--fantome" onClick={annuler} disabled={enCours}>
                Garder mon compte
              </button>
              <button
                type="submit"
                className="btn btn--principal parametres__bouton-fermer-confirmer"
                disabled={enCours || saisie.trim().toUpperCase() !== "FERMER"}
              >
                {enCours ? "Fermeture…" : "Fermer définitivement"}
              </button>
            </div>
          </form>
        </Modale>
      )}
    </div>
  );
}

// « Mes adresses » (client) : chez soi, chez ses parents, chez des amis…
// Chaque ajout est formel : adresse vérifiée (numéro civique), lien et
// attestation d'autorisation datée (functions/src/carnet.js).
function SectionCarnet({ uid }) {
  const [adresses, setAdresses] = useState(null);
  const [ajout, setAjout] = useState(false);
  const [nom, setNom] = useState("");
  const [adresse, setAdresse] = useState(ADRESSE_VIDE);
  const [adresseManuelle, setAdresseManuelle] = useState(false);
  const [unite, setUnite] = useState("");
  const [lieu, setLieu] = useState(LIEU_VIDE);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [aRetirer, setARetirer] = useState(null);

  useEffect(() => ecouterCarnet(uid, setAdresses), [uid]);

  function fermer() {
    setAjout(false);
    setNom("");
    setAdresse(ADRESSE_VIDE);
    setUnite("");
    setLieu(LIEU_VIDE);
    setErreur(null);
  }

  async function enregistrer(e) {
    e.preventDefault();
    setErreur(null);
    const manque = !nom.trim()
      ? "Donnez un nom à cette adresse, par exemple « Maison » ou « Parents »."
      : !adresse.placeId && (!adresseManuelle || adresse.texte.trim().length < 8)
        ? adresseManuelle
          ? "Écrivez l'adresse au complet, avec le numéro civique."
          : "Choisissez l'adresse dans la liste des suggestions."
        : erreurLieu(lieu);
    if (manque) return setErreur(manque);
    setEnCours(true);
    try {
      await ajouterAdresse({
        nom: nom.trim(),
        ...(adresse.placeId ? { placeId: adresse.placeId } : { adresse: adresse.texte.trim() }),
        unite: unite.trim(),
        lien: lieu.lien,
        personneSurPlace: lieu.personneSurPlace.trim(),
        attestation: lieu.attestation,
      });
      fermer();
    } catch (err) {
      setErreur(messageErreur(err));
    } finally {
      setEnCours(false);
    }
  }

  async function retirer() {
    const a = aRetirer;
    setARetirer(null);
    try {
      await supprimerAdresse({ adresseId: a.id });
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }

  return (
    <>
      <h1 id="adresses">Mes adresses</h1>
      <p className="parametres__intro">
        Les adresses où vous faites déneiger : chez vous, chez vos parents, chez des amis. Choisissez-en une en
        publiant une demande. L'adresse exacte est montrée seulement au déneigeur qui accepte.
      </p>

      <div className="parametres__liste">
        {adresses?.map((a) => (
          <div key={a.id} className="parametres__item">
            <div className="parametres__item-texte">
              <h3>{a.nom}</h3>
              <p>{a.adresse}</p>
              <Pastille ton="ok">{libelleLien(a)}</Pastille>
              {a.attestation?.at && <p className="parametres__meta">{dateConsentement("Autorisation attestée", a.attestation.at)}</p>}
            </div>
            <button type="button" className="btn btn--lien" onClick={() => setARetirer(a)} style={{ flex: "none" }}>
              Retirer
            </button>
          </div>
        ))}
        {adresses?.length === 0 && !ajout && (
          <div className="parametres__item">
            <div className="parametres__item-texte">
              <h3>Aucune adresse enregistrée</h3>
              <p>Vous pouvez aussi entrer l'adresse à chaque demande.</p>
            </div>
          </div>
        )}

        {ajout ? (
          <form className="parametres__item parametres__carnet-ajout" onSubmit={enregistrer} noValidate>
            <h3>Nouvelle adresse</h3>
            <label className="auth-form__champ">
              Nom
              <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex. Maison, Parents, Chalet de Luc" maxLength={40} disabled={enCours} />
            </label>
            <div className="auth-form__champ">
              <span>Adresse</span>
              <ChampAdresse
                valeur={adresse}
                onChange={setAdresse}
                manuel={adresseManuelle}
                onManuel={(m) => {
                  setAdresseManuelle(m);
                  setAdresse(ADRESSE_VIDE);
                }}
                disabled={enCours}
              />
            </div>
            <label className="auth-form__champ">
              Appartement ou logement (facultatif)
              <input value={unite} onChange={(e) => setUnite(e.target.value)} placeholder="Ex. 3, ou 1234-B" maxLength={20} disabled={enCours} />
            </label>
            <LieuAdresse valeur={lieu} onChange={(v) => { setLieu(v); setErreur(null); }} disabled={enCours} />
            {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
            <div className="parametres__carnet-actions">
              <button type="submit" className="auth-form__bouton" disabled={enCours}>
                {enCours ? "Vérification…" : "Ajouter cette adresse"}
              </button>
              <button type="button" className="btn btn--lien" onClick={fermer} disabled={enCours}>
                Annuler
              </button>
            </div>
          </form>
        ) : (
          <>
            {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
            <button type="button" className="btn btn--fantome parametres__carnet-bouton" onClick={() => setAjout(true)}>
              Ajouter une adresse
            </button>
          </>
        )}
      </div>

      {aRetirer && (
        <Modale titre="Retirer cette adresse?" onFermer={() => setARetirer(null)}>
          <p>
            « {aRetirer.nom} » sera retirée de votre carnet. Les demandes déjà publiées à cette adresse ne changent
            pas.
          </p>
          <div className="modale__actions">
            <button type="button" className="btn btn--fantome" onClick={() => setARetirer(null)}>
              Garder
            </button>
            <button type="button" className="btn btn--principal" onClick={retirer}>
              Retirer
            </button>
          </div>
        </Modale>
      )}
    </>
  );
}

// « Activé le 12 novembre 2026 » : la date de l'accord ou du retrait (la
// version du texte reste dans la fiche, pour la preuve du consentement).
function dateConsentement(libelle, horodatage) {
  const d = horodatage?.toDate?.() ?? (horodatage ? new Date(horodatage) : null);
  if (!d || Number.isNaN(d.getTime())) return libelle;
  return `${libelle} le ${d.toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric" })}`;
}

// « Votre cellulaire » : le numéro appartient au compte, vérifié une seule fois
// par un code reçu par texto (functions/src/telephone.js).
function SectionTelephone({ profile, smsActifs }) {
  const [numero, setNumero] = useState("");
  const [code, setCode] = useState("");
  const [codeEnvoye, setCodeEnvoye] = useState(false);
  const [modification, setModification] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  async function executer(action) {
    setEnCours(true);
    setErreur(null);
    try {
      await action();
    } catch (err) {
      setErreur(messageTelephone(err));
    } finally {
      setEnCours(false);
    }
  }

  const envoyer = (e) => {
    e.preventDefault();
    executer(async () => {
      await envoyerCodeTelephone(numero);
      setCodeEnvoye(true);
    });
  };

  const verifier = (e) => {
    e.preventDefault();
    executer(async () => {
      const { ok } = await verifierCodeTelephone(code);
      if (!ok) {
        setErreur("Code incorrect. Vérifiez les 6 chiffres reçus par texto.");
        return;
      }
      setCodeEnvoye(false);
      setModification(false);
      setCode("");
      setNumero("");
    });
  };

  const retirer = () => {
    if (!window.confirm("Retirer votre cellulaire ? Les avis par texto seront aussi désactivés.")) return;
    executer(() => retirerTelephone());
  };

  if (profile.telephoneVerifie && !modification) {
    return (
      <div className="parametres__item parametres__item--colonne">
        <div className="parametres__item-texte">
          <h3>Cellulaire</h3>
          <Pastille ton="ok">Vérifié</Pastille>
          <p className="parametres__numero">{formaterNumero(profile.telephoneVerifie)}</p>
          <p>{smsActifs ? "Les avis par texto partent vers ce numéro." : "Activez « Notifications SMS » ci-dessous pour recevoir les avis à ce numéro."}</p>
        </div>
        <div className="parametres__actions">
          <button type="button" className="btn btn--lien" onClick={() => setModification(true)} disabled={enCours}>
            Changer
          </button>
          <button type="button" className="btn btn--lien" onClick={retirer} disabled={enCours}>
            Retirer
          </button>
        </div>
        {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
      </div>
    );
  }

  return (
    <div className="parametres__item parametres__item--colonne">
      <div className="parametres__item-texte">
        <h3>{profile.telephoneVerifie ? "Changer de cellulaire" : "Cellulaire"}</h3>
        <p>
          {codeEnvoye
            ? "Entrez le code à 6 chiffres reçu par texto. Il expire dans 10 minutes."
            : "Nous envoyons un code à ce numéro pour vérifier qu'il est bien le vôtre. Aucun autre texto ne part sans votre accord."}
        </p>
      </div>
      {codeEnvoye ? (
        <form className="parametres__adresse-manuelle" onSubmit={verifier}>
          <label className="auth-form__champ" style={{ flex: 1 }}>
            Code reçu
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          <button type="submit" className="auth-form__bouton" disabled={enCours || code.length !== 6}>
            {enCours ? "Vérification…" : "Vérifier"}
          </button>
        </form>
      ) : (
        <form className="parametres__adresse-manuelle" onSubmit={envoyer}>
          <label className="auth-form__champ" style={{ flex: 1 }}>
            Numéro de cellulaire
            <input type="tel" autoComplete="tel" placeholder="418 555-1234" value={numero} onChange={(e) => setNumero(e.target.value)} />
          </label>
          <button type="submit" className="auth-form__bouton" disabled={enCours || numero.replace(/\D/g, "").length < 10}>
            {enCours ? "Envoi…" : "Recevoir un code"}
          </button>
        </form>
      )}
      <div className="parametres__actions">
        {codeEnvoye && (
          <button type="button" className="btn btn--lien" onClick={() => setCodeEnvoye(false)}>
            Changer de numéro ou recevoir un nouveau code
          </button>
        )}
        {profile.telephoneVerifie && (
          <button
            type="button"
            className="btn btn--lien"
            onClick={() => {
              setModification(false);
              setCodeEnvoye(false);
              setErreur(null);
            }}
          >
            Annuler
          </button>
        )}
      </div>
      {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
    </div>
  );
}

// Rayon d'opération (src/lib/rayon.js) : obligatoire pour le déneigeur ; il
// filtre son tableau de bord et ses avis de nouvelles demandes.
function SectionRayon({ uid, rayonKm }) {
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(null);
  const choisi = rayonValide(rayonKm) ? rayonKm : null;

  async function choisir(km) {
    if (km === choisi) return;
    setErreur(null);
    setEnCours(km);
    try {
      await setDoc(doc(db, "users", uid), { rayonKm: km }, { merge: true });
    } catch {
      setErreur("Le rayon n'a pas pu être enregistré. Réessayez dans un instant.");
    } finally {
      setEnCours(null);
    }
  }

  return (
    <div className="parametres__item parametres__item--rayon" id="rayon">
      <div className="parametres__item-texte">
        <h3>Votre rayon d'opération</h3>
        {choisi ? (
          <Pastille ton="ok">{`${libelleRayon(choisi)} autour de votre adresse`}</Pastille>
        ) : (
          <Pastille ton="alerte">À choisir</Pastille>
        )}
        <p>
          La distance que vous acceptez de parcourir depuis votre adresse de service. Vous voyez et recevez
          seulement les demandes à l'intérieur de ce rayon. À pied, 1 ou 2 km est souvent un bon choix.
        </p>
        <div className="parametres__rayons" role="radiogroup" aria-label="Rayon d'opération">
          {RAYONS_KM.map((km) => (
            <button
              key={km}
              type="button"
              role="radio"
              aria-checked={km === choisi}
              className={`rangee__puce ${km === choisi ? "rangee__puce--actif" : ""}`}
              disabled={enCours !== null}
              onClick={() => choisir(km)}
            >
              {libelleRayon(km)}
            </button>
          ))}
        </div>
        {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
      </div>
    </div>
  );
}

// Connexion avec Google (src/lib/google.js) : relier Google à un compte créé
// avec un mot de passe, pour se connecter ensuite d'un clic.
function SectionGoogle({ user }) {
  const [relie, setRelie] = useState(() => estRelieGoogle(user));
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  async function relier() {
    setErreur(null);
    setEnCours(true);
    try {
      if (await relierGoogle()) setRelie(true);
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="parametres__item" id="google">
      <div className="parametres__item-texte">
        <h3>Connexion avec Google</h3>
        {relie ? <Pastille ton="ok">Reliée</Pastille> : <Pastille ton="neutre">Non reliée</Pastille>}
        <p>
          {relie
            ? "Vous pouvez vous connecter d'un clic avec « Continuer avec Google », sans mot de passe."
            : "Reliez votre compte Google pour vous connecter d'un clic, sans mot de passe. Google protège déjà ce compte avec sa propre vérification."}
        </p>
        {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
      </div>
      {!relie && (
        <button type="button" className="bouton-google parametres__bouton-google" onClick={relier} disabled={enCours}>
          <LogoGoogle />
          {enCours ? "Connexion…" : "Relier Google"}
        </button>
      )}
    </div>
  );
}
