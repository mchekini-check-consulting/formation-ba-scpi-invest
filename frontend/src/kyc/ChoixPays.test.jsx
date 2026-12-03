import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ChoixPays from './ChoixPays.jsx';
import { MESSAGE_PAYS_INCONNU, NATIONALITES } from './pays.js';

afterEach(cleanup);

function Exemple({ initial = '', changer = () => {}, liste }) {
  const [valeur, setValeur] = useState(initial);
  return (
    <>
      <label htmlFor="pays">Nationalité</label>
      <ChoixPays
        id="pays"
        liste={liste}
        valeur={valeur}
        changer={(v) => {
          setValeur(v);
          changer(v);
        }}
      />
    </>
  );
}

const champ = () => screen.getByRole('combobox', { name: 'Nationalité' });
const options = () => screen.queryAllByRole('option').map((o) => o.textContent);
const touche = (key) => fireEvent.keyDown(champ(), { key });

describe('liste de pays avec drapeau', () => {
  it('on tape pour filtrer, un clic choisit le pays, son drapeau s’affiche', () => {
    const changer = vi.fn();
    render(<Exemple changer={changer} />);
    fireEvent.change(champ(), { target: { value: 'ital' } });
    expect(options()).toEqual(['Italie']);
    expect(document.querySelector('[role="option"] .fi-it')).not.toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Italie' }));
    expect(changer).toHaveBeenCalledWith('Italie');
    expect(champ().value).toBe('Italie');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.querySelector('.choix-pays__saisie .fi-it')).not.toBeNull();
  });

  it('clavier : flèches pour parcourir, Entrée pour choisir, Échap pour fermer', () => {
    const changer = vi.fn();
    render(<Exemple initial="France" changer={changer} />);
    touche('ArrowDown'); // ouvre sur le pays choisi
    expect(champ().getAttribute('aria-expanded')).toBe('true');
    const actif = () => document.getElementById(champ().getAttribute('aria-activedescendant'));
    expect(actif().textContent).toBe('France');
    touche('ArrowDown');
    touche('ArrowUp');
    touche('ArrowUp');
    touche('Enter');
    expect(changer).toHaveBeenLastCalledWith('Finlande'); // le pays juste avant la France
    touche('ArrowDown');
    touche('Escape');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('nom tapé en entier puis sortie du champ : choisi, sans tenir compte des accents', () => {
    const changer = vi.fn();
    render(<Exemple initial="France" changer={changer} />);
    fireEvent.change(champ(), { target: { value: 'belgique' } });
    fireEvent.blur(champ());
    expect(changer).toHaveBeenLastCalledWith('Belgique');
    fireEvent.change(champ(), { target: { value: 'PEROU' } });
    fireEvent.blur(champ());
    expect(changer).toHaveBeenLastCalledWith('Pérou');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('AN-44 : texte qui n’est pas un pays, sortie du champ : champ vidé et message', () => {
    const changer = vi.fn();
    render(<Exemple initial="France" changer={changer} />);
    fireEvent.change(champ(), { target: { value: 'xyz' } });
    expect(screen.getByText('Aucun pays trouvé')).toBeDefined();
    fireEvent.blur(champ());
    expect(changer).toHaveBeenLastCalledWith('');
    expect(champ().value).toBe('');
    expect(screen.getByRole('alert').textContent).toBe('Choisissez un pays dans la liste');
    expect(champ().getAttribute('aria-invalid')).toBe('true');
    expect(champ().getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
    fireEvent.change(champ(), { target: { value: 'fra' } }); // nouvelle frappe : message retiré
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(champ(), { target: { value: 'Fran' } }); // début de nom : pas un pays
    fireEvent.blur(champ());
    expect(changer).toHaveBeenLastCalledWith('');
    expect(screen.getByRole('alert')).toBeDefined();
  });

  it('AN-44 : « France » tapé puis clic dans le champ : la saisie n’est pas perdue', () => {
    // Avant : le clic fermait la liste en jetant la saisie (champ vidé) ; un clic de plus
    // rouvrait la liste complète, qui recouvre « Suivant »
    const changer = vi.fn();
    render(<Exemple changer={changer} />);
    fireEvent.click(champ());
    fireEvent.change(champ(), { target: { value: 'France' } });
    fireEvent.click(champ()); // ferme la liste
    expect(changer).toHaveBeenLastCalledWith('France');
    expect(champ().value).toBe('France');
    fireEvent.click(champ()); // rouvre : sur la France
    const actif = document.getElementById(champ().getAttribute('aria-activedescendant'));
    expect(actif.textContent).toBe('France');
    touche('Enter');
    expect(changer).toHaveBeenLastCalledWith('France');
  });

  it('AN-44 : « Fran » : la première suggestion est en surbrillance, Entrée la choisit', () => {
    const changer = vi.fn();
    render(<Exemple changer={changer} />);
    fireEvent.change(champ(), { target: { value: 'Fran' } });
    expect(options()[0]).toBe('France');
    expect(screen.getAllByRole('option')[0].getAttribute('data-actif')).toBe('true');
    touche('Enter');
    expect(changer).toHaveBeenLastCalledWith('France');
    fireEvent.change(champ(), { target: { value: 'Fran' } });
    touche('ArrowDown'); // la flèche passe à la 2e
    touche('Enter');
    expect(changer).toHaveBeenLastCalledWith('Guyane française');
  });

  it('Entrée sans suggestion : texte refusé, formulaire non envoyé', () => {
    const changer = vi.fn();
    render(<Exemple initial="France" changer={changer} />);
    fireEvent.change(champ(), { target: { value: 'xyz' } });
    touche('Enter');
    expect(changer).toHaveBeenLastCalledWith('');
    expect(screen.getByRole('alert')).toBeDefined();
  });

  it('champ vidé : plus de pays ; clic : ouvre puis ferme la liste', () => {
    const changer = vi.fn();
    render(<Exemple initial="France" changer={changer} />);
    fireEvent.change(champ(), { target: { value: '' } });
    expect(changer).toHaveBeenLastCalledWith('');
    fireEvent.blur(champ());
    fireEvent.click(champ());
    expect(screen.getByRole('listbox')).toBeDefined();
    fireEvent.mouseEnter(screen.getAllByRole('option')[2]);
    fireEvent.click(champ());
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('entrée dans le champ : le pays affiché est sélectionné, la frappe le remplace', () => {
    render(<Exemple initial="Maroc" />);
    fireEvent.focus(champ());
    expect([champ().selectionStart, champ().selectionEnd]).toEqual([0, 5]);
    fireEvent.click(champ());
    expect(champ().selectionEnd).toBe(5);
  });

  it('ancienne saisie libre (« Française ») : affichée telle quelle, sans drapeau', () => {
    render(<Exemple initial="Française" />);
    expect(champ().value).toBe('Française');
    expect(document.querySelector('.fi')).toBeNull();
  });
});

describe('AN-24 : liste des nationalités (États souverains)', () => {
  it('« Fran » ne propose que France', () => {
    render(<Exemple liste={NATIONALITES} />);
    fireEvent.change(champ(), { target: { value: 'Fran' } });
    expect(options()).toEqual(['France']);
  });

  it('territoire tapé en entier puis sortie du champ : champ vidé et message', () => {
    const changer = vi.fn();
    render(<Exemple initial="France" liste={NATIONALITES} changer={changer} />);
    fireEvent.change(champ(), { target: { value: 'Guadeloupe' } });
    fireEvent.blur(champ());
    expect(changer).toHaveBeenLastCalledWith('');
    expect(screen.getByRole('alert').textContent).toBe(MESSAGE_PAYS_INCONNU);
    // un État de la liste tapé en entier est retenu
    fireEvent.change(champ(), { target: { value: 'etats-unis' } });
    fireEvent.blur(champ());
    expect(changer).toHaveBeenLastCalledWith('États-Unis');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sans liste : tous les pays et territoires', () => {
    render(<Exemple />);
    fireEvent.change(champ(), { target: { value: 'Guyane' } });
    expect(options()).toContain('Guyane française');
  });
});
