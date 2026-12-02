// Liste déroulante sur fond blanc, à la hauteur des champs voisins (la liste native du
// navigateur, sans bordure, se voyait mal). Ouverte, la liste prend le clavier : flèches,
// Entrée ou Espace pour choisir, Tab ou Échap pour fermer.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useFermeture } from './useFermeture.js';

// Rang de l'option visée par un événement (clic, souris) sur la liste
const rang = (e) => Number(e.target.closest('[role="option"]')?.dataset.rang ?? -1);

export default function ListeDeroulante({ libelle, valeur, options, onChange }) {
  const id = useId();
  const cadre = useRef(null);
  const bouton = useRef(null);
  const liste = useRef(null);
  const [ouvert, setOuvert] = useState(false);
  const choisi = Math.max(
    0,
    options.findIndex((o) => o.valeur === valeur),
  );
  const [actif, setActif] = useState(choisi);
  const fermer = useCallback(() => setOuvert(false), []);
  useFermeture(cadre, ouvert, fermer);
  useEffect(() => {
    if (ouvert) liste.current?.focus();
  }, [ouvert]);

  const ouvrir = () => {
    setActif(choisi);
    setOuvert(true);
  };
  const choisir = (i) => {
    onChange(options[i].valeur);
    setOuvert(false);
    bouton.current?.focus();
  };
  const clavierBouton = (e) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      ouvrir();
    }
  };
  const clavierListe = (e) => {
    if (e.key === 'ArrowDown') setActif((i) => Math.min(i + 1, options.length - 1));
    else if (e.key === 'ArrowUp') setActif((i) => Math.max(i - 1, 0));
    else if (e.key === 'Enter' || e.key === ' ') choisir(actif);
    else if (e.key === 'Tab') {
      setOuvert(false);
      return;
    } else return;
    e.preventDefault();
  };
  const clic = (e) => {
    const i = rang(e);
    if (i >= 0) choisir(i);
  };
  const survol = (e) => {
    const i = rang(e);
    if (i >= 0) setActif(i);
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
        onClick={() => (ouvert ? setOuvert(false) : ouvrir())}
        onKeyDown={clavierBouton}
      >
        <span className="liste-deroulante__valeur">{options[choisi]?.libelle}</span>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </button>
      {ouvert && (
        <ul
          ref={liste}
          className="liste-deroulante__options"
          role="listbox"
          tabIndex={-1}
          aria-labelledby={`${id}-libelle`}
          aria-activedescendant={`${id}-option-${actif}`}
          onKeyDown={clavierListe}
          onClick={clic}
          onMouseMove={survol}
        >
          {options.map((o, i) => (
            <li
              key={o.valeur}
              id={`${id}-option-${i}`}
              data-rang={i}
              role="option"
              aria-selected={i === choisi}
              className={i === actif ? 'liste-deroulante__option--active' : undefined}
            >
              {o.libelle}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
