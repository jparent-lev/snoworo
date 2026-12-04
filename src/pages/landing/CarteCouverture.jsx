import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { db } from "../../lib/firebase";
import "./CarteCouverture.css";

// Carte des zones couvertes (accueil). Données : statsPubliques/couverture,
// recalculé chaque heure par functions/src/couverture.js : des cases
// d'environ 1 km à portée d'au moins 2 déneigeurs, jamais un compte ni une
// adresse. Chargée seulement quand la section approche de l'écran (Landing.jsx).
// Fond de carte : VITE_CARTE_TUILES (fournisseur avec clé en production),
// OpenStreetMap par défaut (faible trafic : test et émulateurs).
const TUILES = import.meta.env.VITE_CARTE_TUILES || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION =
  import.meta.env.VITE_CARTE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const NIVEAUX = {
  2: { libelle: "Couvert", couleur: "#C1652F", opacite: 0.4 },
  3: { libelle: "Bien couvert", couleur: "#9E4E23", opacite: 0.58 },
};

export default function CarteCouverture() {
  const conteneur = useRef(null);
  const [donnees, setDonnees] = useState(null); // null : chargement

  useEffect(() => {
    let annule = false;
    getDoc(doc(db, "statsPubliques", "couverture"))
      .then((s) => {
        if (annule) return;
        const d = s.data();
        const plat = d?.cellules ?? [];
        const cellules = [];
        for (let k = 0; k + 2 < plat.length; k += 3) cellules.push([plat[k], plat[k + 1], plat[k + 2]]);
        setDonnees({ pasLat: d?.pasLat, pasLon: d?.pasLon, cellules });
      })
      .catch(() => !annule && setDonnees({ cellules: [] }));
    return () => {
      annule = true;
    };
  }, []);

  useEffect(() => {
    if (!donnees?.cellules.length || !conteneur.current) return undefined;
    const { pasLat, pasLon, cellules } = donnees;
    const carte = L.map(conteneur.current, { scrollWheelZoom: false });
    L.tileLayer(TUILES, { attribution: ATTRIBUTION, maxZoom: 14, minZoom: 6 }).addTo(carte);
    for (const [i, j, n] of cellules) {
      const style = NIVEAUX[n] ?? NIVEAUX[3];
      L.rectangle(
        [
          [i * pasLat, j * pasLon],
          [(i + 1) * pasLat, (j + 1) * pasLon],
        ],
        { stroke: false, fillColor: style.couleur, fillOpacity: style.opacite, interactive: false },
      ).addTo(carte);
    }
    // Cadrage sur la zone la plus dense ; les autres restent visibles en dézoomant.
    const proches = (a, b) => Math.abs(a[0] - b[0]) * pasLat < 0.2 && Math.abs(a[1] - b[1]) * pasLon < 0.28;
    const coeur = cellules.reduce(
      (m, c) => {
        const n = cellules.filter((d) => proches(c, d)).length;
        return n > m.n ? { c, n } : m;
      },
      { c: cellules[0], n: 0 },
    ).c;
    const zone = cellules.filter((d) => proches(coeur, d));
    carte.fitBounds(
      L.latLngBounds(zone.flatMap(([i, j]) => [[i * pasLat, j * pasLon], [(i + 1) * pasLat, (j + 1) * pasLon]])),
      { padding: [24, 24] },
    );
    return () => carte.remove();
  }, [donnees]);

  const vide = donnees && !donnees.cellules.length;
  return (
    <div className="carte-couverture">
      <div className="carte-couverture__texte">
        <h3 className="landing__h3-carte">Où nos déneigeurs de quartier se déplacent</h3>
        <p className="landing__p">
          Chaque zone colorée est à portée d'au moins deux déneigeurs inscrits. Plus la couleur est foncée, plus
          votre demande a de chances de trouver preneur vite.
        </p>
        <ul className="carte-couverture__legende" aria-label="Légende">
          {Object.entries(NIVEAUX).map(([n, v]) => (
            <li key={n}>
              <span style={{ background: v.couleur, opacity: v.opacite + 0.25 }} aria-hidden="true" />
              {v.libelle}
            </li>
          ))}
        </ul>
        <p className="landing__p landing__p--legende">
          Votre quartier n'est pas encore couvert ? <Link to="/inscription">Devenez déneigeur de quartier</Link> ou
          parlez de Snowro à vos voisins.
        </p>
        <p className="carte-couverture__note">
          Mise à jour chaque heure, selon le rayon d'opération de chaque déneigeur. Cases d'environ 1 km, à portée
          de 2 déneigeurs ou plus.
        </p>
      </div>
      {vide ? (
        <div className="carte-couverture__carte carte-couverture__carte--vide">
          <p>La carte s'affichera dès que deux déneigeurs de quartier couvriront un même secteur.</p>
        </div>
      ) : (
        <div
          ref={conteneur}
          className="carte-couverture__carte"
          role="img"
          aria-label="Carte des zones couvertes par les déneigeurs de quartier"
        />
      )}
    </div>
  );
}
