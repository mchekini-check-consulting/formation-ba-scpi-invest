import { Router, type RequestHandler } from 'express';
import { seulementEnDev } from '../environnement.js';
import { ErreurEnvoi, type EnvoiAccuses } from './accuses.js';
import type { Boite } from './boite.js';
import type { EnvoiDecisions } from './decisions.js';
import type { Ecoute } from './ecoute.js';
import type { ReceptionVirements } from './virements.js';
import type { ServiceRemiseAZero } from '../remise-a-zero.js';

// Écran « Boîte de réception de la SCPI » (frontend, outils de test), dev et poste seulement :
//   GET  /messages -> { kafka: état de la lecture, compteurs, messages (plus récent d'abord),
//                  decisions: { <idDossier>: décisions envoyées, plus récente d'abord },
//                  virements: virements reçus et leur rapprochement (US-15), plus récent
//                  d'abord }
//   POST /accuses  { idDossier, variante: normal | doublon | invalide } -> 201 { message }
//                  (US-13) ; 400 demande invalide, 409 doublon sans accusé, 503 sans Kafka
//   POST /decisions { idDossier, variante: acceptee | refusee | doublon | invalide,
//                  libelleMotif? } -> 201 { message } (US-14) ; mêmes erreurs
//   POST /remise-a-zero -> 200 { decisions, virements, messagesBoite, kafka } : données de
//                  test de la SCPI effacées, base, mémoire et messages Kafka (remise-a-zero.ts)
// Ouvert sans connexion, comme l'outil d'import ; fermé (404) ailleurs qu'en dev.
export function routesBoite(
  boite: Boite,
  ecoute: Pick<Ecoute, 'etat'>,
  accuses: EnvoiAccuses,
  decisions: EnvoiDecisions,
  virements: Pick<ReceptionVirements, 'liste'>,
  remise: ServiceRemiseAZero,
): Router {
  const routeur = Router();
  const lireMessages: RequestHandler = async (_req, res) => {
    res.json({
      kafka: ecoute.etat(),
      compteurs: boite.compteurs(),
      messages: boite.liste(),
      decisions: await decisions.historique(),
      virements: await virements.liste(),
    });
  };
  // Envoi d'un message de la SCPI : 201 avec le message publié, ou l'erreur prévue
  const envoi =
    (envoyer: (corps: Record<string, unknown>) => Promise<object>): RequestHandler =>
    async (req, res) => {
      try {
        res
          .status(201)
          .json({ message: await envoyer((req.body ?? {}) as Record<string, unknown>) });
      } catch (err) {
        if (!(err instanceof ErreurEnvoi)) throw err;
        res.status(err.status).json({ message: err.message });
      }
    };
  routeur.get('/messages', seulementEnDev, lireMessages);
  routeur.post('/remise-a-zero', seulementEnDev, async (_req, res) => {
    res.json(await remise.remettreAZero());
  });
  routeur.post(
    '/accuses',
    seulementEnDev,
    envoi(({ idDossier, variante }) => accuses.envoyer(idDossier, variante)),
  );
  routeur.post(
    '/decisions',
    seulementEnDev,
    envoi(({ idDossier, variante, libelleMotif }) =>
      decisions.envoyer(idDossier, variante, libelleMotif),
    ),
  );
  return routeur;
}
