import type { Logger } from 'pino';
import type { CanalKafka } from '../kafka/producteur.js';
import { decrireErreur } from '../logging/erreur.js';
import { businessLog, logger } from '../logging/logger.js';
import { loggable } from '../logging/service.js';
import { construireMessageMandat, type VersementATransmettre } from './message.js';
import { numeroVersement } from './service.js';

// US-17 (SCPI-265), règle 13 : mandats des versements programmés transmis à la SCPI
// partenaire une seule fois, avec les règles de reprise de US-12, lancé toutes les 15 secondes
// avec la transmission des dossiers (transmission/planification.ts) :
//   - transmis_le écrit dans la même transaction que la publication ;
//   - Kafka indisponible : rien n'est écrit, reprise au passage suivant, même idMessage ;
//   - SCPI sans code : le versement attend ;
//   - logs : compteurs seulement (jamais d'IBAN ni de donnée de l'investisseur).
export type DepotTransmissionVersements = {
  transmettreProchain(
    publier: (versement: VersementATransmettre) => Promise<void>,
  ): Promise<boolean>;
  enAttenteSansCode(): Promise<number>;
};

export type BilanTransmissionVersements = {
  transmis: number;
  enAttenteSansCode: number;
  erreur: string | null;
};

export const MAX_PAR_PASSAGE = 200;

export function creerTransmissionVersementsService(
  depot: DepotTransmissionVersements,
  canal: CanalKafka,
  topic: string,
  log: Logger = logger,
) {
  const tracer = (level: 'info' | 'warn', msg: string, champs: Record<string, unknown>) =>
    businessLog(log, level, 'service', 'TransmissionVersementsService', 'transmettre', msg, champs);

  const publier = async (versement: VersementATransmettre) => {
    await canal.publier(topic, numeroVersement(versement.id), construireMessageMandat(versement));
  };

  async function transmettre(): Promise<BilanTransmissionVersements> {
    let transmis = 0;
    let echec: ReturnType<typeof decrireErreur> | null = null;
    try {
      while (transmis < MAX_PAR_PASSAGE && (await depot.transmettreProchain(publier))) {
        transmis++;
      }
    } catch (err) {
      echec = decrireErreur(err);
    }
    const enAttenteSansCode = await depot.enAttenteSansCode();
    const bilan = { transmis, enAttenteSansCode, erreur: echec?.error ?? null };

    if (echec) {
      tracer('warn', 'Transmission des mandats interrompue, reprise au passage suivant', {
        ...bilan,
        ...echec,
      });
    } else if (transmis > 0) {
      tracer('info', `${transmis} mandat(s) de versement programmé transmis à la SCPI`, bilan);
    }
    if (enAttenteSansCode > 0) {
      tracer('warn', `${enAttenteSansCode} mandat(s) en attente d'un code SCPI`, bilan);
    }
    return bilan;
  }

  return loggable('TransmissionVersementsService', { transmettre }, log);
}

export type TransmissionVersementsService = ReturnType<typeof creerTransmissionVersementsService>;
