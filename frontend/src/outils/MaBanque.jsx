// Écran de test « Ma banque » (dev et poste uniquement, US-15) : la banque simulée de
// l'investisseur (backend banque-investisseur). L'investisseur y fait le virement demandé
// à l'acceptation de son dossier, en recopiant l'IBAN, le BIC, le montant et la référence
// affichés dans le suivi de sa demande. La banque ne contrôle que la forme (IBAN valide,
// montant, libellé) ; c'est la SCPI qui rapproche le virement de son dossier (écran
// « Boîte de la SCPI », liste des virements reçus).
// US-18 : panneau « Prélèvements et revenus reçus » : les mouvements que la SCPI publie sur
// le compte (prélèvements de versement programmé au débit, effectués ou rejetés avec leur
// motif ; revenus versés au crédit). Un prélèvement rejeté est affiché barré : il n'a rien
// prélevé.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { EnTete, LienInterne } from '../MiseEnPage.jsx';
import { useOnglet } from './onglet.js';
import { date, euros } from './boiteScpi.js';
import { CHEMIN_BOITE_SCPI, outilsDeTestVisibles } from './environnement.js';
import {
  emettreVirement,
  estRejete,
  jourCivil,
  lireMouvements,
  lireVirements,
  montantSigne,
} from './maBanque.js';
import './boite-scpi.css';
import './ma-banque.css';
import './outils.css';

const VIDE = {
  ibanBeneficiaire: '',
  bicBeneficiaire: '',
  montant: '',
  libelle: '',
  // US-18, outil de test : date du virement, passée ou future (vide : aujourd'hui)
  dateExecution: '',
};
const CLE = ['outils', 'ma-banque'];
const CLE_MOUVEMENTS = ['outils', 'ma-banque', 'mouvements'];

export default function MaBanque({
  lire = lireVirements,
  emettre = emettreVirement,
  lireRecus = lireMouvements,
  visible = outilsDeTestVisibles(),
}) {
  useOnglet('SCPI+ · Ma banque', '/favicon-banque.svg');

  return (
    <div className="cadre outils boite-scpi">
      <EnTete actions={false} />
      {visible ? (
        <Banque lire={lire} emettre={emettre} lireRecus={lireRecus} />
      ) : (
        <section className="outils__ferme">
          <h1 className="titre-section">Outil indisponible dans cet environnement</h1>
          <p>La banque simulée de l’investisseur n’est ouverte qu’en dev et sur le poste.</p>
          <LienInterne to="/" className="btn btn--sombre">
            Retour à l’accueil
          </LienInterne>
        </section>
      )}
    </div>
  );
}

function Banque({ lire, emettre, lireRecus }) {
  const requete = useQuery({ queryKey: CLE, queryFn: () => lire() });
  const client = useQueryClient();
  const [saisie, setSaisie] = useState(VIDE);
  const envoi = useMutation({
    // Seulement la saisie : React Query passe aussi un contexte, qui remplacerait
    // l'adresse de la banque (2e paramètre d'emettreVirement)
    mutationFn: (s) => emettre(s),
    onSuccess: () => {
      setSaisie(VIDE);
      void client.invalidateQueries({ queryKey: CLE });
    },
  });
  const champ = (nom) => ({
    name: nom,
    value: saisie[nom],
    onChange: (e) => setSaisie({ ...saisie, [nom]: e.target.value }),
  });
  const envoyer = (e) => {
    e.preventDefault();
    envoi.mutate(saisie);
  };

  return (
    <section className="boite-scpi__corps">
      <div className="boite-scpi__entete">
        <div>
          <span className="pastille-dev">Outil de test — dev</span>
          <h1>Ma banque</h1>
          <p className="boite-scpi__aide">
            La banque de l’investisseur : faites ici le virement demandé par la SCPI, avec l’IBAN,
            le BIC, le montant et la référence indiqués dans le suivi de votre demande. La SCPI le
            reçoit dans sa{' '}
            <a href={CHEMIN_BOITE_SCPI} className="lien">
              boîte de réception
            </a>
            .
          </p>
        </div>
      </div>

      <form className="ma-banque__formulaire" onSubmit={envoyer} aria-label="Nouveau virement">
        <h2>Nouveau virement</h2>
        <label>
          IBAN du bénéficiaire
          <input {...champ('ibanBeneficiaire')} placeholder="FR76 3000 6000 0112 …" required />
        </label>
        <label>
          BIC du bénéficiaire
          <input {...champ('bicBeneficiaire')} placeholder="AGRIFRPPXXX" required />
        </label>
        <label>
          Montant (€)
          <input {...champ('montant')} inputMode="decimal" placeholder="3000,00" required />
        </label>
        <label>
          Libellé du virement (référence)
          <input
            {...champ('libelle')}
            maxLength={140}
            placeholder="SIP-COME-20261113-4HX8QA"
            required
          />
        </label>
        <label>
          Date du virement (vide : aujourd’hui)
          <input {...champ('dateExecution')} type="date" />
        </label>
        <button type="submit" className="btn btn--sombre" disabled={envoi.isPending}>
          {envoi.isPending ? 'Envoi…' : 'Envoyer le virement'}
        </button>
      </form>
      {envoi.isSuccess && (
        <p className="boite-scpi__succes" role="status">
          Virement de {euros(envoi.data.montant)} envoyé à la SCPI.
        </p>
      )}
      {envoi.isError && (
        <p className="boite-scpi__erreur" role="alert">
          {envoi.error.message}
        </p>
      )}

      <section className="boite-scpi__virements" aria-label="Virements émis">
        <h2>Virements émis</h2>
        {requete.isPending && <p className="boite-scpi__info">Chargement des virements…</p>}
        {requete.isError && (
          <p className="boite-scpi__erreur" role="alert">
            {requete.error.message} Vérifiez que le backend banque-investisseur est lancé.
          </p>
        )}
        {requete.data?.length === 0 && (
          <p className="boite-scpi__info">Aucun virement émis pour l’instant.</p>
        )}
        {requete.data?.length > 0 && (
          <table className="boite-scpi__table">
            <thead>
              <tr>
                <th scope="col">Émis le</th>
                <th scope="col">Date du virement</th>
                <th scope="col">Bénéficiaire</th>
                <th scope="col">Montant</th>
                <th scope="col">Libellé</th>
              </tr>
            </thead>
            <tbody>
              {requete.data.map((v) => (
                <tr key={v.idMessage}>
                  <td>{date(v.emisLe)}</td>
                  <td>{v.dateExecution?.split('-').reverse().join('/')}</td>
                  <td className="boite-scpi__mono">
                    {v.ibanBeneficiaire} · {v.bicBeneficiaire}
                  </td>
                  <td>{euros(v.montant)}</td>
                  <td className="boite-scpi__mono">{v.libelle}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Mouvements lire={lireRecus} />
    </section>
  );
}

// US-18 : prélèvements et revenus publiés par la SCPI sur le compte de l'investisseur
function Mouvements({ lire }) {
  const requete = useQuery({ queryKey: CLE_MOUVEMENTS, queryFn: () => lire() });
  return (
    <section
      className="boite-scpi__virements ma-banque__mouvements"
      aria-label="Prélèvements et revenus reçus"
    >
      <h2>Prélèvements et revenus reçus</h2>
      {requete.isPending && <p className="boite-scpi__info">Chargement des mouvements…</p>}
      {requete.isError && (
        <p className="boite-scpi__erreur" role="alert">
          {requete.error.message} Vérifiez que le backend banque-investisseur est lancé.
        </p>
      )}
      {requete.data?.length === 0 && (
        <p className="boite-scpi__info">
          Aucun prélèvement ni revenu reçu pour l’instant : ils apparaissent ici quand la SCPI
          prélève un versement programmé ou verse des revenus.
        </p>
      )}
      {requete.data?.length > 0 && (
        <table className="boite-scpi__table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Émetteur</th>
              <th scope="col">Libellé</th>
              <th scope="col">Montant</th>
              <th scope="col">Statut</th>
            </tr>
          </thead>
          <tbody>
            {requete.data.map((m) => (
              <LigneMouvement key={m.idMessage} mouvement={m} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function LigneMouvement({ mouvement: m }) {
  const rejete = estRejete(m);
  const sens = m.sens === 'DEBIT' ? 'debit' : 'credit';
  return (
    <tr>
      <td>{jourCivil(m.date)}</td>
      <td>{m.emetteur}</td>
      <td className="boite-scpi__mono">{m.libelle}</td>
      <td
        className={`ma-banque__montant ma-banque__montant--${rejete ? 'rejete' : sens}`}
        aria-label={rejete ? `${montantSigne(m)}, non prélevé` : undefined}
      >
        {montantSigne(m)}
      </td>
      <td>
        {rejete ? (
          <>
            <span className="badge badge--refusee">Rejeté</span>
            <span className="ma-banque__motif">{m.motif ?? 'Motif non communiqué'}</span>
          </>
        ) : (
          <span className="badge badge--acceptee">
            {m.nature === 'REVENUS' ? 'Reçu' : 'Prélevé'}
          </span>
        )}
      </td>
    </tr>
  );
}
