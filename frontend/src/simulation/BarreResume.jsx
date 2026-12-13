// Barre résumé de l'écran Simuler (retours utilisateurs : le Résultat, sous la saisie, passe
// inaperçu si on ne descend pas). Collée en bas de l'écran tant que le bloc Résultat n'est
// pas visible : montant investi, revenus après impôt par an, SCPI non prises en compte, et
// « Voir le résultat » qui descend jusqu'au bloc. Masquée dès que le Résultat apparaît.
import { useEffect, useState } from 'react';
import Icone from '../fiche/Icone.jsx';
import { formaterEuros, formaterMontantCalcule } from '../utils/format.js';
import { pluriel } from '../utils/pluriel.js';

// Le bloc Résultat est « vu » quand il est monté dans les 60 % du haut de l'écran : un bout
// qui dépasse en bas (une seule SCPI saisie) ne suffit pas, la barre reste affichée
export const ZONE_VUE = '0px 0px -40% 0px';

// Le bloc Résultat est-il vu ? Sans IntersectionObserver (navigateur ancien, tests) :
// considéré vu, la barre ne s'affiche pas
function useVisible(zone) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const element = zone.current;
    if (!element || typeof IntersectionObserver === 'undefined') return undefined;
    const observateur = new IntersectionObserver(([entree]) => setVisible(entree.isIntersecting), {
      rootMargin: ZONE_VUE,
    });
    observateur.observe(element);
    return () => observateur.disconnect();
  }, [zone]);
  return visible;
}

// Revenus de la barre : après impôt une fois l'impôt connu, bruts s'il est indisponible
function revenus({ net, brut, impotIndisponible }) {
  if (net) return { libelle: 'Revenus après impôt', valeur: `${formaterMontantCalcule(net)}/an` };
  if (impotIndisponible) {
    return { libelle: 'Revenus bruts', valeur: `${formaterMontantCalcule(brut)}/an` };
  }
  return { libelle: 'Revenus après impôt', valeur: '…' };
}

export default function BarreResume({ zone, montant, net, brut, impotIndisponible, exclues }) {
  const resultatVisible = useVisible(zone);
  if (resultatVisible) return null;
  const { libelle, valeur } = revenus({ net, brut, impotIndisponible });
  return (
    <aside className="simulation__barre" aria-label="Résumé de la simulation">
      <p className="simulation__barre-titre">
        <span className="simulation__barre-icone" aria-hidden="true">
          <Icone nom="evolution" />
        </span>
        Votre résultat
      </p>
      <dl className="simulation__barre-chiffres">
        <div>
          <dt>Montant investi</dt>
          <dd>{formaterEuros(montant)}</dd>
        </div>
        <div>
          <dt>{libelle}</dt>
          <dd>{valeur}</dd>
        </div>
      </dl>
      {exclues > 0 && (
        <p className="simulation__barre-alerte">
          {pluriel(exclues, 'SCPI', 'SCPI')} non prise{exclues > 1 ? 's' : ''} en compte
        </p>
      )}
      <button
        type="button"
        className="simulation__barre-bouton"
        onClick={() => zone.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })}
      >
        Voir le résultat{' '}
        <span className="simulation__barre-fleche" aria-hidden="true">
          ↓
        </span>
      </button>
    </aside>
  );
}
