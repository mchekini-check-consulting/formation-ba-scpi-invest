// « Mes simulations » sans simulation enregistrée (maquette A3, état vide) : un message, le
// bouton « Faire une simulation » et les trois étapes.
import { LienInterne } from '../MiseEnPage.jsx';
import { avecRetour } from '../navigation/retour.js';
import '../fiche/fiche.css';
import { IconeMarquePage } from './EnteteSimulation.jsx';

const ETAPES = [
  { titre: 'Simulez', texte: 'Choisissez une ou plusieurs SCPI et un nombre de parts.' },
  {
    titre: 'Enregistrez',
    texte: 'Cliquez sur « Enregistrer la simulation » et donnez-lui un nom.',
  },
  { titre: 'Retrouvez-la ici', texte: 'Rouvrez-la, ajustez-la ou comparez-la à une autre.' },
];

export default function EtatVide() {
  return (
    <section className="fiche__carte-blanche etat-vide" aria-labelledby="etat-vide-titre">
      <div className="etat-vide__message">
        <span className="etat-vide__pastille">
          <IconeMarquePage />
        </span>
        <h2 id="etat-vide-titre" className="etat-vide__titre">
          Vous n’avez pas encore enregistré de simulation
        </h2>
        <p className="etat-vide__texte">
          Faites une simulation, puis cliquez sur « Enregistrer la simulation » : elle apparaîtra
          ici avec son montant et ses revenus nets.
        </p>
        <LienInterne
          to={avecRetour('/simulation?nouvelle', '/simulations')}
          className="compte__bouton"
        >
          Faire une simulation
        </LienInterne>
      </div>
      <ol className="etat-vide__etapes">
        {ETAPES.map((etape, i) => (
          <li key={etape.titre}>
            <span className="etat-vide__numero" aria-hidden="true">
              {i + 1}
            </span>
            <span>
              <strong>{etape.titre}</strong>
              <span>{etape.texte}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
