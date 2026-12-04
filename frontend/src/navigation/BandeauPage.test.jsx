import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import BandeauPage from './BandeauPage.jsx';

afterEach(cleanup);

function afficher(proprietes) {
  render(
    <MemoryRouter>
      <BandeauPage titre="Mon écran" {...proprietes} />
    </MemoryRouter>,
  );
  return screen.getByRole('heading', { level: 1 }).closest('header');
}

const ACTION = (
  <button type="button" className="fiche__bouton">
    Agir
  </button>
);

describe('BandeauPage (en-tête commun des écrans connectés)', () => {
  it('titre seul : <h1 id="titre-page">, sans retour, surtitre, sous-titre ni pastilles', () => {
    const bandeau = afficher();
    const titre = screen.getByRole('heading', { level: 1, name: 'Mon écran' });
    expect(titre.id).toBe('titre-page');
    expect(within(bandeau).queryByRole('link')).toBeNull();
    expect(bandeau.querySelector('.fiche__gerant')).toBeNull();
    expect(bandeau.querySelector('.bandeau-page__soustitre')).toBeNull();
    expect(within(bandeau).queryByRole('list')).toBeNull();
    expect(bandeau.querySelector('.fiche__taux')).toBeNull();
    expect(bandeau.querySelector('.fiche__actions')).toBeNull();
  });

  it('avec retour : lien vers l’écran parent, flèche décorative', () => {
    const bandeau = afficher({ retour: { to: '/profil', libelle: 'Retour à mon profil' } });
    const lien = within(bandeau).getByRole('link', { name: 'Retour à mon profil' });
    expect(lien.getAttribute('href')).toBe('/profil');
    expect(lien.querySelector('[aria-hidden="true"]').textContent).toBe('←');
  });

  it('surtitre, sous-titre et pastilles (avec leur classe)', () => {
    const bandeau = afficher({
      surtitre: 'Espace investisseur · Marie Curie',
      soustitre: 'Une phrase d’explication.',
      pastilles: [{ libelle: 'Seul' }, { libelle: 'À faire', classe: 'pastille--attente' }],
    });
    expect(bandeau.querySelector('.fiche__gerant').textContent).toBe(
      'Espace investisseur · Marie Curie',
    );
    expect(bandeau.querySelector('.bandeau-page__soustitre').textContent).toBe(
      'Une phrase d’explication.',
    );
    const liste = within(bandeau).getByRole('list', { name: 'Résumé' });
    const items = within(liste).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['Seul', 'À faire']);
    expect(items[1].className).toBe('pastille--attente');
  });

  it('chiffre clé à droite et actions sur leur propre ligne, sous l’identité', () => {
    const bandeau = afficher({
      chiffre: { libelle: 'Parts de quotient familial', valeur: '2,5' },
      actions: ACTION,
    });
    const identite = bandeau.querySelector('.fiche__identite');
    const chiffre = identite.querySelector('.fiche__taux');
    expect(chiffre.textContent).toBe('Parts de quotient familial2,5');
    expect(chiffre.querySelector('.fiche__taux-valeur').textContent).toBe('2,5');
    // Actions : hors du bloc d'identité, dernier enfant du bandeau
    expect(identite.querySelector('.fiche__actions')).toBeNull();
    const actions = bandeau.querySelector(':scope > .fiche__actions');
    expect(within(actions).getByRole('button', { name: 'Agir' })).toBeTruthy();
    expect(bandeau.lastElementChild).toBe(actions);
  });

  it('chiffre sans actions : pas de ligne d’actions', () => {
    const bandeau = afficher({ chiffre: { libelle: 'Étape', valeur: '1 / 5' } });
    expect(bandeau.querySelector('.fiche__taux')).toBeTruthy();
    expect(bandeau.querySelector('.fiche__actions')).toBeNull();
  });

  it('actions sans chiffre : à droite, dans le bloc d’identité', () => {
    const bandeau = afficher({ actions: ACTION });
    expect(bandeau.querySelector('.fiche__taux')).toBeNull();
    const actions = bandeau.querySelector('.fiche__identite > .fiche__actions');
    expect(within(actions).getByRole('button', { name: 'Agir' })).toBeTruthy();
    expect(bandeau.querySelectorAll('.fiche__actions')).toHaveLength(1);
  });

  it('hors routeur : le retour reste un lien simple', () => {
    render(<BandeauPage titre="Mon écran" retour={{ to: '/catalogue', libelle: 'Catalogue' }} />);
    expect(screen.getByRole('link', { name: 'Catalogue' }).getAttribute('href')).toBe('/catalogue');
  });
});
