import { randomUUID } from 'node:crypto';
import { ErreurEnvoi, FORMAT_DOSSIER, KAFKA_DESACTIVE, type Publier } from './accuses.js';

// Outil de test (EN-04 RG2, US-14) : la SCPI simulée envoie à SCPI Invest sa décision sur
// un dossier, sur scpi.souscription.decision.v1 (contrat C3 : idMessage, idDossier,
// decision ACCEPTEE | REFUSEE, iban, bic, codeMotif, libelleMotif). Variantes :
//   acceptee -> ACCEPTEE avec l'IBAN et le BIC de la SCPI (compte de démonstration)
//   refusee  -> REFUSEE, avec le libellé du motif saisi, ou sans motif si vide
//   doublon  -> renvoie à l'identique la dernière décision envoyée pour ce dossier
//   invalide -> sans decision (champ obligatoire absent)
// Le message ne contient aucune donnée de l'investisseur.
export const VARIANTES_DECISION = ['acceptee', 'refusee', 'doublon', 'invalide'] as const;
export type VarianteDecision = (typeof VARIANTES_DECISION)[number];

export type MessageDecision = {
  idMessage: string;
  idDossier: string;
  decision?: 'ACCEPTEE' | 'REFUSEE';
  iban?: string;
  bic?: string;
  codeMotif?: string;
  libelleMotif?: string;
};

// Compte de la SCPI simulée, où l'investisseur fait son virement (IBAN d'exemple, clé
// valide, aucun compte réel)
export const IBAN_DEMO = 'FR7630006000011234567890189';
export const BIC_DEMO = 'AGRIFRPPXXX';
// Code du motif saisi librement dans l'écran de test (C3 ne fixe pas la liste des codes)
export const CODE_MOTIF_DEMO = 'AUTRE';
const LONGUEUR_MAX_MOTIF = 200;

// Décision déjà envoyée, telle qu'affichée dans l'écran de test
export type DecisionEnvoyee = {
  idMessage: string;
  decision: 'ACCEPTEE' | 'REFUSEE';
  libelleMotif: string | null;
  envoyeeLe: string; // ISO 8601
};

// Décisions envoyées, gardées en base (src/db/depots.ts) : elles survivent à un
// redémarrage du simulateur (déploiement en dev)
export type DepotDecisions = {
  enregistrer(message: MessageDecision): Promise<void>;
  // Dernière décision envoyée pour ce dossier (variante doublon), ou null
  derniere(idDossier: string): Promise<MessageDecision | null>;
  // Décisions envoyées par dossier, de la plus récente à la plus ancienne
  parDossier(): Promise<Record<string, DecisionEnvoyee[]>>;
};

export function creerEnvoiDecisions(
  publier: Publier | null,
  topic: string,
  depot: DepotDecisions,
  nouvelId: () => string = randomUUID,
) {
  function nouvelleDecision(
    idDossier: string,
    variante: Exclude<VarianteDecision, 'doublon'>,
    libelleMotif: string,
  ): MessageDecision {
    const message: MessageDecision = { idMessage: nouvelId(), idDossier };
    if (variante === 'acceptee') {
      Object.assign(message, { decision: 'ACCEPTEE', iban: IBAN_DEMO, bic: BIC_DEMO });
    } else if (variante === 'refusee') {
      message.decision = 'REFUSEE';
      if (libelleMotif) Object.assign(message, { codeMotif: CODE_MOTIF_DEMO, libelleMotif });
    }
    return message;
  }

  return {
    async envoyer(
      idDossier: unknown,
      variante: unknown,
      libelleMotif: unknown = '',
    ): Promise<MessageDecision> {
      if (typeof idDossier !== 'string' || !FORMAT_DOSSIER.test(idDossier)) {
        throw new ErreurEnvoi(400, 'idDossier attendu au format BS-<année>-<numéro>.');
      }
      if (!VARIANTES_DECISION.includes(variante as VarianteDecision)) {
        throw new ErreurEnvoi(400, `variante attendue : ${VARIANTES_DECISION.join(', ')}.`);
      }
      const motif = typeof libelleMotif === 'string' ? libelleMotif.trim() : '';
      if (motif.length > LONGUEUR_MAX_MOTIF) {
        throw new ErreurEnvoi(400, `libelleMotif : ${LONGUEUR_MAX_MOTIF} caractères au plus.`);
      }
      if (!publier) throw new ErreurEnvoi(503, KAFKA_DESACTIVE);

      let message: MessageDecision;
      if (variante === 'doublon') {
        const derniere = await depot.derniere(idDossier);
        if (!derniere) {
          throw new ErreurEnvoi(
            409,
            'Aucune décision déjà envoyée pour ce dossier : rien à renvoyer.',
          );
        }
        message = derniere;
      } else {
        message = nouvelleDecision(
          idDossier,
          variante as Exclude<VarianteDecision, 'doublon'>,
          motif,
        );
      }
      // Enregistrée seulement une fois publiée : une décision non envoyée n'apparaît pas
      await publier(topic, idDossier, message);
      if (variante === 'acceptee' || variante === 'refusee') await depot.enregistrer(message);
      return message;
    },
    historique: () => depot.parDossier(),
  };
}

export type EnvoiDecisions = ReturnType<typeof creerEnvoiDecisions>;
