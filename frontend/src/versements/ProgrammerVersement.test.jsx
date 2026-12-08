import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErreurApi } from '../auth.js';
import ProgrammerVersement from './ProgrammerVersement.jsx';

afterEach(cleanup);

// Critères d'acceptation : Iroko Zen (202 €, déjà porteur), Transitions Europe (200 €,
// minimum 1 000 €), Comète (sans versement programmé) ; date du jour au 17/11/2026
const CONTEXTE = {
  datePremierPrelevementMin: '2026-11-24',
  scpis: [
    {
      id: 3,
      nom: 'Comète',
      prixPart: 250,
      minimum: 1000,
      versementProgramme: false,
      detientDesParts: false,
    },
    {
      id: 1,
      nom: 'Iroko Zen',
      prixPart: 202,
      minimum: 202,
      versementProgramme: true,
      detientDesParts: true,
    },
    {
      id: 2,
      nom: 'Transitions Europe',
      prixPart: 200,
      minimum: 1000,
      versementProgramme: true,
      detientDesParts: false,
    },
  ],
};
const IBAN = 'FR76 3000 6000 0112 3456 7890 189';

const VERSEMENT = {
  id: 2002,
  numero: 'V-2002',
  scpiNom: 'Iroko Zen',
  nombreParts: 1,
  montant: 202,
  intervalleMois: 3,
  echeances: ['2026-12-05', '2027-03-05', '2027-06-05'],
  dossierInitial: null,
};

async function afficher(adresse = '/versements/nouveau', options = {}) {
  const props = {
    lire: vi.fn().mockResolvedValue(CONTEXTE),
    creer: vi.fn().mockResolvedValue(VERSEMENT),
    allerA: vi.fn(),
    seDeconnecter: vi.fn().mockResolvedValue(undefined),
    chargerIdentite: () => Promise.resolve({ nomComplet: '', email: '', profil: null }),
    ...options,
  };
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[adresse]}>
        <Routes>
          <Route path="/versements/nouveau" element={<ProgrammerVersement {...props} />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  return props;
}

const texte = () => document.body.textContent.replace(/\s/g, ' ');
const changer = (libelle, valeur) =>
  fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } });
const choisirScpi = (id) => changer('SCPI du versement', String(id));
const parcours = (libelle) => screen.getByLabelText(libelle).checked;
const bouton = () => screen.getByRole('button', { name: /Activer mon versement/ });
// Pastilles du bandeau (résumé de la saisie)
const pastilles = () => {
  const liste = screen.queryByRole('list', { name: 'Résumé' });
  return liste
    ? within(liste)
        .getAllByRole('listitem')
        .map((li) => li.textContent)
    : [];
};
const montantEcheance = () =>
  screen.queryByText('Montant par échéance')?.nextElementSibling.textContent.replace(/\s/g, ' ');
const remplirPrelevement = () => {
  changer('IBAN du compte à prélever', IBAN);
  fireEvent.click(screen.getByRole('checkbox'));
};

describe('écran Programmer un versement (US-17)', () => {
  it('scénario « investisseur sans aucun investissement » : formulaire en première souscription', async () => {
    await afficher('/versements/nouveau?scpi=2');
    expect(screen.getByRole('heading', { name: 'Programmer un versement' })).toBeTruthy();
    expect(screen.getByLabelText('SCPI du versement').value).toBe('2');
    expect(parcours('Première souscription dans cette SCPI')).toBe(true);
  });

  it('scénario « déjà porteur de parts » : pas d’investissement initial, 202 € par échéance', async () => {
    const { creer } = await afficher();
    choisirScpi(1);
    expect(parcours('Je détiens déjà des parts de cette SCPI')).toBe(true);
    expect(screen.queryByRole('heading', { name: 'Investissement initial' })).toBeNull();

    changer('Parts à chaque échéance', '1');
    changer('Intervalle (en mois)', '3');
    changer('Premier prélèvement', '2026-12-05');
    expect(bouton().disabled).toBe(true);
    remplirPrelevement();
    expect(texte()).toContain('Montant prélevé : 202 € par échéance');
    expect(texte()).toContain('05/12/2026');
    expect(texte()).toContain('05/03/2027');
    expect(texte()).toContain('05/06/2027');
    expect(texte()).toContain('808,00 €');

    await act(async () => fireEvent.click(bouton()));
    expect(creer).toHaveBeenCalledWith({
      scpiId: 1,
      parcours: 'deja_porteur',
      partsInitiales: null,
      nombreParts: 1,
      intervalleMois: 3,
      datePremierPrelevement: '2026-12-05',
      iban: 'FR7630006000011234567890189',
      mandatAccepte: true,
    });
    expect(screen.getByRole('status').textContent).toBe('Votre versement programmé est actif.');
    expect(texte()).toContain('Iroko Zen : 1 part, soit 202 € tous les 3 mois');
  });

  it('scénario « première souscription » : bloc initial puis versement, lien vers le suivi', async () => {
    const creer = vi.fn().mockResolvedValue({
      ...VERSEMENT,
      scpiNom: 'Transitions Europe',
      montant: 200,
      intervalleMois: 1,
      dossierInitial: { id: 1050, numero: 'BS-2026-001050', nombreParts: 5, montant: 1000 },
    });
    await afficher('/versements/nouveau', { creer });
    choisirScpi(2);
    const titres = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titres.indexOf('Investissement initial')).toBe(
      titres.indexOf('Versement programmé') - 1,
    );
    // Parts initiales proposées : celles du minimum
    expect(screen.getByLabelText('Nombre de parts').value).toBe('5');
    remplirPrelevement();

    await act(async () => fireEvent.click(bouton()));
    expect(creer).toHaveBeenCalledWith(
      expect.objectContaining({
        parcours: 'premiere_souscription',
        partsInitiales: 5,
        intervalleMois: 1,
      }),
    );
    expect(
      screen.getByRole('link', { name: /suivre la demande BS-2026-001050/ }).getAttribute('href'),
    ).toBe('/demandes/1050');
  });

  it('scénario « investissement initial sous le minimum » : message, validation impossible', async () => {
    await afficher('/versements/nouveau?scpi=2');
    remplirPrelevement();
    changer('Nombre de parts', '4');
    expect(texte()).toContain(
      'Le minimum à investir pour cette SCPI est de 1 000 €, soit 5 parts.',
    );
    expect(bouton().disabled).toBe(true);
  });

  it('scénario « pas de fraction de part » : 1 , 5 donne 15', async () => {
    await afficher('/versements/nouveau?scpi=1');
    changer('Parts à chaque échéance', '1,5');
    expect(screen.getByLabelText('Parts à chaque échéance').value).toBe('15');
  });

  it('scénario « intervalle hors limites » : 13 mois refusé', async () => {
    await afficher('/versements/nouveau?scpi=1');
    changer('Intervalle (en mois)', '13');
    expect(texte()).toContain('Choisissez un intervalle entre 1 et 12 mois.');
  });

  it('IBAN invalide signalé', async () => {
    await afficher('/versements/nouveau?scpi=1');
    changer('IBAN du compte à prélever', 'FR76 1234');
    expect(texte()).toContain('IBAN invalide');
  });

  it('liste des SCPI : seulement celles qui proposent le versement programmé', async () => {
    await afficher();
    const options = [...screen.getByLabelText('SCPI du versement').options].map((o) => o.text);
    expect(options).toEqual(['Choisissez une SCPI', 'Iroko Zen', 'Transitions Europe']);
  });

  it('scénario « SCPI sans versement programmé » (depuis sa fiche) : message, rien à valider', async () => {
    await afficher('/versements/nouveau?scpi=3');
    expect(texte()).toContain('Versements programmés non disponibles pour cette SCPI.');
    expect(screen.queryByRole('button', { name: /Activer/ })).toBeNull();
  });

  it('le parcours peut être modifié', async () => {
    await afficher('/versements/nouveau?scpi=1');
    fireEvent.click(screen.getByLabelText('Première souscription dans cette SCPI'));
    expect(screen.getByRole('heading', { name: 'Investissement initial' })).toBeTruthy();
  });

  it('refus du backend : message affiché ; KYC non validé : lien vers le KYC', async () => {
    const creer = vi.fn().mockRejectedValue(new ErreurApi(403, 'interdit'));
    await afficher('/versements/nouveau?scpi=1', { creer });
    remplirPrelevement();
    await act(async () => fireEvent.click(bouton()));
    expect(texte()).toContain('Votre KYC doit être validé');
    expect(screen.getByRole('link', { name: 'Compléter mon KYC' })).toBeTruthy();
  });

  it('contexte indisponible : message ; session perdue : connexion', async () => {
    await afficher('/versements/nouveau', {
      lire: vi.fn().mockRejectedValue(new ErreurApi(503, 'Service indisponible')),
    });
    expect(screen.getByRole('alert').textContent).toBe('Service indisponible');
    cleanup();
    const { allerA } = await afficher('/versements/nouveau', {
      lire: vi.fn().mockRejectedValue(new ErreurApi(401, 'non connecté')),
    });
    expect(allerA).toHaveBeenCalledWith('/connexion');
  });

  it('déconnexion depuis le menu', async () => {
    const { seDeconnecter, allerA } = await afficher();
    fireEvent.click(screen.getByRole('button', { name: /Se déconnecter/ }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Oui' })));
    expect(seDeconnecter).toHaveBeenCalled();
    expect(allerA).toHaveBeenCalledWith('/');
  });
});

describe('bandeau de l’écran (maquette « en-têtes homogènes »)', () => {
  it('ouvert depuis une fiche : retour à la fiche, SCPI en surtitre, rythme et montant', async () => {
    await afficher('/versements/nouveau?scpi=1');
    expect(screen.getByRole('link', { name: /Retour à la fiche/ }).getAttribute('href')).toBe(
      '/catalogue/1',
    );
    expect(texte()).toContain('Versements programmés · Iroko Zen');
    expect(texte()).toContain(
      'Investissez à intervalle régulier par prélèvement SEPA, en pleine propriété.',
    );
    expect(pastilles()).toEqual([
      '1 part par échéance',
      'Tous les mois',
      '1er prélèvement le 24/11/2026',
    ]);
    expect(montantEcheance()).toBe('202 €');
    expect(screen.getByRole('link', { name: 'Voir mon portefeuille' }).getAttribute('href')).toBe(
      '/portefeuille',
    );
  });

  it('le bandeau suit la saisie ; rien d’affirmé sur une saisie invalide', async () => {
    await afficher('/versements/nouveau?scpi=1');
    changer('Parts à chaque échéance', '3');
    changer('Intervalle (en mois)', '6');
    expect(pastilles().slice(0, 2)).toEqual(['3 parts par échéance', 'Tous les 6 mois']);
    expect(montantEcheance()).toBe('606 €');
    changer('Parts à chaque échéance', '');
    changer('Intervalle (en mois)', '13');
    changer('Premier prélèvement', '2026-01-01');
    expect(pastilles()).toEqual([]);
    expect(montantEcheance()).toBeUndefined();
  });

  it('ouvert depuis le menu : pas de retour, surtitre seul, pas de montant', async () => {
    await afficher();
    expect(screen.queryByRole('link', { name: /Retour à la fiche/ })).toBeNull();
    expect(texte()).toContain('Versements programmés');
    expect(texte()).not.toContain('Versements programmés ·');
    expect(pastilles()).toEqual([]);
    expect(montantEcheance()).toBeUndefined();
  });

  it('SCPI sans versement programmé : pas de résumé', async () => {
    await afficher('/versements/nouveau?scpi=3');
    expect(texte()).toContain('Versements programmés · Comète');
    expect(pastilles()).toEqual([]);
    expect(montantEcheance()).toBeUndefined();
  });

  it('confirmation : le bandeau reprend le versement créé', async () => {
    await afficher('/versements/nouveau?scpi=1');
    changer('Intervalle (en mois)', '3');
    remplirPrelevement();
    await act(async () => fireEvent.click(bouton()));
    expect(pastilles()).toEqual([
      '1 part par échéance',
      'Tous les 3 mois',
      '1er prélèvement le 05/12/2026',
    ]);
    expect(montantEcheance()).toBe('202 €');
    expect(screen.getAllByRole('link', { name: 'Voir mon portefeuille' })).toHaveLength(1);
  });
});

describe('Programmer un versement : maquette BA', () => {
  const reperes = () =>
    [...document.querySelectorAll('.versement__reperes > div')].map((d) =>
      d.textContent.replace(/\s/g, ' '),
    );

  it('SCPI choisie : photo du Catalogue et repères en pastilles', async () => {
    await afficher();
    expect(document.querySelector('.versement__photo--vide')).not.toBeNull();
    choisirScpi(2);
    expect(document.querySelector('img.versement__photo').getAttribute('src')).toBeTruthy();
    expect(reperes()).toEqual([
      'Prix de la part200 €',
      'Minimum1 000 € (5 parts)',
      'Versement programméproposé',
    ]);
  });

  it('titres de bloc inchangés pour les lecteurs d’écran, numéro d’étape en pastille', async () => {
    await afficher('/versements/nouveau?scpi=2');
    const initial = screen.getByRole('heading', { name: 'Investissement initial' });
    expect(initial.querySelector('.versement__pastille').dataset.numero).toBe('1');
    expect(screen.getByLabelText('Intervalle (en mois)')).toBeDefined();
    expect(document.querySelector('.versement__suffixe span').textContent).toBe('mois');
  });

  it('échéances numérotées', async () => {
    await afficher('/versements/nouveau?scpi=2');
    const numeros = [...document.querySelectorAll('.versement__numero')].map((n) => n.textContent);
    expect(numeros).toEqual(['1', '2', '3']);
  });
});
