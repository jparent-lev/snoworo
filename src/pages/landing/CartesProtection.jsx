import PisteGlissante from "../../components/PisteGlissante";
import SceneProtection from "./ScenesProtection";

const CARTES = [
  { scene: "notes", titre: "Des déneigeurs de quartier notés", texte: "Chaque demande donne lieu à une appréciation. Un travail bâclé se sait, et cela ferme des portes." },
  { scene: "entente", titre: "Une entente claire dès le départ", texte: "Prix, heure souhaitée, pelle laissée sur place ou non : tout est écrit avant que quelqu'un accepte." },
  { scene: "paiement", titre: "Paiement sécurisé", texte: "Traité par Stripe, retenu jusqu'à ce que la demande soit confirmée faite." },
];

// Les trois garanties de « Ce qui vous protège » : une colonne sur
// ordinateur, une rangée à faire glisser sur téléphone.
export default function CartesProtection() {
  return (
    <div className="landing__bloc-paiement-cartes">
      <PisteGlissante className="landing__protection-piste" libelles={CARTES.map((c) => c.titre)}>
        {CARTES.map((c) => (
          <div key={c.titre} className="landing__mini-carte landing__mini-carte--scene">
            <SceneProtection nom={c.scene} />
            <div className="landing__mini-carte-corps">
              <span className="landing__mini-carte-titre">{c.titre}</span>
              <span className="landing__mini-carte-texte">{c.texte}</span>
            </div>
          </div>
        ))}
      </PisteGlissante>
    </div>
  );
}
