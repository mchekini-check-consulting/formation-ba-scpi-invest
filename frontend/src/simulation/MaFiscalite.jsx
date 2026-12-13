// Cadre « Ma fiscalité » de l'écran Simuler (maquette de l'écran d'accueil), entre « Mes
// SCPI » et « Résultat » :
//   - sans informations fiscales : message, liste « Taux d'imposition estimé » (taux du
//     barème, 30 % par défaut, US-09 règle 8) et bouton vers « Mes informations fiscales » ;
//   - avec : rappel que l'impôt est calculé avec la TMI et le taux moyen du foyer (détaillés
//     dans le résultat), et lien pour les modifier.
// Rien tant que la première estimation n'est pas reçue (on ne sait pas encore si le foyer a
// renseigné ses informations).
// Le lien vers « Mes informations fiscales » lui passe l'adresse de cet écran (?retour=,
// navigation/retour.js) : « ← Retour à la simulation » dans son bandeau (demande BA).
import { useLocation } from 'react-router';
import { formaterPart } from '../fiche/donnees.js';
import { LienInterne } from '../MiseEnPage.jsx';
import { avecRetour } from '../navigation/retour.js';
import { adresseReprise } from './memoire.js';

export const MESSAGE_SANS_INFORMATIONS =
  'Complétez vos informations fiscales pour un calcul plus précis. En attendant, un taux ' +
  'd’imposition estimé est appliqué.';

export const MESSAGE_AVEC_INFORMATIONS =
  'Informations fiscales renseignées : l’impôt est calculé avec votre TMI et votre taux ' +
  'moyen, détaillés dans le résultat.';

// Maquette BA : pastille orange « % » devant le titre, comme les autres blocs
function IconePourcentage() {
  return (
    <span className="simulation__titre-icone simulation__titre-icone--orange" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d="M19 5 5 19M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />
      </svg>
    </span>
  );
}

export default function MaFiscalite({ estimation, taux, choisirTaux }) {
  const location = useLocation();
  if (!estimation) return null;
  const avec = estimation.avecInformations;
  return (
    <section className="simulation__ma-fiscalite" aria-labelledby="simulation-ma-fiscalite">
      <div className="simulation__ma-fiscalite-texte">
        <h2 id="simulation-ma-fiscalite" className="simulation__titre">
          <IconePourcentage />
          Ma fiscalité
        </h2>
        <p>{avec ? MESSAGE_AVEC_INFORMATIONS : MESSAGE_SANS_INFORMATIONS}</p>
      </div>
      <div className="simulation__ma-fiscalite-actions">
        {!avec && (
          <div className="simulation__champ">
            <label htmlFor="simulation-taux">Taux d’imposition estimé</label>
            <select
              id="simulation-taux"
              value={taux ?? estimation.tauxParDefaut}
              onChange={(e) => choisirTaux(Number(e.target.value))}
            >
              {estimation.tauxProposes.map((t) => (
                <option key={t} value={t}>
                  {formaterPart(t)}
                </option>
              ))}
            </select>
          </div>
        )}
        <LienInterne
          to={avecRetour('/fiscalite', adresseReprise(location))}
          className={`simulation__bouton${avec ? ' simulation__bouton--secondaire' : ''}`}
        >
          {avec ? 'Modifier mes informations fiscales' : 'Renseigner mes informations fiscales'}
        </LienInterne>
      </div>
    </section>
  );
}
