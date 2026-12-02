import { randomUUID } from 'node:crypto';
import { ErreurEnvoi, KAFKA_DESACTIVE, type Publier } from './accuses.js';
import type { TypeInvestissement } from './boite.js';
import { dateSaisie } from './dates.js';
import type { MessageMouvement } from './prelevements.js';

// Outil de test (US-18) : la SCPI simulée verse les revenus d'une période à tous ses
// placements sur une SCPI, comme une vraie société de gestion qui annonce un « acompte de
// X € par part » : le testeur choisit la SCPI, la période (mois de début et de fin) et le
// montant par part pour la période. Pour chaque placement de cette SCPI :
//   - nue-propriété : pas de revenus (ils vont à l'usufruitier) ;
//   - usufruit : seulement les mois compris dans la durée du démembrement ;
//   - mois en jouissance = mois de la période dont le 1er jour est au plus tôt la date
//     d'entrée en jouissance ; aucun : hors jouissance ;
//   - montant = parts × montant par part × mois en jouissance ÷ mois de la période, au
//     centime ;
//   - période qui recoupe un versement déjà fait à ce placement : rien (un mois n'est payé
//     qu'une fois).
// Placements de la SCPI (registre) : dossiers ponctuels payés (virement rapproché, US-15) et
// prélèvements effectués des versements programmés (US-18).
// Pour chaque placement payé : message à SCPI Invest sur scpi.revenus.distribution.v1
// (format validé par le BA le 02/12/2026 : idMessage, referencePaiement, codeSCPI,
// periodeDebut, periodeFin, montantParPart, nombreParts, moisEnJouissance, montant,
// dateVersement) et crédit pour la banque de l'investisseur (banque.mouvement.v1).
// Variantes : apercu (calcul seul, rien n'est envoyé), verser, doublon (dernier versement
// renvoyé à l'identique), invalide (sans referencePaiement).
// Outil de test (option 1 du BA, 02/12/2026) : date du versement imposable (vide :
// aujourd'hui, heure de Paris).

export const VARIANTES_REVENUS = ['apercu', 'verser', 'doublon', 'invalide'] as const;
export type VarianteRevenus = (typeof VARIANTES_REVENUS)[number];

// Placement détenu chez la SCPI, désigné par la référence de son paiement
export type Placement = {
  referencePaiement: string; // SIP-… (virement) ou PRL-… (prélèvement)
  origine: string; // dossier BS-… ou versement V-…
  codeScpi: string;
  nomScpi: string | null;
  type: TypeInvestissement;
  nombreParts: number;
  dateJouissance: string; // AAAA-MM-JJ
  dureeDemembrement: number | null; // années
};

export type StatutLigne = 'a_verser' | 'nue_propriete' | 'hors_jouissance' | 'deja_verse';

export type LigneRevenus = Placement & {
  moisEnJouissance: number;
  montant: number;
  statut: StatutLigne;
};

export type DemandeRevenus = {
  codeScpi: string;
  periodeDebut: string; // AAAA-MM
  periodeFin: string;
  montantParPart: number;
};

export type MessageDistribution = {
  idMessage: string;
  referencePaiement?: string;
  codeSCPI: string;
  periodeDebut: string;
  periodeFin: string;
  montantParPart: number;
  nombreParts: number;
  moisEnJouissance: number;
  montant: number;
  dateVersement: string;
};

export type RevenuEnvoye = {
  idMessage: string;
  referencePaiement: string;
  codeScpi: string;
  periodeDebut: string;
  periodeFin: string;
  montant: number;
  envoyeLe: string; // ISO 8601
};

export type DepotRevenus = {
  enregistrer(message: MessageDistribution): Promise<void>;
  // Périodes déjà versées aux placements de cette SCPI
  dejaVerses(
    codeScpi: string,
  ): Promise<{ referencePaiement: string; periodeDebut: string; periodeFin: string }[]>;
  dernier(): Promise<MessageDistribution | null>;
  // Les plus récents d'abord
  liste(): Promise<RevenuEnvoye[]>;
  vider(): Promise<number>;
};

const PERIODE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const MAX_MOIS = 12;
const MAX_PAR_PART = 1000;

// « 2026-10 » -> numéro de mois (année × 12 + mois - 1)
const numeroMois = (periode: string) => {
  const [a, m] = periode.split('-').map(Number);
  return a * 12 + m - 1;
};
const premierJour = (n: number) =>
  `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-01`;
const finDemembrement = (jouissance: string, annees: number) => {
  const [a, m, j] = jouissance.split('-');
  return `${Number(a) + annees}-${m}-${j}`;
};

// Calcul d'un placement pour la période (sans tenir compte des versements déjà faits)
export function calculer(p: Placement, demande: DemandeRevenus): LigneRevenus {
  const debut = numeroMois(demande.periodeDebut);
  const fin = numeroMois(demande.periodeFin);
  const moisPeriode = fin - debut + 1;
  if (p.type === 'NUE_PROPRIETE') {
    return { ...p, moisEnJouissance: 0, montant: 0, statut: 'nue_propriete' };
  }
  const limite =
    p.type === 'USUFRUIT' && p.dureeDemembrement
      ? finDemembrement(p.dateJouissance, p.dureeDemembrement)
      : null;
  let mois = 0;
  for (let n = debut; n <= fin; n++) {
    const jour = premierJour(n);
    if (jour >= p.dateJouissance && (limite === null || jour < limite)) mois++;
  }
  const montant =
    Math.round((p.nombreParts * demande.montantParPart * mois * 100) / moisPeriode) / 100;
  return {
    ...p,
    moisEnJouissance: mois,
    montant,
    statut: mois === 0 ? 'hors_jouissance' : 'a_verser',
  };
}

// « 2026-10 » -> « oct. 2026 » ; période d'un seul mois : un seul libellé
const MOIS = [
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
const libelleMois = (periode: string) => {
  const [a, m] = periode.split('-').map(Number);
  return `${MOIS[m - 1]} ${a}`;
};
export const libellePeriode = (debut: string, fin: string) =>
  debut === fin ? libelleMois(debut) : `${libelleMois(debut)} – ${libelleMois(fin)}`;

const JOUR_PARIS = new Intl.DateTimeFormat('fr-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function lireDemande(corps: Record<string, unknown>): DemandeRevenus {
  const { codeScpi, periodeDebut, periodeFin, montantParPart } = corps;
  if (typeof codeScpi !== 'string' || codeScpi.trim() === '') {
    throw new ErreurEnvoi(400, 'codeScpi attendu.');
  }
  if (typeof periodeDebut !== 'string' || !PERIODE.test(periodeDebut)) {
    throw new ErreurEnvoi(400, 'periodeDebut attendue au format AAAA-MM.');
  }
  if (typeof periodeFin !== 'string' || !PERIODE.test(periodeFin)) {
    throw new ErreurEnvoi(400, 'periodeFin attendue au format AAAA-MM.');
  }
  const mois = numeroMois(periodeFin) - numeroMois(periodeDebut) + 1;
  if (mois < 1 || mois > MAX_MOIS) {
    throw new ErreurEnvoi(400, `Période de 1 à ${MAX_MOIS} mois, fin au plus tôt au début.`);
  }
  if (
    typeof montantParPart !== 'number' ||
    !Number.isFinite(montantParPart) ||
    montantParPart <= 0 ||
    montantParPart > MAX_PAR_PART
  ) {
    throw new ErreurEnvoi(400, `montantParPart : nombre entre 0 et ${MAX_PAR_PART} €.`);
  }
  return { codeScpi: codeScpi.trim().toUpperCase(), periodeDebut, periodeFin, montantParPart };
}

export function creerVersementRevenus(
  publier: Publier | null,
  topics: { distribution: string; mouvement: string },
  depot: DepotRevenus,
  // Placements détenus chez la SCPI (toutes SCPI confondues)
  registre: () => Promise<Placement[]>,
  nouvelId: () => string = randomUUID,
  maintenant: () => Date = () => new Date(),
) {
  async function lignes(demande: DemandeRevenus): Promise<LigneRevenus[]> {
    const verses = await depot.dejaVerses(demande.codeScpi);
    return (await registre())
      .filter((p) => p.codeScpi === demande.codeScpi)
      .map((p) => {
        const ligne = calculer(p, demande);
        // Un mois n'est payé qu'une fois : période qui recoupe un versement déjà fait
        const recoupe = verses.some(
          (v) =>
            v.referencePaiement === p.referencePaiement &&
            v.periodeDebut <= demande.periodeFin &&
            v.periodeFin >= demande.periodeDebut,
        );
        return ligne.statut === 'a_verser' && recoupe
          ? { ...ligne, statut: 'deja_verse' as const }
          : ligne;
      });
  }

  const distribution = (
    l: LigneRevenus,
    d: DemandeRevenus,
    dateVersement: string,
  ): MessageDistribution => ({
    idMessage: nouvelId(),
    referencePaiement: l.referencePaiement,
    codeSCPI: d.codeScpi,
    periodeDebut: d.periodeDebut,
    periodeFin: d.periodeFin,
    montantParPart: d.montantParPart,
    nombreParts: l.nombreParts,
    moisEnJouissance: l.moisEnJouissance,
    montant: l.montant,
    dateVersement,
  });

  const credit = (m: MessageDistribution, l: LigneRevenus): MessageMouvement => ({
    idMessage: nouvelId(),
    sens: 'CREDIT',
    nature: 'REVENUS',
    statut: 'EFFECTUE',
    emetteur: l.nomScpi ?? `SCPI ${m.codeSCPI}`,
    montant: m.montant,
    date: m.dateVersement,
    libelle: `Revenus ${libellePeriode(m.periodeDebut, m.periodeFin)} — ${l.origine}`,
    motif: null,
  });

  return {
    async envoyer(corps: Record<string, unknown>) {
      const { variante } = corps;
      if (!VARIANTES_REVENUS.includes(variante as VarianteRevenus)) {
        throw new ErreurEnvoi(400, `variante attendue : ${VARIANTES_REVENUS.join(', ')}.`);
      }
      if (variante === 'doublon') {
        if (!publier) throw new ErreurEnvoi(503, KAFKA_DESACTIVE);
        const dernier = await depot.dernier();
        if (!dernier) {
          throw new ErreurEnvoi(409, 'Aucun revenu déjà versé : rien à renvoyer.');
        }
        await publier(topics.distribution, dernier.referencePaiement ?? '', dernier);
        return { lignes: [], envoyes: [dernier] };
      }

      const demande = lireDemande(corps);
      const calcul = await lignes(demande);
      if (variante === 'apercu') return { lignes: calcul, envoyes: [] };
      if (!publier) throw new ErreurEnvoi(503, KAFKA_DESACTIVE);
      const dateVersement =
        dateSaisie(corps.dateVersement, 'dateVersement') ?? JOUR_PARIS.format(maintenant());

      if (variante === 'invalide') {
        const [premiere] = calcul.filter((l) => l.statut === 'a_verser');
        if (!premiere) throw new ErreurEnvoi(409, 'Aucun placement à payer sur cette période.');
        const { referencePaiement: _ref, ...message } = distribution(
          premiere,
          demande,
          dateVersement,
        );
        await publier(topics.distribution, premiere.referencePaiement, message);
        return { lignes: calcul, envoyes: [message] };
      }

      const aVerser = calcul.filter((l) => l.statut === 'a_verser');
      if (aVerser.length === 0) {
        throw new ErreurEnvoi(409, 'Aucun placement à payer sur cette période.');
      }
      const envoyes: MessageDistribution[] = [];
      for (const ligne of aVerser) {
        const message = distribution(ligne, demande, dateVersement);
        // Enregistré (et la banque créditée) seulement une fois publié
        await publier(topics.distribution, ligne.referencePaiement, message);
        await publier(topics.mouvement, ligne.referencePaiement, credit(message, ligne));
        await depot.enregistrer(message);
        envoyes.push(message);
      }
      return {
        lignes: calcul.map((l) =>
          l.statut === 'a_verser' ? { ...l, statut: 'deja_verse' as const } : l,
        ),
        envoyes,
      };
    },
    // Pour l'écran : SCPI qui ont des placements (code, nom, dossiers ou versements),
    // triées par code, et revenus déjà versés
    async etat() {
      const parCode = new Map<string, { code: string; nom: string | null; placements: string[] }>();
      for (const p of await registre()) {
        const scpi = parCode.get(p.codeScpi) ?? { code: p.codeScpi, nom: null, placements: [] };
        scpi.nom ??= p.nomScpi;
        scpi.placements.push(p.origine);
        parCode.set(p.codeScpi, scpi);
      }
      const scpis = [...parCode.values()].sort((a, b) => a.code.localeCompare(b.code));
      return { scpis, envoyes: await depot.liste() };
    },
  };
}

export type VersementRevenus = ReturnType<typeof creerVersementRevenus>;
