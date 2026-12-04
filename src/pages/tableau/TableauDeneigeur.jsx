import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { ecouterDemandesOuvertes, ecouterMesJobs, lirePrive } from "../../lib/demandes";
import { preparerPhoto } from "../../lib/photo";
import { PAIEMENT_REEL, profilStripe } from "../../lib/paiements";
import { accepterDemande, estEnRetard, limiteRetard, marquerFaite, messageErreur } from "../../lib/cycleDemande";
import { aNouveauMessage, ecouterLectures } from "../../lib/messagerie";
import { calculerPaiement, ecouterConfigFrais } from "../../lib/config";
import { formatArgent } from "../../lib/formatArgent";
import { decoderGeohash, distanceMetres } from "../../lib/geo";
import { dateCourte, debutSemaine, echeance, estAujourdhui, heure, ilYa, millis, moment } from "../../lib/temps";
import Rangee from "../../components/Rangee";
import EtapesDemarrage from "../../components/EtapesDemarrage";
import { libelleRayon, rayonValide } from "../../lib/rayon";
import { jourLocal, respecteRegles, resumeRegles } from "../../lib/jeunes";
import PrevisionNeige from "../../components/PrevisionNeige";
import { CRITERES, EncartVideo, Modale, ModaleSignalement, noteTexte } from "./elements";
import Conversation, { BoutonMessages } from "./Conversation";
import "./Tableau.css";
import { messageServeur } from "../../lib/erreurs";
import { mesurer } from "../../lib/mesure";

const FILTRES_JOBS = [
  { cle: "en_cours", libelle: "En cours", statuts: ["matchee", "faite"] },
  { cle: "a_faire", libelle: "À faire", statuts: ["matchee"] },
  { cle: "a_confirmer", libelle: "À confirmer", statuts: ["faite"] },
  { cle: "signalees", libelle: "Signalées", statuts: ["signalee"] },
  { cle: "terminees", libelle: "Terminées", statuts: ["completee"] },
  { cle: "toutes", libelle: "Toutes", statuts: ["matchee", "faite", "signalee", "completee"] },
];

const FILTRES_DEMANDES = [
  { cle: "toutes", libelle: "Toutes", garde: () => true },
  { cle: "entree", libelle: "Entrée", garde: (d) => d.typeService === "entree" || d.typeService === "entree_balcon" },
  { cle: "stationnement", libelle: "Stationnement", garde: (d) => d.typeService === "stationnement" },
  { cle: "autre", libelle: "Autre", garde: (d) => d.typeService === "autre" || d.typeService === "toiture" },
  { cle: "aujourdhui", libelle: "Aujourd'hui", garde: (d) => estAujourdhui(d.dateHeureSouhaitee) },
  { cle: "outils", libelle: "Pelle sur place", garde: (d) => d.outilsFournis },
];

const TRIS = [
  { cle: "proches", libelle: "Plus proches", comparer: (a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity) },
  { cle: "payantes", libelle: "Plus payantes", comparer: (a, b) => b.remunerationOfferte - a.remunerationOfferte },
  { cle: "urgentes", libelle: "Plus urgentes", comparer: (a, b) => millis(a.dateHeureSouhaitee) - millis(b.dateHeureSouhaitee) },
  { cle: "recentes", libelle: "Plus récentes", comparer: (a, b) => millis(b.createdAt) - millis(a.createdAt) },
];

function distanceTexte(m) {
  if (m == null) return null;
  return m < 1000 ? `À ${Math.max(100, Math.round(m / 100) * 100)} m` : `À ${(m / 1000).toFixed(1).replace(".", ",")} km`;
}

export default function TableauDeneigeur({ conversation, onConversationFermee }) {
  const { user, profile } = useAuth();
  const [jobs, setJobs] = useState(null);
  const [lectures, setLectures] = useState({});
  const [ouvertes, setOuvertes] = useState([]);
  const [frais, setFrais] = useState(undefined);
  const [filtreJobs, setFiltreJobs] = useState("en_cours");
  const [filtreDemandes, setFiltreDemandes] = useState("toutes");
  const [tri, setTri] = useState("proches");
  const villeGeoId = profile?.villeGeoId;
  // Sans paiement réel, aucun compte de versement n'est exigé.
  // Jeune déneigeur : le compte de versement est celui du parent (vérifié par le serveur).
  const compteActif = !PAIEMENT_REEL || Boolean(profile?.parentId) || profilStripe(profile)?.connectStatus === "actif";

  useEffect(() => ecouterMesJobs(user.uid, setJobs), [user.uid]);
  useEffect(() => ecouterLectures(user.uid, setLectures), [user.uid]);
  useEffect(() => (villeGeoId ? ecouterDemandesOuvertes(villeGeoId, setOuvertes) : undefined), [villeGeoId]);
  useEffect(() => ecouterConfigFrais(setFrais), []);

  const chiffres = useMemo(() => {
    const liste = jobs ?? [];
    const lundi = debutSemaine();
    const semaine = liste.filter((j) => j.statut === "completee" && millis(j.confirmeeAt) >= lundi);
    const aConfirmer = liste.filter((j) => j.statut === "faite");
    const somme = (l) => l.reduce((t, j) => t + (j.paiement?.montantDeneigeur ?? 0), 0);
    return { semaine: somme(semaine), nbSemaine: semaine.length, aConfirmer: somme(aConfirmer), nbAConfirmer: aConfirmer.length };
  }, [jobs]);

  const listeJobs = jobs ?? [];
  const filtresJobs = FILTRES_JOBS.map((f) => ({ ...f, compte: f.cle === "toutes" ? undefined : listeJobs.filter((j) => f.statuts.includes(j.statut)).length }));
  const jobsAffichees = listeJobs.filter((j) => FILTRES_JOBS.find((f) => f.cle === filtreJobs).statuts.includes(j.statut));

  const geohashService = profile?.addressGeohash;
  // Jeune déneigeur : seulement les demandes qui respectent ses règles
  // (le serveur les revérifie à l'acceptation).
  const parentId = profile?.parentId;
  const reglesJeune = profile?.jeune;
  const ouvertesPermises = useMemo(() => {
    if (!parentId) return ouvertes;
    const jeune = reglesJeune ?? {};
    if (jeune.pause || jeune.retire) return [];
    const parJour = {};
    for (const j of jobs ?? []) {
      if (j.statut === "annulee" || !j.dateHeureSouhaitee) continue;
      const cle = jourLocal(j.dateHeureSouhaitee.toMillis());
      parJour[cle] = (parJour[cle] ?? 0) + 1;
    }
    return ouvertes.filter((d) => respecteRegles(d, { regles: jeune.regles, maison: geohashService, parJour }));
  }, [ouvertes, jobs, parentId, reglesJeune, geohashService]);

  // Rayon d'opération (src/lib/rayon.js) : obligatoire pour l'adulte ; tant
  // qu'il manque, la liste des demandes reste masquée (étape de démarrage).
  const rayonKm = parentId ? null : rayonValide(profile?.rayonKm) ? profile.rayonKm : null;
  const listeVisible = Boolean(villeGeoId) && (Boolean(parentId) || rayonKm !== null);
  const dansLeRayon = useMemo(() => {
    const depart = geohashService ? decoderGeohash(geohashService) : null;
    return ouvertesPermises
      .map((d) => ({ ...d, distanceM: depart && d.adresseGeohash ? distanceMetres(depart, decoderGeohash(d.adresseGeohash)) : null }))
      .filter((d) => d.donneurOuvrageId !== user.uid && (rayonKm === null || d.distanceM === null || d.distanceM <= rayonKm * 1000));
  }, [ouvertesPermises, geohashService, rayonKm, user.uid]);
  const demandes = useMemo(() => {
    const garde = FILTRES_DEMANDES.find((f) => f.cle === filtreDemandes).garde;
    return dansLeRayon.filter(garde).sort(TRIS.find((t) => t.cle === tri).comparer);
  }, [dansLeRayon, filtreDemandes, tri]);

  const prenom = (profile?.displayName || "").split(" ")[0];
  const nbJobs = profile?.nbJobsCompletees ?? 0;

  return (
    <div className="tableau">
      <div className="tableau__salut">
        <div>
          <h1>Bonjour{prenom ? ` ${prenom}` : ""}</h1>
          <p>
            {profile?.ville
              ? `Vous déneigez à ${profile.ville}${rayonKm ? `, dans un rayon de ${libelleRayon(rayonKm)}` : ""}`
              : "Ajoutez votre adresse de service pour voir les demandes"}
          </p>
        </div>
        <PrevisionNeige villeGeoId={villeGeoId} />
      </div>
      {!PAIEMENT_REEL && (
        <p className="tableau__simulation">Période de test : aucun paiement réel n'est fait pour l'instant.</p>
      )}

      {profile?.parentId && (
        <p className="tableau__simulation">
          {profile.jeune?.pause
            ? "Ton profil est en pause : vois avec ton parent."
            : `Tes règles : ${resumeRegles(profile.jeune?.regles)}. Ton parent est avisé à chaque demande que tu acceptes.`}
        </p>
      )}
      <EtapesDemarrage profile={profile} />

      <div className="chiffres">
        <div className="chiffre">
          <span className="eyebrow">Cette semaine</span>
          <div className="chiffre__valeur">{formatArgent(chiffres.semaine)}</div>
          <div className="chiffre__sous">
            {chiffres.nbSemaine} demande{chiffres.nbSemaine > 1 ? "s" : ""} confirmée{chiffres.nbSemaine > 1 ? "s" : ""}, frais déjà déduits
          </div>
        </div>
        <div className="chiffre">
          <span className="eyebrow">En attente de confirmation</span>
          <div className="chiffre__valeur">{formatArgent(chiffres.aConfirmer)}</div>
          <div className="chiffre__sous">
            {chiffres.nbAConfirmer ? "Versement lancé au plus tard 12\u00a0h après «\u00a0C'est fait\u00a0»" : "Rien en attente"}
          </div>
        </div>
        <div className="chiffre">
          <span className="eyebrow">Votre note</span>
          <div className="chiffre__valeur">
            {nbJobs > 0 && profile?.ratingAvg ? (
              <>
                <span className="etoile">★</span> {profile.ratingAvg.toFixed(1).replace(".", ",")}
              </>
            ) : (
              "Nouveau"
            )}
          </div>
          <div className="chiffre__sous">
            {nbJobs} demande{nbJobs > 1 ? "s" : ""} terminée{nbJobs > 1 ? "s" : ""}
          </div>
          {profile?.ratingCriteres && (
            <div className="chiffre__sous chiffre__criteres">
              {CRITERES.filter((c) => profile.ratingCriteres[c.cle]?.nombre).map((c) => (
                <span key={c.cle}>
                  {c.libelle} {noteTexte(profile.ratingCriteres[c.cle].moyenne)}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {jobs?.length === 0 && (
        <EncartVideo
          video="deneiger"
          titre="Votre premier déneigement ?"
          texte="Voyez en 30 secondes comment choisir une demande, faire le travail et recevoir votre versement."
          libelle="Voir comment on déneige avec Snowro"
        />
      )}

      {jobs && (
        <Rangee
          titre="Mes demandes acceptées"
          compte={listeJobs.length}
          filtres={filtresJobs}
          filtreActif={filtreJobs}
          onFiltre={setFiltreJobs}
          vide={listeJobs.length ? "Rien dans cette catégorie pour l'instant." : "Vos demandes acceptées apparaîtront ici."}
          pied={`${jobsAffichees.length} affichée${jobsAffichees.length > 1 ? "s" : ""}, triées par heure`}
        >
          {jobsAffichees.map((j) => (
            <CarteJob
              key={j.id}
              job={j}
              nouveau={aNouveauMessage(j, user.uid, lectures)}
              conversationOuverte={conversation === j.id}
              onConversationFermee={onConversationFermee}
            />
          ))}
        </Rangee>
      )}

      {listeVisible && (
        <Rangee
          titre="Demandes près de chez vous"
          compte={demandes.length}
          filtres={FILTRES_DEMANDES}
          filtreActif={filtreDemandes}
          onFiltre={setFiltreDemandes}
          tri={{ valeur: tri, onChange: setTri, options: TRIS }}
          vide={
            parentId
              ? "Aucune demande qui respecte tes règles pour l'instant."
              : dansLeRayon.length
                ? "Aucune demande avec ce filtre."
                : `Aucune demande ouverte dans votre rayon de ${libelleRayon(rayonKm)} pour l'instant.`
          }
        >
          {demandes.map((d) => (
            <CarteDemandeOuverte key={d.id} demande={d} frais={frais} compteActif={compteActif} />
          ))}
        </Rangee>
      )}
    </div>
  );
}

function CarteJob({ job: j, nouveau, conversationOuverte, onConversationFermee }) {
  const [adresse, setAdresse] = useState(null);
  const [surPlace, setSurPlace] = useState("");
  const [modale, setModale] = useState(conversationOuverte ? "messages" : null); // "faite" | "signaler" | "messages"
  // Lien du menu de profil alors que le tableau de bord est déjà ouvert.
  useEffect(() => {
    if (conversationOuverte) setModale("messages");
  }, [conversationOuverte]);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  useEffect(() => {
    if (j.statut !== "matchee" && j.statut !== "faite") return;
    // Adresse d'un proche : le prénom de la personne sur place, s'il est donné.
    lirePrive(j.id, "adresse")
      .then((p) => {
        setAdresse(p?.adresse ?? null);
        setSurPlace(p?.lien === "proche" ? p.personneSurPlace || "un proche du client" : "");
      })
      .catch(() => setAdresse(null));
  }, [j.id, j.statut]);

  async function confirmerFaite(photos) {
    setModale(null);
    setEnCours(true);
    setErreur(null);
    try {
      await marquerFaite({ demandeId: j.id, photos });
      mesurer("travail_fait", { photos: photos.length });
    } catch (err) {
      setErreur(messageErreur(err));
    } finally {
      setEnCours(false);
    }
  }

  const net = j.paiement?.montantDeneigeur;

  return (
    <article className={`carte-job ${j.statut === "matchee" ? "carte-job--attention" : ""}`}>
      <div className="carte-job__haut">
        {j.statut === "matchee" && <span className="badge badge--argile">{estEnRetard(j) ? "En retard" : "À faire"}</span>}
        {j.statut === "faite" && <span className="badge badge--vert">En attente de confirmation</span>}
        {j.statut === "signalee" && <span className="badge badge--gris">Signalée</span>}
        {j.statut === "completee" && <span className="badge badge--ardoise">Terminée</span>}
        {j.statut === "completee" ? (
          <span className="carte-job__meta">{dateCourte(j.confirmeeAt)}</span>
        ) : (
          <span className="heure">⏱ {echeance(j.dateHeureSouhaitee)}</span>
        )}
      </div>
      <div className="carte-job__titre">{j.titre}</div>

      {(j.statut === "matchee" || j.statut === "faite") && (
        <div>
          <div className="carte-job__adresse">{adresse ?? "Adresse…"}</div>
          {surPlace && <div className="carte-job__meta">Sur place : {surPlace}</div>}
          {adresse && j.statut === "matchee" && (
            <a
              className="carte-job__itineraire"
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(adresse)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Itinéraire
            </a>
          )}
          <div className="carte-job__meta">
            {j.donneurPrenom}
            {j.description ? ` · ${j.description}` : ""}
          </div>
        </div>
      )}
      {j.outilsFournis && j.statut === "matchee" && <span className="carte-job__etiquette">Pelle ou grattoir sur place</span>}

      <div className="carte-job__ligne">
        <span className="carte-job__prix">{net != null ? formatArgent(net) : ""}</span>
        <span className="carte-job__meta">pour vous ({formatArgent(j.remunerationOfferte)} moins les frais)</span>
      </div>

      {estEnRetard(j) && (
        <p className="carte-job__note carte-job__note--alerte">
          L'heure prévue est passée. Si c'est fait, marquez-la « C'est fait » avec vos photos. Sinon, elle sera annulée{" "}
          <b>{moment(limiteRetard(j)).toLowerCase()}</b> et {j.donneurPrenom} sera remboursé : aucun versement pour cette
          demande. {j.donneurPrenom} peut aussi l'annuler dès maintenant.
        </p>
      )}
      {j.statut === "faite" && (
        <p className="carte-job__note">
          {j.donneurPrenom} a jusqu'à <b>{j.confirmationAutoAt ? heure(j.confirmationAutoAt.toDate()) : "…"}</b> pour confirmer ou
          signaler un problème. Sans réponse, la demande est confirmée automatiquement et votre versement est effectué.
        </p>
      )}
      {j.statut === "signalee" && (
        <p className="carte-job__note">Un problème a été signalé. Nous examinons la situation et nous vous répondrons par courriel, à vous et au client.</p>
      )}
      {j.statut === "completee" && (
        <p className="carte-job__note">
          {j.confirmationAuto ? "Confirmée automatiquement." : `Confirmée par ${j.donneurPrenom}.`} Versement en route vers votre compte.
        </p>
      )}
      {j.statut === "completee" && j.evaluee && <EvaluationRecue demandeId={j.id} prenom={j.donneurPrenom} />}
      {erreur && <p className="message-erreur" role="alert">{erreur}</p>}

      {(j.statut === "matchee" || j.statut === "faite" || j.statut === "signalee" || j.dernierMessage) && (
        <div className="carte-job__actions">
          {j.statut === "matchee" && (
            <button type="button" className="btn btn--principal carte-job__principal" disabled={enCours} onClick={() => setModale("faite")}>
              {enCours ? "Envoi…" : "C'est fait"}
            </button>
          )}
          <div className="carte-job__raccourcis">
            <BoutonMessages prenom={j.donneurPrenom} nouveau={nouveau} onClick={() => setModale("messages")} />
          </div>
        </div>
      )}
      {/* Action rare, à l'écart des actions courantes (évite un mauvais clic). */}
      {j.statut === "matchee" && (
        <div className="carte-job__aide">
          <button type="button" className="btn btn--lien" onClick={() => setModale("signaler")} aria-label="Signaler un problème">
            Un problème ? Signaler
          </button>
        </div>
      )}

      {modale === "faite" && (
        <ModaleFaite job={j} net={net} onConfirmer={confirmerFaite} onFermer={() => setModale(null)} />
      )}
      {modale === "signaler" && <ModaleSignalement demande={j} par="deneigeur" onFermer={() => setModale(null)} />}
      {modale === "messages" && (
        <Conversation
          demande={j}
          autrePrenom={j.donneurPrenom}
          onFermer={() => {
            setModale(null);
            if (conversationOuverte) onConversationFermee();
          }}
        />
      )}
    </article>
  );
}

// « C'est fait » exige de 1 à 3 photos du travail terminé, prises sur place
// avant de partir : la preuve pour le client et en cas de signalement.
const PHOTOS_MAX = 3;

function ModaleFaite({ job: j, net, onConfirmer, onFermer }) {
  const [photos, setPhotos] = useState([]);
  const [preparation, setPreparation] = useState(false);
  const [erreur, setErreur] = useState(null);

  async function ajouter(e) {
    const fichiers = [...(e.target.files ?? [])].slice(0, PHOTOS_MAX - photos.length);
    e.target.value = "";
    if (!fichiers.length) return;
    setPreparation(true);
    setErreur(null);
    try {
      const prets = [];
      for (const f of fichiers) prets.push(await preparerPhoto(f));
      setPhotos((p) => [...p, ...prets].slice(0, PHOTOS_MAX));
    } catch (err) {
      setErreur(err.message);
    } finally {
      setPreparation(false);
    }
  }

  return (
    <Modale titre="La demande est terminée ?" onFermer={onFermer}>
      <p>
        Avant de partir, prenez <b>au moins une photo</b> du travail terminé (jusqu'à {PHOTOS_MAX}) : l'entrée, le
        balcon, le stationnement. {j.donneurPrenom} la voit tout de suite et a 12 heures pour confirmer ou signaler un
        problème. Sans réponse, la demande est confirmée automatiquement et votre versement de {formatArgent(net ?? 0)} part.
      </p>
      <div className="photos-faite">
        {photos.map((photo, i) => (
          <div key={i} className="photos-faite__vignette">
            <img src={photo} alt={`Photo ${i + 1}`} />
            <button
              type="button"
              className="photos-faite__retirer"
              aria-label={`Retirer la photo ${i + 1}`}
              onClick={() => setPhotos((p) => p.filter((_, k) => k !== i))}
            >
              ×
            </button>
          </div>
        ))}
        {photos.length < PHOTOS_MAX && (
          <label className="photos-faite__ajouter">
            <span aria-hidden="true">📷</span>
            {preparation ? "Préparation…" : photos.length ? "Une autre" : "Prendre une photo"}
            <input type="file" accept="image/*" capture="environment" multiple onChange={ajouter} className="sr-only" />
          </label>
        )}
      </div>
      <span className="modale__aide">
        Seuls vous deux voyez les photos. Elles sont effacées 30 jours après la demande.
      </span>
      {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
      <div className="modale__actions">
        <button type="button" className="btn btn--fantome" onClick={onFermer}>
          Pas encore
        </button>
        <button
          type="button"
          className="btn btn--principal"
          disabled={preparation || photos.length === 0}
          onClick={() => onConfirmer(photos)}
        >
          {photos.length ? "Oui, c'est fait" : "Photo requise"}
        </button>
      </div>
    </Modale>
  );
}

function EvaluationRecue({ demandeId, prenom }) {
  const [evaluation, setEvaluation] = useState(null);
  useEffect(() => {
    lirePrive(demandeId, "evaluation")
      .then(setEvaluation)
      .catch(() => setEvaluation(null));
  }, [demandeId]);
  if (!evaluation) return null;
  const pleines = Math.round(evaluation.note);
  return (
    <div className="evaluation-recue">
      <span className="etoile" aria-label={`${noteTexte(evaluation.note)} sur 5`}>
        {"★".repeat(pleines)}
        <span className="evaluation-recue__vide">{"★".repeat(5 - pleines)}</span>
      </span>
      {evaluation.notes && (
        <ul className="evaluation-recue__criteres">
          {CRITERES.map((c) => (
            <li key={c.cle}>
              {c.libelle} <b>{evaluation.notes[c.cle]}/5</b>
            </li>
          ))}
        </ul>
      )}
      {evaluation.commentaire && (
        <p>
          « {evaluation.commentaire} » <span className="carte-job__meta">· {prenom}</span>
        </p>
      )}
    </div>
  );
}

function CarteDemandeOuverte({ demande: d, frais, compteActif }) {
  const [engagement, setEngagement] = useState(false);
  const [etat, setEtat] = useState("libre"); // libre | envoi | prise | erreur
  const [erreur, setErreur] = useState(null);
  const net = calculerPaiement(d.remunerationOfferte, frais).montantDeneigeur;
  const distance = distanceTexte(d.distanceM);

  async function accepter() {
    setEngagement(false);
    setEtat("envoi");
    setErreur(null);
    try {
      await accepterDemande({ demandeId: d.id });
      mesurer("demande_acceptee", { type_service: d.typeService, value: d.remunerationOfferte, currency: "CAD" });
      // La carte disparaît d'elle-même de la liste (plus « ouverte ») et
      // réapparaît dans « Mes demandes acceptées ».
    } catch (err) {
      setEtat(messageServeur(err) === "deja-prise" ? "prise" : "erreur");
      setErreur(messageErreur(err));
    }
  }

  return (
    <article className="carte-job">
      <div className="carte-job__haut">
        <span className="carte-job__meta">
          {distance && <b>{distance}</b>}
          {distance && d.quartier ? " · " : ""}
          {d.quartier}
        </span>
        <span className="heure">⏱ {echeance(d.dateHeureSouhaitee)}</span>
      </div>
      <div className="carte-job__titre">{d.titre}</div>
      <div className="carte-job__meta">
        {d.description ? `${d.description} · ` : ""}Offert par {d.donneurPrenom} · {ilYa(d.createdAt)}
      </div>
      {d.outilsFournis && <span className="carte-job__etiquette" style={{ alignSelf: "flex-start" }}>Pelle ou grattoir sur place</span>}
      <div className="carte-job__ligne">
        <span className="carte-job__prix">{formatArgent(d.remunerationOfferte)}</span>
        <span className="carte-job__meta">{formatArgent(net)} pour vous</span>
      </div>
      {erreur && <p className="message-erreur" role="alert">{erreur}</p>}
      <button
        type="button"
        className="btn btn--principal carte-job__principal"
        disabled={etat === "envoi" || etat === "prise" || !compteActif}
        title={compteActif ? undefined : "Configurez votre compte de versement dans vos paramètres"}
        onClick={() => setEngagement(true)}
      >
        {etat === "envoi"
          ? "Confirmation…"
          : etat === "prise"
            ? "Déjà prise"
            : compteActif
              ? "Je prends la demande"
              : "Compte de versement requis"}
      </button>

      {engagement && (
        <Modale titre="Prenez-vous cette demande ?" onFermer={() => setEngagement(false)}>
          <div className="modale__resume">
            <b>{d.titre}</b>
            <span className="carte-job__meta">
              {d.quartier ? `${d.quartier} · ` : ""}
              {echeance(d.dateHeureSouhaitee)}
            </span>
            <span>
              <b>{formatArgent(net)}</b> pour vous
            </span>
          </div>
          <p className="modale__engagement">
            Vous vous engagez à faire cette demande {echeance(d.dateHeureSouhaitee).toLowerCase()}. Une fois acceptée, pas
            d'annulation possible : {d.donneurPrenom} compte sur vous.
          </p>
          <p>L'adresse exacte s'affiche dans « Mes demandes acceptées » dès que vous acceptez.</p>
          <div className="modale__actions">
            <button type="button" className="btn btn--fantome" onClick={() => setEngagement(false)}>
              Pas maintenant
            </button>
            <button type="button" className="btn btn--principal" onClick={accepter}>
              Je m'engage
            </button>
          </div>
        </Modale>
      )}
    </article>
  );
}
