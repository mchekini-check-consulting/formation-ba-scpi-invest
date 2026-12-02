import { describe, expect, it, vi } from 'vitest';
import { depotMemoire as depotEnMemoire } from './depot-memoire.js';
import {
  creerServiceVirements,
  ERREURS,
  ErreurVirement,
  KAFKA_DESACTIVE,
  KAFKA_MUET,
  normaliserBic,
  normaliserIban,
} from './service.js';

const TOPIC = 'banque.virement.v1';
const IBAN_SCPI = 'FR7630006000011234567890189';
const BIC_SCPI = 'AGRIFRPPXXX';
const REFERENCE = 'SIP-COME-20261113-4HX8QA';
// 24/11/2026 à 0 h 30 à Paris (23 h 30 UTC la veille) : date d'exécution de Paris
const MAINTENANT = new Date('2026-11-23T23:30:00Z');

const depotMemoire = () => depotEnMemoire(() => MAINTENANT);

function preparer() {
  const publier = vi.fn().mockResolvedValue(undefined);
  let n = 0;
  const service = creerServiceVirements(
    publier,
    TOPIC,
    depotMemoire(),
    () => `v-${++n}`,
    () => MAINTENANT,
  );
  return { publier, service };
}

const saisie = (champs: Record<string, unknown> = {}) => ({
  ibanBeneficiaire: 'fr76 3000 6000 0112 3456 7890 189',
  bicBeneficiaire: 'agrifrppxxx',
  montant: 3000,
  libelle: `  ${REFERENCE} `,
  ...champs,
});

describe('IBAN et BIC du bénéficiaire', () => {
  it.each([
    [IBAN_SCPI, IBAN_SCPI],
    ['fr76 3000 6000 0112 3456 7890 189', IBAN_SCPI],
    ['DE89370400440532013000', 'DE89370400440532013000'],
  ])('IBAN valide %s', (valeur, attendu) => {
    expect(normaliserIban(valeur)).toBe(attendu);
  });

  it.each([[undefined], [42], [''], ['FR7630006000011234567890188'], ['FR76AB']])(
    'IBAN invalide %j (format ou clé)',
    (valeur) => {
      expect(normaliserIban(valeur)).toBeNull();
    },
  );

  it.each([
    [BIC_SCPI, BIC_SCPI],
    [' agrifrpp ', 'AGRIFRPP'],
  ])('BIC valide %j', (valeur, attendu) => {
    expect(normaliserBic(valeur)).toBe(attendu);
  });

  it.each([[undefined], ['AGRI'], ['AGRIFRPPXX'], ['1GRIFRPP']])('BIC invalide %j', (valeur) => {
    expect(normaliserBic(valeur)).toBeNull();
  });
});

describe('virement de l’investisseur (US-15)', () => {
  it('publié pour la SCPI, puis gardé dans l’historique', async () => {
    const { publier, service } = preparer();
    const virement = await service.emettre(saisie());
    expect(virement).toEqual({
      idMessage: 'v-1',
      ibanBeneficiaire: IBAN_SCPI,
      bicBeneficiaire: BIC_SCPI,
      montant: 3000,
      libelle: REFERENCE,
      dateExecution: '2026-11-24',
    });
    expect(publier).toHaveBeenCalledWith(TOPIC, IBAN_SCPI, virement);
    expect(await service.liste()).toEqual([{ ...virement, emisLe: MAINTENANT.toISOString() }]);
  });

  // US-18, outil de test : date choisie, passée ou future ; vide : aujourd'hui
  it.each([
    ['2026-01-15', '2026-01-15'],
    ['2027-06-30', '2027-06-30'],
    ['', '2026-11-24'],
    [null, '2026-11-24'],
  ])('date du virement %j : %s', async (date, attendue) => {
    const { service } = preparer();
    expect((await service.emettre(saisie({ dateExecution: date }))).dateExecution).toBe(attendue);
  });

  it.each([['2999,99'], ['2999.99'], [2999.99]])('montant saisi %j : 2999,99 €', async (m) => {
    const { service } = preparer();
    expect((await service.emettre(saisie({ montant: m }))).montant).toBe(2999.99);
  });

  it.each([
    [{ ibanBeneficiaire: 'FR7630006000011234567890188' }, ERREURS.iban],
    [{ bicBeneficiaire: 'AGRI' }, ERREURS.bic],
    [{ montant: 0 }, ERREURS.montant],
    [{ montant: -10 }, ERREURS.montant],
    [{ montant: 10.001 }, ERREURS.montant],
    [{ montant: 1_000_000.01 }, ERREURS.montant],
    [{ montant: 'trois mille' }, ERREURS.montant],
    [{ libelle: '   ' }, ERREURS.libelle],
    [{ libelle: 'x'.repeat(141) }, ERREURS.libelle],
    [{ libelle: undefined }, ERREURS.libelle],
    [{ dateExecution: '24/11/2026' }, ERREURS.dateExecution],
    [{ dateExecution: '2026-02-30' }, ERREURS.dateExecution],
    [{ dateExecution: '1999-12-31' }, ERREURS.dateExecution],
  ])('saisie %j : 400 (%s), rien publié', async (champs, message) => {
    const { publier, service } = preparer();
    await expect(service.emettre(saisie(champs))).rejects.toMatchObject({ status: 400, message });
    expect(publier).not.toHaveBeenCalled();
  });

  it('publication en échec : virement non gardé', async () => {
    const { publier, service } = preparer();
    publier.mockRejectedValueOnce(new Error('Kafka indisponible'));
    await expect(service.emettre(saisie())).rejects.toThrow('Kafka indisponible');
    expect(await service.liste()).toEqual([]);
  });

  it('Kafka ne répond pas en 10 s : 503 avec un message clair, virement non gardé', async () => {
    vi.useFakeTimers();
    try {
      const publier = vi.fn(() => new Promise(() => undefined)); // jamais de réponse
      const service = creerServiceVirements(publier, TOPIC, depotMemoire());
      const resultat = service.emettre(saisie()).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(9_999);
      await vi.advanceTimersByTimeAsync(1);
      expect(await resultat).toMatchObject({ status: 503, message: KAFKA_MUET });
      expect(await service.liste()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Kafka répond avant le délai : virement envoyé normalement', async () => {
    const publier = vi.fn(() => new Promise((ok) => setTimeout(ok, 5)));
    const service = creerServiceVirements(publier, TOPIC, depotMemoire(), undefined, undefined, 50);
    await expect(service.emettre(saisie())).resolves.toMatchObject({ montant: 3000 });
  });

  it('sans Kafka : 503', async () => {
    const service = creerServiceVirements(null, TOPIC, depotMemoire());
    const erreur = await service.emettre(saisie()).catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(ErreurVirement);
    expect(erreur).toMatchObject({ status: 503, message: KAFKA_DESACTIVE });
  });
});
