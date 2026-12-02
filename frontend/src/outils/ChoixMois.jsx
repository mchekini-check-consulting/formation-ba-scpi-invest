// Champ « mois » : saisie AAAA-MM au clavier, ou choix dans un calendrier mois/année.
// Remplace <input type="month">, vide et sans calendrier dans Safari et Firefox.
import { useCallback, useId, useRef, useState } from 'react';
import { useFermeture } from './useFermeture.js';

export const FORMAT_MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;
const COURTS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];
const LONGS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

export default function ChoixMois({ libelle, valeur, onChange, aujourdhui }) {
  // Année proposée sans saisie : l'année en cours (date du jour lue au clic, pas à l'affichage)
  const anneeEnCours = () => (aujourdhui ?? new Date()).getFullYear();
  const id = useId();
  const cadre = useRef(null);
  const champ = useRef(null);
  const [ouvert, setOuvert] = useState(false);
  const valide = FORMAT_MOIS.test(valeur);
  const [annee, setAnnee] = useState(0);
  const fermer = useCallback(() => setOuvert(false), []);
  useFermeture(cadre, ouvert, fermer);

  const basculer = () => {
    if (!ouvert) setAnnee(valide ? Number(valeur.slice(0, 4)) : anneeEnCours());
    setOuvert(!ouvert);
  };
  const choisir = (m) => {
    onChange(`${annee}-${String(m + 1).padStart(2, '0')}`);
    setOuvert(false);
    champ.current?.focus();
  };

  return (
    <div className="boite-scpi__champ choix-mois" ref={cadre}>
      <label htmlFor={id}>{libelle}</label>
      <input
        ref={champ}
        id={id}
        inputMode="numeric"
        autoComplete="off"
        placeholder="AAAA-MM"
        maxLength={7}
        value={valeur}
        aria-invalid={valeur !== '' && !valide}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        className="choix-mois__ouvrir"
        aria-label={`Choisir le mois : ${libelle}`}
        aria-haspopup="dialog"
        aria-expanded={ouvert}
        onClick={basculer}
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">
          <rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" />
          <path d="M2 6.5h12M5 1.5v3M11 1.5v3" stroke="currentColor" />
        </svg>
      </button>
      {ouvert && (
        <div
          className="choix-mois__fenetre"
          role="dialog"
          aria-label={`${libelle} : mois et année`}
        >
          <div className="choix-mois__annee">
            <button type="button" aria-label="Année précédente" onClick={() => setAnnee(annee - 1)}>
              ‹
            </button>
            <b aria-live="polite">{annee}</b>
            <button type="button" aria-label="Année suivante" onClick={() => setAnnee(annee + 1)}>
              ›
            </button>
          </div>
          <div className="choix-mois__mois">
            {COURTS.map((court, m) => {
              const code = `${annee}-${String(m + 1).padStart(2, '0')}`;
              return (
                <button
                  key={court}
                  type="button"
                  aria-label={`${LONGS[m]} ${annee}`}
                  aria-pressed={code === valeur}
                  onClick={() => choisir(m)}
                >
                  {court}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
