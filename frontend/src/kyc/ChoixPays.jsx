// Liste déroulante de pays avec drapeau (US-04c : nationalité), au modèle « combobox »
// des lecteurs d'écran : on tape pour filtrer (« ita » -> Italie), flèches haut et bas
// pour parcourir, Entrée pour choisir, Échap pour fermer. Valeur = nom du pays en
// français (« France »), celle qui est enregistrée dans les réponses du KYC.
// liste : pays proposés (PAYS par défaut ; NATIONALITES pour la nationalité, AN-24).
import 'flag-icons/css/flag-icons.min.css';
import { useEffect, useId, useRef, useState } from 'react';
import { filtrerPays, MESSAGE_PAYS_INCONNU, PAYS, paysParNom } from './pays.js';

function Drapeau({ code }) {
  return <span className={`fi fi-${code} choix-pays__drapeau`} aria-hidden="true" />;
}

export default function ChoixPays({ id, valeur, changer, invalide, decritPar, liste = PAYS }) {
  const idListe = `${useId()}-liste`;
  const choisi = paysParNom(valeur, liste);
  const [ouvert, setOuvert] = useState(false);
  const [recherche, setRecherche] = useState(null); // null : affiche le pays choisi
  const [actif, setActif] = useState(0);
  const [refus, setRefus] = useState(false); // texte tapé qui n'est pas un pays : refusé
  const refListe = useRef(null);

  const proposes = filtrerPays(recherche ?? '', liste);
  const texte = recherche ?? choisi?.nom ?? valeur ?? '';

  useEffect(() => {
    if (!ouvert) return;
    refListe.current?.querySelector('[data-actif="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [actif, ouvert]);

  function ouvrir() {
    const index = choisi ? filtrerPays('', liste).findIndex((p) => p.code === choisi.code) : 0;
    setActif(Math.max(index, 0));
    setOuvert(true);
  }

  function fermer() {
    setOuvert(false);
    setRecherche(null);
  }

  function choisir(pays) {
    changer(pays.nom);
    setRefus(false);
    fermer();
  }

  // Liste ouverte sur la première suggestion (en surbrillance) : Entrée la choisit
  function saisir(event) {
    setRecherche(event.target.value);
    setActif(0);
    setOuvert(true);
    setRefus(false);
    if (event.target.value === '') changer('');
  }

  // Fermeture de la liste (sortie du champ, clic dans le champ, Entrée sans suggestion) :
  // un nom tapé en entier (sans tenir compte des majuscules ni des accents) vaut choix ;
  // un autre texte est refusé : champ vidé et message (AN-44). Jamais de pays deviné.
  function retenirSaisie() {
    if (recherche !== null && recherche.trim() !== '') {
      const tape = paysParNom(recherche, liste);
      changer(tape ? tape.nom : '');
      setRefus(!tape);
    }
    fermer();
  }

  function touche(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!ouvert) return ouvrir();
      const pas = event.key === 'ArrowDown' ? 1 : -1;
      return setActif((i) => Math.min(Math.max(i + pas, 0), proposes.length - 1));
    }
    if (event.key === 'Enter' && ouvert) {
      event.preventDefault(); // ne pas envoyer le formulaire
      if (proposes[actif]) choisir(proposes[actif]);
      else retenirSaisie();
      return undefined;
    }
    if (event.key === 'Escape' && ouvert) {
      event.preventDefault();
      fermer();
    }
    return undefined;
  }

  const idOption = (code) => `${idListe}-${code}`;
  const idRefus = `${idListe}-refus`;
  const decrit = [decritPar, refus && idRefus].filter(Boolean).join(' ') || undefined;

  return (
    <div className="choix-pays">
      <div className="choix-pays__saisie">
        {choisi && recherche === null && <Drapeau code={choisi.code} />}
        <input
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={ouvert}
          aria-controls={idListe}
          aria-activedescendant={
            ouvert && proposes[actif] ? idOption(proposes[actif].code) : undefined
          }
          aria-invalid={invalide || refus ? true : undefined}
          aria-describedby={decrit}
          placeholder="Choisir un pays…"
          className={choisi && recherche === null ? 'choix-pays__champ--drapeau' : undefined}
          value={texte}
          onChange={saisir}
          onFocus={(e) => e.target.select()}
          onClick={(e) => {
            if (ouvert) return retenirSaisie(); // jamais de saisie perdue en silence
            e.target.select(); // ce qui est tapé remplace le pays affiché
            return ouvrir();
          }}
          onKeyDown={touche}
          onBlur={retenirSaisie}
        />
      </div>
      {refus && (
        <p id={idRefus} className="champ__erreur" role="alert">
          {MESSAGE_PAYS_INCONNU}
        </p>
      )}
      {ouvert && (
        <ul ref={refListe} id={idListe} role="listbox" className="choix-pays__liste">
          {proposes.length === 0 && <li className="choix-pays__vide">Aucun pays trouvé</li>}
          {proposes.map((pays, i) => (
            <li
              key={pays.code}
              id={idOption(pays.code)}
              role="option"
              aria-selected={choisi?.code === pays.code}
              data-actif={i === actif}
              className="choix-pays__option"
              onMouseDown={(e) => e.preventDefault()} // garde le focus dans le champ
              onClick={() => choisir(pays)}
              onMouseEnter={() => setActif(i)}
            >
              <Drapeau code={pays.code} />
              {pays.nom}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
