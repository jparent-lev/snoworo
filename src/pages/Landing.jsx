import { lazy, Suspense, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import SnowroSymbol from "../components/brand/SnowroSymbol";
import PiedDePage from "../components/PiedDePage";
import FeeCalculator from "./landing/FeeCalculator";
import FaqAccordion from "./landing/FaqAccordion";
import ApercuTableau from "./landing/ApercuTableau";
import ParcoursDemande from "./landing/ParcoursDemande";
import SceneProtection from "./landing/ScenesProtection";
import VideoSnowro from "../components/VideoSnowro";
import JeunesDeneigeurs from "./landing/JeunesDeneigeurs";
import { JEUNES_PILOTE } from "../lib/jeunes";

// Carte des zones couvertes (VITE_CARTE_COUVERTURE) : Leaflet et le fond de
// carte ne sont chargés que si la section approche de l'écran.
const CarteCouverture = import.meta.env.VITE_CARTE_COUVERTURE === "1" ? lazy(() => import("./landing/CarteCouverture")) : null;

function SectionCarte() {
  const [visible, setVisible] = useState(() => !("IntersectionObserver" in window));
  const [cible, setCible] = useState(null);
  useEffect(() => {
    if (!cible || visible) return undefined;
    const obs = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setVisible(true), { rootMargin: "400px 0px" });
    obs.observe(cible);
    return () => obs.disconnect();
  }, [cible, visible]);
  return (
    <section id="carte" className="landing__section" ref={setCible}>
      {visible ? (
        <Suspense fallback={<div className="carte-couverture__attente" />}>
          <CarteCouverture />
        </Suspense>
      ) : (
        <div className="carte-couverture__attente" />
      )}
    </section>
  );
}
import {
  CapNeige,
  BancDeNeige,
  ChuteDeNeige,
  FloconsFiligrane,
  Icone,
  IllustrationEtape,
} from "./landing/Decors";
import "./Landing.css";

// Accueil : Snowro est ouvert. Les appels à l'action mènent à la création de
// compte ; le rôle (faire déneiger, déneiger ou les deux) se choisit à la
// première visite du tableau de bord. La liste d'attente est fermée
// (/liste/confirmer redirige vers l'accueil). Structure d'origine : design_handoff_snowro_site ; le menu
// hamburger mobile est un ajout hors maquette (le prototype ne couvrait pas
// ce cas — le nav en flex-wrap se cassait en plusieurs lignes désordonnées
// sous ~900px).
export default function Landing() {
  const { user, loading } = useAuth();
  const [menuOuvert, setMenuOuvert] = useState(false);
  // Barre minimaliste (logo + « Créer un compte ») dès que la page défile.
  const [compact, setCompact] = useState(false);

  // Arrivée depuis une autre page par un lien "/#section" (pied de page des
  // pages légales) : le navigateur tente de défiler avant que React ait rendu
  // la section, donc on le refait une fois la page montée.
  useEffect(() => {
    if (!window.location.hash) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [loading]);

  useEffect(() => {
    const maj = () => {
      const bas = window.scrollY > 80;
      setCompact(bas);
      if (bas) setMenuOuvert(false);
    };
    maj();
    window.addEventListener("scroll", maj, { passive: true });
    return () => window.removeEventListener("scroll", maj);
  }, []);

  // Connecté : direction le tableau de bord, sauf si un lien vise une section
  // de l'accueil (« Aide » du tableau de bord : /#faq).
  if (!loading && user && !window.location.hash) return <Navigate to="/tableau-de-bord" replace />;

  const fermerMenu = () => setMenuOuvert(false);

  return (
    <div className="landing landing--comptes">
      <header className={`landing__entete${compact ? " landing__entete--compact" : ""}`}>
        <div className="landing__entete-inner">
          <a href="#haut" className="landing__logo" onClick={fermerMenu}>
            <SnowroSymbol variant="x" neige surTuile size={compact ? 32 : 44} />
            <span className="landing__logo-texte">snowro</span>
          </a>
          <nav id="landing-nav" className={`landing__nav ${menuOuvert ? "landing__nav--ouvert" : ""}`}>
            <a href="#comment" onClick={fermerMenu}>Comment ça marche</a>
            <a href="#tableau-de-bord" onClick={fermerMenu}>Tableau de bord</a>
            <a href="#frais" onClick={fermerMenu}>Frais</a>
            {CarteCouverture && (
              <a href="#carte" onClick={fermerMenu}>
                Couverture
              </a>
            )}
            <a href="#deneigeur" onClick={fermerMenu}>Déneiger</a>
          </nav>
          <div className="landing__comptes">
            {user ? (
              <Link to="/tableau-de-bord" className="landing__nav-cta landing__bouton-neige landing__bouton-neige--a">
                Mon tableau de bord
              </Link>
            ) : (
              <>
                <Link to="/connexion" className="landing__connexion">
                  Se connecter
                </Link>
                <Link to="/inscription" data-mesure="entete" className="landing__nav-cta landing__bouton-neige landing__bouton-neige--a">
                  Créer un compte
                </Link>
              </>
            )}
          </div>
          <button
            type="button"
            className="landing__menu-bouton"
            aria-expanded={menuOuvert}
            aria-controls="landing-nav"
            aria-label={menuOuvert ? "Fermer le menu" : "Ouvrir le menu"}
            onClick={() => setMenuOuvert((v) => !v)}
          >
            <span className={`landing__menu-icone ${menuOuvert ? "landing__menu-icone--ouvert" : ""}`} />
          </button>
        </div>
      </header>

      {/* 1. Héros */}
      <div className="landing__hero-bande">
        <ChuteDeNeige className="decor-chute--ciel" />
      <section id="haut" className="landing__hero">
        <div className="landing__hero-texte">
          <h1 className="landing__hero-titre">Trouvez un déneigeur de quartier en quelques minutes.</h1>
          <p className="landing__hero-chapeau">
            Un escalier glacé, l'accès au cabanon bloqué ou une entrée à souffler après la tempête ? Publiez
            votre besoin, votre quartier et le montant proposé : un voisin équipé d'une pelle ou d'une
            souffleuse prend la tâche et s'en occupe. Simple, rapide, sans engagement.
          </p>
          <div className="landing__hero-cta">
            {/* L'inscription est la même pour tout le monde : ce que la personne
                veut faire se choisit à la première visite du tableau de bord. */}
            <Link to="/inscription" data-mesure="heros_publier" className="landing__bouton-primaire landing__bouton-neige landing__bouton-neige--b">
              Publier une demande
            </Link>
            <a href="#deneigeur" data-mesure="heros_deneiger" className="landing__bouton-fantome">
              Je veux déneiger
            </a>
          </div>
          <p className="landing__hero-mention">
            Inscription gratuite. Rien n'est prélevé avant qu'un déneigeur de quartier accepte votre demande.
          </p>
        </div>

        {/* La vidéo en vedette : une boucle muette, la lecture complète au clic. */}
        <div className="landing__hero-phone-wrap landing__hero-scene">
          <VideoSnowro video="enBref" libelle="Voir Snowro en 30 secondes" vedette className="landing__hero-video" />
        </div>
      </section>
        <BancDeNeige />
      </div>

      {/* 2. Comment ça marche */}
      <section id="comment" className="landing__section">
        <h2 className="landing__h2 landing__h2--centre">Trois étapes simples, de la demande au travail terminé</h2>
        <p className="landing__chapeau landing__chapeau--centre">Publiez votre demande, un déneigeur de quartier l'accepte, et vous confirmez le travail : simple, rapide, sans engagement.</p>
        <div className="landing__etapes-grille">
          {[
            {
              titre: "Vous publiez",
              texte: "Votre adresse, ce qu'il y a à pelleter, si vous laissez une pelle sur place, le moment souhaité et le montant offert. Deux minutes suffisent.",
            },
            {
              titre: "Le quartier reçoit l'appel",
              texte: "Tous les déneigeurs de quartier disponibles dans votre secteur sont avertis en même temps. Le premier qui accepte prend la demande : aucune comparaison à faire.",
            },
            {
              titre: "C'est pelleté, c'est payé",
              texte: "Nous retenons votre paiement le temps que la demande soit réalisée, puis nous le versons au déneigeur de quartier. Un reçu est transmis automatiquement aux deux parties.",
            },
          ].map((etape, i) => (
            <div key={etape.titre} className={`landing__etape-carte landing__etape-carte--${i + 1}`}>
              <span className="landing__etape-pastille">Étape {i + 1}</span>
              <IllustrationEtape etape={i + 1} />
              <h3 className="landing__h3">{etape.titre}</h3>
              <p className="landing__p">{etape.texte}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Ce qui protège la relation (fiabilité, entente claire, paiement) */}
      <section className="landing__section">
        <div className="landing__bloc-paiement">
          <FloconsFiligrane />
          <div>
            <span className="eyebrow landing__bloc-paiement-eyebrow">Ce qui vous protège</span>
            <h2 className="landing__h2 landing__h2--sur-ardoise">Vous savez avec qui vous traitez et à quoi vous attendre</h2>
            <p className="landing__p landing__p--sur-ardoise">
              Aller vite, c'est bien, mais Snowro ajoute trois garanties que le groupe Facebook du quartier
              ne vous offre pas : une note publique sur chaque déneigeur de quartier, une entente écrite avant
              le début du travail, et un paiement qui reste sécurisé jusqu'à ce que la demande soit faite.
            </p>
            <VideoSnowro video="confiance" libelle="Voir ce qui vous protège" sombre className="landing__video" />
          </div>
          <div className="landing__bloc-paiement-cartes">
            {[
              { scene: "notes", titre: "Des déneigeurs de quartier notés", texte: "Chaque demande donne lieu à une appréciation. Un travail bâclé se sait, et cela ferme des portes." },
              { scene: "entente", titre: "Une entente claire dès le départ", texte: "Prix, heure souhaitée, pelle laissée sur place ou non : tout est écrit avant que quelqu'un accepte." },
              { scene: "paiement", titre: "Paiement sécurisé", texte: "Traité par Stripe, retenu jusqu'à ce que la demande soit confirmée faite." },
            ].map((c) => (
              <div key={c.titre} className="landing__mini-carte landing__mini-carte--scene">
                <SceneProtection nom={c.scene} />
                <div className="landing__mini-carte-corps">
                  <span className="landing__mini-carte-titre">{c.titre}</span>
                  <span className="landing__mini-carte-texte">{c.texte}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3 bis. Dans le tableau de bord : aperçu (Client / Déneigeur) et éléments de confiance */}
      <section id="tableau-de-bord" className="landing__section">
        <div className="landing__deux-colonnes landing__dans-app">
          <div>
            <span className="eyebrow">Une gestion simple</span>
            <h2 className="landing__h2">Tout se passe dans votre tableau de bord</h2>
            <p className="landing__chapeau">
              Un seul compte, deux modes : Client pour faire déneiger, Déneigeur pour prendre des demandes. Chaque
              demande suit les mêmes étapes, du début à la fin, sous vos yeux.
            </p>
          </div>
          <ApercuTableau />
        </div>
        <ParcoursDemande />
      </section>

      {/* 4. Frais */}
      <section id="frais" className="landing__section">
        <div className="landing__deux-colonnes">
          <div>
            <h2 className="landing__h2">Nos frais, en toutes lettres</h2>
            <p className="landing__chapeau">
              Un montant fixe plus un pourcentage du contrat, prélevé une seule fois, au moment où la demande
              est confirmée. Rien d'autre : pas d'abonnement, pas de frais d'affichage, pas de frais si
              personne accepte.
            </p>
            <p className="landing__p">Bougez le montant pour voir le résultat.</p>
          </div>
          <FeeCalculator />
        </div>
      </section>

      {/* 5. Zones couvertes (carte) */}
      {CarteCouverture && <SectionCarte />}

      {/* 6. Devenir déneigeur de quartier */}
      <section id="deneigeur" className="landing__section-pleine-largeur landing__section-terre">
        <CapNeige plat className="landing__cap-terre" />
        <ChuteDeNeige />
        <div className="landing__deux-colonnes landing__deneigeur landing__conteneur">
          <div className="landing__deneigeur-texte">
            <span className="eyebrow landing__eyebrow-sur-terre">Vous avez une pelle et du temps</span>
            <h2 className="landing__h2 landing__h2--sur-terre">
              Gagnez de l'argent
              <br />
              avec la tempête
            </h2>
            <p className="landing__chapeau landing__chapeau--sur-terre">
              Vous choisissez les demandes qui vous conviennent : chaque demande indique l'heure souhaitée, et vous
              acceptez seulement celles qui entrent dans votre journée. Vous êtes libre de votre horaire, sans
              quota ni contrat de saison, et vous êtes payé dans les jours qui suivent, directement dans votre compte.
            </p>
            <Link to="/inscription" data-mesure="section_deneigeur" className="landing__bouton-ocre landing__bouton-neige landing__bouton-neige--d">
              Devenir déneigeur de quartier
            </Link>
          </div>
          <div className="landing__carte-revenus-wrap">
            <div className="landing__carte-revenus">
              <span className="eyebrow landing__carte-revenus-eyebrow">Votre semaine, en bref</span>
              <div className="landing__revenus-lignes">
                <div className="landing__revenu-ligne">
                  <span>Mardi : 3 entrées</span>
                  <span className="landing__revenu-montant">95 $</span>
                </div>
                <div className="landing__revenu-ligne">
                  <span>Jeudi : 1 stationnement</span>
                  <span className="landing__revenu-montant">49 $</span>
                </div>
                <div className="landing__revenu-ligne landing__revenu-ligne--dernier">
                  <span>Samedi : 4 entrées</span>
                  <span className="landing__revenu-montant">130 $</span>
                </div>
              </div>
              <div className="landing__revenu-total">
                <span>Dans votre compte</span>
                <span className="landing__revenu-total-montant">274 $</span>
              </div>
              <span className="landing__revenu-note">Exemple d'une semaine de tempête à Limoilou, frais déjà déduits.</span>
            </div>
            <VideoSnowro video="deneiger" libelle="Voir comment on déneige avec Snowro" sombre className="landing__video landing__video--sous-carte" />
          </div>
        </div>
        <div className="landing__conteneur landing__profils-bloc">
          <span className="eyebrow landing__eyebrow-sur-terre">Pour qui ?</span>
          <ul className="landing__profils">
            <li>
              <Icone nom="etudiant" className="decor-icone--ocre" />
              Étudiant qui souhaite arrondir ses fins de mois entre deux sessions
            </li>
            <li>
              <Icone nom="souffleuse" className="decor-icone--ocre" />
              Résident du quartier dont la souffleuse dort dans le garage
            </li>
            <li>
              <Icone nom="camion" className="decor-icone--ocre" />
              Un professionnel du déneigement qui souhaite combler les temps libres de sa tournée
            </li>
            {JEUNES_PILOTE && (
              <li>
                <a href="#jeunes">
                  <Icone nom="etudiant" className="decor-icone--ocre" />
                  Un ado de 14 à 17 ans, avec l'accord et l'encadrement d'un parent
                </a>
              </li>
            )}
          </ul>
        </div>
      </section>

      {/* 6 bis. Jeunes déneigeurs (projet pilote, test seulement) */}
      {JEUNES_PILOTE && <JeunesDeneigeurs />}

      {/* 7. Snowro Pro : section retirée temporairement (V2). Les styles
          landing__pro-* restent dans Landing.css et ApercuZonesPro dans Decors.jsx. */}

      {/* Témoignages retirés en attendant de vrais verbatims — voir Landing.css
          pour les styles landing__temoignage* laissés en place pour ce retour. */}

      {/* 9. Dernier appel à l'action (ancre #commencer ; l'ancienne ancre #liste
          y mène aussi, pour les liens déjà partagés). */}
      <section id="commencer" className="landing__section">
        <span id="liste" aria-hidden="true" />
        <div className="landing__bloc-liste landing__bloc-final">
          <CapNeige className="landing__cap-liste" />
          <div className="landing__final-texte">
            <h2 className="landing__h2 landing__h2--sur-argile">Prêt pour la prochaine tempête&nbsp;?</h2>
            <p className="landing__p landing__p--sur-argile-clair">
              Créez votre compte en une minute : publiez une demande, ou recevez les demandes de votre quartier
              si vous déneigez. Un seul compte suffit pour faire les deux.
            </p>
          </div>
          <div className="landing__final-cta">
            <Link to="/inscription" data-mesure="appel_final" className="landing__bouton-primaire landing__bouton-neige landing__bouton-neige--b">
              Créer un compte
            </Link>
            <Link to="/connexion" className="landing__final-connexion">
              Déjà inscrit ? Se connecter
            </Link>
          </div>
        </div>
      </section>

      {/* 10. FAQ (ancre #faq : lien « Aide » du tableau de bord) */}
      <section id="faq" className="landing__section">
        <h2 className="landing__h2">Les questions qui reviennent</h2>
        <FaqAccordion />
      </section>

      {/* 11. À propos */}
      <section className="landing__section">
        <div className="landing__bloc-apropos">
          <div>
            <span className="eyebrow landing__eyebrow-ardoise">D'où vient le nom</span>
            <h2 className="landing__h2 landing__h2--petit">Snow + snoreau</h2>
            <p className="landing__p-sur-lin">
              Un snoreau, chez nous, c'est un petit vaurien sympathique, celui qui vous joue un tour et qui
              vient vous donner un coup de main dix minutes après. C'est assez bien l'esprit que nous cherchons.
            </p>
            <p className="landing__p-sur-lin">
              Snowro est né d'une entrée bloquée à Limoilou et d'une soirée passée à écrire à des voisins. Nous le
              bâtissons ici, pour l'hiver d'ici.
            </p>
          </div>
          <div className="landing__apropos-symbole">
            <SnowroSymbol variant="x" neige size={180} />
          </div>
        </div>
      </section>

      <PiedDePage />
    </div>
  );
}
