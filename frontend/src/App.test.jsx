import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import App from './App';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const texteDe = (selecteur) => document.querySelector(selecteur).textContent;

describe('App', () => {
  it('présente SCPI Invest+ (accroche SCPI-18)', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Choisissez vos SCPI en confiance.',
    );
    expect(screen.getByRole('link', { name: 'SCPI Invest+ — accueil' }).textContent).toBe(
      'SCPI INVEST+',
    );
    const heros = texteDe('.heros');
    expect(heros).toContain('La plateforme des investisseurs en SCPI');
    expect(heros).toContain(
      'Comparez les SCPI selon vos critères et faites-vous accompagner jusqu’à la souscription.',
    );
    expect([...document.querySelectorAll('.heros__notes li')].map((n) => n.textContent)).toEqual([
      'Sans engagement',
      'Accompagnement gratuit',
      'Aucun fonds ne transite par la plateforme',
    ]);
  });

  it('sections dans l’ordre de la maquette', () => {
    render(<App />);
    const sections = [...document.querySelectorAll('main > section')].map(
      (s) => s.id || s.className,
    );
    expect(sections).toEqual([
      'panneau heros',
      'probleme',
      'fonctionnement',
      'avantages',
      'offres',
      'faq',
      'cta-final',
    ]);
    expect(
      document.querySelector('header').compareDocumentPosition(document.querySelector('main')),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(document.querySelector('main').nextElementSibling.tagName).toBe('FOOTER');
  });

  it('menu de l’en-tête : une ancre par section', () => {
    render(<App />);
    const liens = screen.getByRole('navigation', { name: 'Navigation' }).querySelectorAll('a');
    const ancres = [...liens].map((l) => [l.textContent, l.getAttribute('href')]);
    expect(ancres).toEqual([
      ['Comment ça marche', '#fonctionnement'],
      ['Avantages', '#avantages'],
      ['Offres', '#offres'],
      ['FAQ', '#faq'],
    ]);
    ancres.forEach(([, href]) => expect(document.querySelector(href)).toBeTruthy());
  });

  it('tous les boutons d’inscription mènent à /inscription', () => {
    render(<App />);
    const noms = [
      'Créer mon compte',
      'Créer mon compte gratuit',
      'Explorer les SCPI',
      'Essayer Premium',
    ];
    noms.forEach((nom) =>
      screen
        .getAllByRole('link', { name: nom })
        .forEach((lien) => expect(lien.getAttribute('href')).toBe('/inscription')),
    );
    // en-tête, offre Essentiel, appel à l'action final
    expect(screen.getAllByRole('link', { name: 'Créer mon compte' })).toHaveLength(3);
    expect(texteDe('header')).toContain('Créer mon compte');
    expect(texteDe('.heros')).toContain('Créer mon compte gratuit');
    expect(texteDe('.heros')).toContain('Explorer les SCPI');
  });

  it('donne accès à la connexion', () => {
    render(<App />);
    const lien = screen.getByRole('link', { name: 'Se connecter' });
    expect(lien.getAttribute('href')).toBe('/connexion');
  });

  it('problème : 2 cartes « Avant »', () => {
    render(<App />);
    expect(texteDe('#probleme h2')).toBe('Investir en SCPI ne devrait pas être un casse-tête.');
    expect(texteDe('#probleme')).toContain(
      'Des centaines de SCPI, des indicateurs difficiles à comparer… SCPI INVEST+ remet de la clarté à chaque étape.',
    );
    expect([...document.querySelectorAll('#probleme h3')].map((t) => t.textContent)).toEqual([
      'Trop de choix, peu de repères',
      'Seul face à la décision',
    ]);
  });

  it('décrit le parcours en 3 étapes et 4 avantages', () => {
    render(<App />);
    const titres = (id) =>
      [...document.querySelectorAll(`#${id} h3`)].map((titre) => titre.textContent);
    expect(texteDe('#fonctionnement h2')).toBe('De la recherche à la souscription, en 3 étapes');
    expect(titres('fonctionnement')).toEqual(['Recherchez', 'Comparez', 'Soyez accompagné']);
    expect(texteDe('#avantages h2')).toBe('Pourquoi choisir SCPI INVEST+');
    expect(titres('avantages')).toEqual([
      'Recherche par critères',
      'Comparateur côte à côte',
      'Accompagnement gratuit',
      'Votre argent reste chez vous',
    ]);
    expect(document.querySelectorAll('#avantages .avantage__icone svg')).toHaveLength(4);
  });

  it('offres Essentiel (gratuit) et Premium', () => {
    render(<App />);
    expect(texteDe('#offres h2')).toBe('Une offre pour chaque investisseur');
    const offres = [...document.querySelectorAll('#offres .offre')];
    expect(offres.map((o) => o.querySelector('h3').textContent)).toEqual(['Essentiel', 'Premium']);
    const [essentiel, premium] = offres.map((o) => o.textContent);
    expect(essentiel).toContain('Gratuit');
    expect(essentiel).toContain('Comparateur jusqu’à 3 SCPI');
    expect(essentiel).toContain('Accompagnement jusqu’à la souscription');
    expect(premium).toContain('Investisseurs avertis');
    expect(premium).toContain('Prix à venir');
    expect(premium).toContain('Indicateurs avancés (TOF, WALT, report à nouveau)');
    expect(premium).toContain('Alertes et exports PDF');
  });

  it('FAQ : 3 questions en accordéon, toutes fermées au départ', () => {
    render(<App />);
    expect(texteDe('#faq h2')).toBe('Questions fréquentes');
    const questions = [...document.querySelectorAll('#faq details')];
    expect(questions.map((q) => q.querySelector('summary').textContent)).toEqual([
      'L’accompagnement est-il vraiment gratuit ?',
      'Est-ce que je verse mon argent à SCPI INVEST+ ?',
      'Quelles SCPI sont proposées ?',
    ]);
    questions.forEach((q) => expect(q.open).toBe(false));
    const resume = questions[1].querySelector('summary');
    fireEvent.click(resume);
    expect(questions[1].open).toBe(true);
    fireEvent.click(resume);
    expect(questions[1].open).toBe(false);
  });

  it('appel à l’action final', () => {
    render(<App />);
    expect(texteDe('#cta-final h2')).toBe('Prêt à investir plus sereinement ?');
    expect(texteDe('#cta-final')).toContain('Créez votre compte en 2 minutes.');
    const lien = document.querySelector('#cta-final a');
    expect(lien.textContent).toBe('Créer mon compte');
    expect(lien.getAttribute('href')).toBe('/inscription');
  });

  // Recette AN-06 : comparateur à 3 emplacements, cashback variable, pas d'import
  it('ne promet que ce que la plateforme fait', () => {
    render(<App />);
    const page = document.body.textContent;
    expect(page).not.toMatch(/4 SCPI|Jusqu’à 4/);
    expect(page).not.toMatch(/commission identique/i);
    expect(page).not.toMatch(/Import automatique des relevés/i);
    expect(texteDe('main')).not.toMatch(/relevé|import|portefeuille/i);
    expect(texteDe('.chiffres')).toContain('3SCPI comparées côte à côte');
  });

  it('session ouverte : « Mon espace » à la place de la connexion et de l’inscription', () => {
    sessionStorage.setItem('scpi-invest.session', 'jeton');
    render(<App />);
    expect(screen.queryByRole('link', { name: 'Se connecter' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Créer mon compte/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Explorer les SCPI' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Essayer Premium' })).toBeNull();
    expect(document.querySelector('#cta-final')).toBeNull();
    expect(screen.getByRole('link', { name: 'Mon espace' }).getAttribute('href')).toBe(
      '/catalogue',
    );
    expect(screen.getByRole('link', { name: 'Accéder à mon espace' }).getAttribute('href')).toBe(
      '/catalogue',
    );
  });

  it('donne accès aux définitions des indicateurs', () => {
    render(<App />);
    const lien = screen.getByRole('link', { name: /Voir les définitions des indicateurs/ });
    expect(lien.getAttribute('href')).toBe('/indicateurs');
  });

  it('pied de page : liens légaux et statut réglementaire', () => {
    render(<App />);
    const liens = screen.getByRole('navigation', { name: 'Liens légaux' }).querySelectorAll('a');
    expect([...liens].map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Mentions légales', '/mentions-legales'],
      ['Politique de confidentialité', '/confidentialite'],
      ['CGU', '/cgu'],
      ['Contact', '/contact'],
    ]);
    const pied = texteDe('footer');
    expect(pied).toContain('immatriculé à l’ORIAS sous le numéro 08066027');
    expect(pied).not.toContain('[STATUT');
  });

  // Outil de test de l'import du catalogue : dev et poste (localhost dans les tests)
  it('pied de page : lien vers l’import du catalogue, hors des liens légaux', () => {
    render(<App />);
    const lien = screen.getByRole('link', { name: /Import du catalogue/ });
    expect(lien.getAttribute('href')).toBe('/outils/import-catalogue');
    expect(lien.closest('footer')).toBeTruthy();
    expect(lien.closest('nav')).toBeNull();
  });
});
