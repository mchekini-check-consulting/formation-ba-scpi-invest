// Liste déroulante sur fond blanc, à la hauteur des champs voisins (la liste native du
// navigateur, sans bordure, se voyait mal). Clavier : flèches, Entrée, Échap.
import { useCallback, useId, useRef, useState } from 'react';
import { useFermeture } from './useFermeture.js';

export default function ListeDeroulante({ libelle, valeur, options, onChange }) {
  const id = useId();
  const cadre = useRef(null);
  const bouton = useRef(null);
  const [ouvert, setOuvert] = useState(false);
  const choisi = Math.max(
    0,
    options.findIndex((o) => o.valeur === valeur),
  );
  const [actif, setActif] = useState(choisi);
  const fermer = useCallback(() => setOuvert(false), []);
  useFermeture(cadre, ouvert, fermer);

  const ouvrir = () => {
    setActif(choisi);
    setOuvert(true);
  };
  const choisir = (i) => {
    onChange(options[i].valeur);
    setOuvert(false);
    bouton.current?.focus();
  };
  const clavier = (e) => {
    if (!ouvert) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        ouvrir();
      }
      return;
    }
    if (e.key === 'ArrowDown') setActif((i) => Math.min(i + 1, options.length - 1));
    else if (e.key === 'ArrowUp') setActif((i) => Math.max(i - 1, 0));
    else if (e.key === 'Enter' || e.key === ' ') choisir(actif);
    else if (e.key === 'Tab') setOuvert(false);
    else return;
    if (e.key !== 'Tab') e.preventDefault();
  };

  return (
    <div className="boite-scpi__champ liste-deroulante" ref={cadre}>
      <span id={`${id}-libelle`}>{libelle}</span>
      <button
        ref={bouton}
        type="button"
        id={`${id}-bouton`}
        className="liste-deroulante__bouton"
        title={options[choisi]?.libelle}
        aria-haspopup="listbox"
        aria-expanded={ouvert}
        aria-labelledby={`${id}-libelle ${id}-bouton`}
        aria-activedescendant={ouvert ? `${id}-option-${actif}` : undefined}
        onClick={() => (ouvert ? setOuvert(false) : ouvrir())}
        onKeyDown={clavier}
      >
        <span className="liste-deroulante__valeur">{options[choisi]?.libelle}</span>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </button>
      {ouvert && (
        <ul className="liste-deroulante__options" role="listbox" aria-labelledby={`${id}-libelle`}>
          {options.map((o, i) => (
            <li
              key={o.valeur}
              id={`${id}-option-${i}`}
              role="option"
              aria-selected={i === choisi}
              className={i === actif ? 'liste-deroulante__option--active' : undefined}
              onMouseEnter={() => setActif(i)}
              onClick={() => choisir(i)}
            >
              {o.libelle}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
