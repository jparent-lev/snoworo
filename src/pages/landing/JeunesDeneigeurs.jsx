import { Link } from "react-router-dom";
import PisteGlissante from "../../components/PisteGlissante";
import VideoSnowro from "../../components/VideoSnowro";
import { Icone } from "./Decors";
import "./JeunesDeneigeurs.css";

// Accueil, projet pilote des jeunes déneigeurs (14 à 17 ans), affiché
// seulement quand VITE_JEUNES_PILOTE=1 (test et production depuis le 4 décembre 2026). S'adresse au parent :
// c'est lui qui ouvre le compte, invite son jeune et fixe les règles
// (docs/jeunes.md). Rien ici ne promet plus que ce que l'app fait vraiment.
const MECANISMES = [
  {
    icone: "invitation",
    titre: "Vous l'invitez",
    texte:
      "Depuis vos paramètres, vous inscrivez son prénom, son année de naissance et son courriel. Il reçoit un lien pour créer son propre accès, rattaché à votre compte.",
  },
  {
    icone: "regles",
    titre: "Vous fixez ses règles",
    texte:
      "Heures permises, distance maximale de la maison et nombre de demandes par jour. Il ne voit que les demandes qui les respectent, et vous les modifiez en tout temps.",
  },
  {
    icone: "avis",
    titre: "Vous êtes avisé",
    texte:
      "Vous recevez un avis par courriel, et par texto si vous le souhaitez, pour chaque demande qu'il accepte : vous savez où il est et quand. Comme pour tout déneigeur, une demande acceptée est un engagement envers le client.",
  },
  {
    icone: "bouclier",
    titre: "Vous gardez la main",
    texte:
      "Les paiements arrivent dans votre compte de versement. En cas de signalement, vous recevez l'avis et les messages échangés. Une pause ou un retrait se fait en un clic.",
  },
];

export default function JeunesDeneigeurs() {
  return (
    <section id="jeunes" className="landing__section jeunes-accueil">
      <div className="landing__deux-colonnes">
        <div>
          <span className="eyebrow">Projet pilote · 14 à 17 ans</span>
          <h2 className="landing__h2">Votre ado veut déneiger ? Vous gardez la main.</h2>
          <p className="landing__chapeau">
            Un premier petit emploi, près de la maison, avec votre accord. Vous créez votre compte, vous invitez votre
            jeune et vous fixez ses règles une seule fois. Il choisit ses demandes, vous êtes avisé de chacune, et les
            paiements arrivent chez vous.
          </p>
          <div className="jeunes-accueil__cta">
            <Link to="/inscription" data-mesure="section_jeunes" className="landing__bouton-primaire landing__bouton-neige landing__bouton-neige--b">
              Inscrire mon jeune
            </Link>
            <span className="jeunes-accueil__note">
              Déjà inscrit ? <Link to="/parametres#jeunes">Paramètres, section Jeune déneigeur</Link>.
            </span>
          </div>
        </div>

        {/* La vidéo montre l'invitation, les règles, l'avis et la pause. */}
        <VideoSnowro video="jeunes" libelle="Voir comment ça marche" vedette className="jeunes-accueil__video" />
      </div>

      <PisteGlissante className="jeunes-accueil__grille" libelles={MECANISMES.map((m) => m.titre)}>
        {MECANISMES.map((m) => (
          <div key={m.titre} className="jeunes-accueil__carte">
            <Icone nom={m.icone} />
            <h3 className="jeunes-accueil__carte-titre">{m.titre}</h3>
            <p className="landing__p">{m.texte}</p>
          </div>
        ))}
      </PisteGlissante>
    </section>
  );
}
