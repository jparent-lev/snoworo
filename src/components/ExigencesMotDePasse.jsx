import { EXIGENCES } from "../lib/motDePasse";
import "./ExigencesMotDePasse.css";

// Liste des règles sous le champ, cochée à mesure qu'on tape.
export default function ExigencesMotDePasse({ valeur, id }) {
  return (
    <ul className="exigences-mdp" id={id} aria-label="Règles à respecter">
      {EXIGENCES.map((e) => {
        const ok = e.test(valeur);
        return (
          <li key={e.cle} className={ok ? "exigences-mdp__ok" : ""}>
            <span aria-hidden="true">{ok ? "✓" : "○"}</span>
            {e.libelle}
            <span className="sr-only">{ok ? " : respecté" : " : pas encore"}</span>
          </li>
        );
      })}
    </ul>
  );
}
