import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import donnees from "./couvertureSimulation.json";
import "./CarteCouverture.css";

// SIMULATION (test seulement, VITE_CARTE_COUVERTURE) : zones couvertes par les
// déneigeurs inscrits en production le 4 décembre 2026, avec un rayon supposé
// de 3 km. Données agrégées par scripts/simulation-couverture.mjs : des cases
// d'environ 1 km et un niveau, jamais un compte ni une adresse.
// Seules les cases à portée d'au moins 2 déneigeurs sont publiées : une zone
// couverte par un seul laisserait deviner son secteur.
const NIVEAUX = {
  2: { libelle: "Couvert", couleur: "#C1652F", opacite: 0.4 },
  3: { libelle: "Bien couvert", couleur: "#9E4E23", opacite: 0.58 },
};

export default function CarteCouverture() {
  const conteneur = useRef(null);

  useEffect(() => {
    const { pasLat, pasLon, cellules } = donnees;
    const carte = L.map(conteneur.current, { scrollWheelZoom: false, zoomControl: true, attributionControl: true });
    // Fond OpenStreetMap : acceptable pour une simulation à faible trafic ;
    // en production, un fournisseur de tuiles (ou une carte SVG) sera choisi.
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 14,
      minZoom: 6,
    }).addTo(carte);
    const groupe = L.featureGroup(
      cellules.map(([i, j, n]) => {
        const style = NIVEAUX[n];
        return L.rectangle(
          [
            [i * pasLat, j * pasLon],
            [(i + 1) * pasLat, (j + 1) * pasLon],
          ],
          { stroke: false, fillColor: style.couleur, fillOpacity: style.opacite, interactive: false },
        );
      }),
    ).addTo(carte);
    // Cadrage sur la zone la plus dense (les autres restent visibles en
    // dézoomant) : la case qui a le plus de voisines couvertes à 20 km.
    const proches = (a, b) => Math.abs(a[0] - b[0]) * pasLat < 0.2 && Math.abs(a[1] - b[1]) * pasLon < 0.28;
    const coeur = cellules.reduce((m, c) => {
      const n = cellules.filter((d) => proches(c, d)).length;
      return n > m.n ? { c, n } : m;
    }, { c: cellules[0], n: 0 }).c;
    const zone = cellules.filter((d) => proches(coeur, d));
    carte.fitBounds(
      L.latLngBounds(zone.flatMap(([i, j]) => [[i * pasLat, j * pasLon], [(i + 1) * pasLat, (j + 1) * pasLon]])),
      { padding: [24, 24] },
    );
    void groupe;
    return () => carte.remove();
  }, []);

  return (
    <div className="carte-couverture">
      <div className="carte-couverture__texte">
        <span className="carte-couverture__simulation">Simulation · test seulement</span>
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
          Données des comptes au {new Date(`${donnees.genereLe}T12:00`).toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric" })}, rayon supposé de {donnees.rayonKm} km
          autour de chaque déneigeur, cases d'environ 1 km à portée de 2 déneigeurs ou plus.
        </p>
      </div>
      <div ref={conteneur} className="carte-couverture__carte" role="img" aria-label="Carte des zones couvertes par les déneigeurs de quartier" />
    </div>
  );
}
