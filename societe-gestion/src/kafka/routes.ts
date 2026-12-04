import { Router, type RequestHandler } from 'express';
import { seulementEnDev } from '../environnement.js';
import { ErreurEnvoi, type EnvoiAccuses } from './accuses.js';
import type { Boite } from './boite.js';
import type { EnvoiDecisions } from './decisions.js';
import type { Ecoute } from './ecoute.js';
import type { EnvoiPrelevements } from './prelevements.js';
import type { VersementRevenus } from './revenus.js';
import type { ReceptionVirements } from './virements.js';
import type { ServiceRemiseAZero } from '../remise-a-zero.js';

// Écran « Boîte de réception de la SCPI » (frontend, outils de test), dev et poste seulement :
//   GET  /messages -> { kafka: état de la lecture, compteurs, messages (plus récent d'abord),
//                  accuses: { <idDossier>: dernier accusé envoyé } (AN-46),
//                  decisions: { <idDossier>: décisions envoyées, plus récente d'abord },
//                  virements: virements reçus et leur rapprochement (US-15), plus récent
//                  d'abord }
//   POST /accuses  { idDossier, variante: normal | doublon | invalide } -> 201 { message }
//                  (US-13) ; 400 demande invalide, 409 doublon sans accusé, 503 sans Kafka
//   POST /decisions { idDossier, variante: acceptee | refusee | doublon | invalide,
//                  libelleMotif } -> 201 { message } (US-14) ; mêmes erreurs ; AN-46 : 409
//                  sans accusé de réception envoyé (acceptee, refusee), 400 refus sans motif
//   POST /prelevements { idVersement, variante: effectue | rejete | doublon | invalide,
//                  libelleMotif? } -> 201 { message } (US-18) ; mêmes erreurs ; GET /messages
//                  renvoie aussi mandats (mandats reçus, US-17) et prelevements
//                  ({ <idVersement>: { prochaineEcheance, envoyes } }) et revenus
//                  ({ scpis, envoyes })
//   POST /revenus  { codeScpi, periodeDebut, periodeFin, montantParPart, variante: apercu |
//                  verser | doublon | invalide } -> 201 { message: { lignes, envoyes } }
//                  (US-18) ; mêmes erreurs
//   POST /remise-a-zero -> 200 { accuses, decisions, virements, prelevements, revenus, messagesBoite,
//                  mandats, kafka } : données de test de la SCPI effacées, base, mémoire et messages
//                  Kafka (remise-a-zero.ts)
// Ouvert sans connexion, comme l'outil d'import ; fermé (404) ailleurs qu'en dev.
export function routesBoite(
  boite: Boite,
  ecoute: Pick<Ecoute, 'etat'>,
  accuses: EnvoiAccuses,
  decisions: EnvoiDecisions,
  virements: Pick<ReceptionVirements, 'liste'>,
  remise: ServiceRemiseAZero,
  // US-18 : mandats de versement programmé reçus et prélèvements de la SCPI
  programme: {
    mandats: Pick<Boite, 'mandats'>;
    prelevements: EnvoiPrelevements;
    revenus: VersementRevenus;
  },
): Router {
  const routeur = Router();
  const lireMessages: RequestHandler = async (_req, res) => {
    res.json({
      kafka: ecoute.etat(),
      compteurs: boite.compteurs(),
      messages: boite.liste(),
      accuses: await accuses.historique(),
      decisions: await decisions.historique(),
      virements: await virements.liste(),
      mandats: programme.mandats.mandats(),
      prelevements: await programme.prelevements.etat(programme.mandats.mandats()),
      revenus: await programme.revenus.etat(),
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
    envoi(({ idDossier, variante, dateReception }) =>
      accuses.envoyer(idDossier, variante, dateReception),
    ),
  );
  routeur.post(
    '/decisions',
    seulementEnDev,
    envoi(({ idDossier, variante, libelleMotif, dateJouissance }) =>
      decisions.envoyer(idDossier, variante, libelleMotif, dateJouissance),
    ),
  );
  routeur.post(
    '/prelevements',
    seulementEnDev,
    envoi(({ idVersement, variante, libelleMotif, datePrelevement, dateJouissance }) =>
      programme.prelevements.envoyer(idVersement, variante, libelleMotif, {
        datePrelevement,
        dateJouissance,
      }),
    ),
  );
  routeur.post(
    '/revenus',
    seulementEnDev,
    envoi((corps) => programme.revenus.envoyer(corps)),
  );
  return routeur;
}
