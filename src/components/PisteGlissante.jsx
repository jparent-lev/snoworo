import { Children, useRef, useState } from "react";
import "./PisteGlissante.css";

// Cartes en colonne ou en grille sur ordinateur ; sur téléphone, une rangée à
// faire glisser, avec des points qui suivent la carte visible et permettent
// d'y aller. « className » met en page la piste sur ordinateur ; « libelles »
// nomme chaque carte pour les lecteurs d'écran.
export default function PisteGlissante({ className = "", libelles, children }) {
  const piste = useRef(null);
  const [active, setActive] = useState(0);
  const total = Children.count(children);

  const suivre = () => {
    const el = piste.current;
    const premiere = el?.firstElementChild;
    if (!premiere) return;
    const pas = premiere.getBoundingClientRect().width + parseFloat(getComputedStyle(el).columnGap || 0);
    setActive(Math.min(total - 1, Math.max(0, Math.round(el.scrollLeft / pas))));
  };

  const aller = (i) => {
    const el = piste.current;
    const carte = el?.children[i];
    if (carte) el.scrollTo({ left: carte.offsetLeft - el.firstElementChild.offsetLeft, behavior: "smooth" });
  };

  return (
    <>
      <div className={`piste-glissante ${className}`} ref={piste} onScroll={suivre}>
        {children}
      </div>
      <div className="piste-glissante__points">
        {Array.from({ length: total }, (_, i) => (
          <button
            key={i}
            type="button"
            className={`piste-glissante__point ${i === active ? "piste-glissante__point--active" : ""}`}
            aria-label={`${i + 1} sur ${total}${libelles?.[i] ? ` : ${libelles[i]}` : ""}`}
            aria-current={i === active ? "true" : undefined}
            onClick={() => aller(i)}
          />
        ))}
      </div>
    </>
  );
}
