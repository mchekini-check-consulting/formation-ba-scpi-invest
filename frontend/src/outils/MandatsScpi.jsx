// US-18 (SCPI-266), écran « Boîte de réception de la SCPI » : les mandats de versement
// programmé que SCPI Invest a transmis à la SCPI (US-17). La SCPI prélève l'investisseur à
// chaque échéance : « Prélever » (prélèvement effectué : nouvelles parts) ou « Rejeter »
// (motif facultatif) envoient le résultat de l'échéance suivante à SCPI Invest, et le débit
// à la banque de l'investisseur (« Ma banque »). Deux variantes pour tester les règles C3 :
// doublon (dernier résultat renvoyé à l'identique), message invalide (sans resultat).
// US-18, outil de test (option 1 du BA) : date du prélèvement et jouissance imposables
// (vides : l'échéance et la jouissance calculées).
// Le mandat contient l'IBAN de l'investisseur : il n'est pas affiché ici.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { date, euros } from './boiteScpi.js';

// Date AAAA-MM-JJ -> JJ/MM/AAAA
const jour = (aaaammjj) => (aaaammjj ? aaaammjj.split('-').reverse().join('/') : '—');

const intervalle = (mois) => (mois === 1 ? 'tous les mois' : `tous les ${mois} mois`);

const RESULTATS = {
  effectue: 'Prélèvement effectué envoyé : SCPI Invest crée le dossier des nouvelles parts',
  rejete: 'Rejet du prélèvement envoyé : aucune part achetée',
  doublon: 'Doublon du dernier prélèvement envoyé (même idMessage) : SCPI Invest doit l’ignorer',
  invalide: 'Prélèvement invalide envoyé (sans resultat) : SCPI Invest doit le rejeter',
};

export default function MandatsScpi({ mandats, prelevements, prelever }) {
  return (
    <section className="boite-scpi__virements" aria-label="Mandats de versement programmé">
      <h2>Mandats de versement programmé</h2>
      <p className="boite-scpi__aide">
        À chaque échéance, la SCPI prélève l’investisseur, puis informe SCPI Invest du résultat et
        la banque de l’investisseur du débit. Le prélèvement porte toujours sur la prochaine
        échéance du mandat.
      </p>
      {mandats.length === 0 ? (
        <p className="boite-scpi__info">Aucun mandat reçu pour l’instant.</p>
      ) : (
        <ul className="boite-scpi__mandats">
          {mandats.map((mandat) => (
            <Mandat
              key={mandat.idVersement}
              mandat={mandat}
              etat={prelevements[mandat.idVersement]}
              prelever={prelever}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function Mandat({ mandat, etat, prelever }) {
  const [rejet, setRejet] = useState(null);
  const [dates, setDates] = useState({ datePrelevement: '', dateJouissance: '' });
  const client = useQueryClient();
  const envoi = useMutation({
    mutationFn: ({ variante, motif }) =>
      prelever(mandat.idVersement, variante, motif, variante === 'doublon' ? {} : dates),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['outils', 'boite-scpi'] }),
  });
  const envoyes = etat?.envoyes ?? [];
  const bouton = (variante, libelle, classe) => (
    <button
      type="button"
      className={`btn ${classe}`}
      disabled={envoi.isPending}
      onClick={() => envoi.mutate({ variante })}
    >
      {libelle}
    </button>
  );
  const envoyerRejet = (e) => {
    e.preventDefault();
    envoi.mutate({ variante: 'rejete', motif: rejet });
    setRejet(null);
  };

  return (
    <li className="boite-scpi__mandat">
      <div className="boite-scpi__titre">
        <div>
          <h3>
            Versement {mandat.idVersement} —{' '}
            {mandat.nomScpi ? `${mandat.nomScpi} (${mandat.codeScpi})` : `SCPI ${mandat.codeScpi}`}
          </h3>
          <p className="boite-scpi__meta">
            <span>
              {mandat.nombreParts} part{mandat.nombreParts > 1 ? 's' : ''} ×{' '}
              {euros(mandat.prixPart)} = <b>{euros(mandat.montant)}</b>{' '}
              {intervalle(mandat.intervalleMois)}
            </span>
            <span>premier prélèvement le {jour(mandat.datePremierPrelevement)}</span>
            <span>
              délai de jouissance :{' '}
              {mandat.delaiJouissance === null
                ? 'non communiqué'
                : `${mandat.delaiJouissance} mois`}
            </span>
          </p>
        </div>
        <div className="boite-scpi__actions">
          <span className="boite-scpi__echeance">
            Prochaine échéance : <b>{jour(etat?.prochaineEcheance)}</b>
          </span>
          {bouton('effectue', 'Prélever', 'btn--vert')}
          <button
            type="button"
            className="btn btn--rouge"
            disabled={envoi.isPending}
            aria-expanded={rejet !== null}
            onClick={() => setRejet((r) => (r === null ? '' : null))}
          >
            Rejeter
          </button>
        </div>
      </div>
      {rejet !== null && (
        <form className="boite-scpi__refus" onSubmit={envoyerRejet}>
          <label>
            <span>Motif du rejet (facultatif)</span>
            <input
              value={rejet}
              maxLength={200}
              placeholder="Ex. : Provision insuffisante — vide : rejet sans motif"
              onChange={(e) => setRejet(e.target.value)}
            />
          </label>
          <button type="submit" className="btn btn--rouge" disabled={envoi.isPending}>
            Envoyer le rejet
          </button>
          <button type="button" className="btn btn--lien" onClick={() => setRejet(null)}>
            Annuler
          </button>
        </form>
      )}
      <fieldset className="boite-scpi__dates-test">
        <legend>Dates de test (facultatives)</legend>
        <label>
          <span>Date du prélèvement</span>
          <input
            type="date"
            value={dates.datePrelevement}
            onChange={(e) => setDates((d) => ({ ...d, datePrelevement: e.target.value }))}
          />
        </label>
        <label>
          <span>Date de jouissance</span>
          <input
            type="date"
            value={dates.dateJouissance}
            onChange={(e) => setDates((d) => ({ ...d, dateJouissance: e.target.value }))}
          />
        </label>
      </fieldset>
      <div className="boite-scpi__tests-c3">
        <span>Tester les règles C3 :</span>
        {bouton('doublon', 'Renvoyer le dernier prélèvement (doublon)', 'btn--lien')}
        {bouton('invalide', 'Prélèvement invalide', 'btn--lien')}
      </div>
      {envoi.isSuccess && (
        <p className="boite-scpi__succes" role="status">
          {RESULTATS[envoi.variables.variante]} — idMessage{' '}
          <span className="boite-scpi__mono">{envoi.data.idMessage}</span>
        </p>
      )}
      {envoi.isError && (
        <p className="boite-scpi__erreur" role="alert">
          {envoi.error.message}
        </p>
      )}
      {envoyes.length > 0 && (
        <table
          className="boite-scpi__table"
          aria-label={`Prélèvements du versement ${mandat.idVersement}`}
        >
          <thead>
            <tr>
              <th scope="col">Échéance</th>
              <th scope="col">Montant</th>
              <th scope="col">Résultat</th>
              <th scope="col">Envoyé le</th>
            </tr>
          </thead>
          <tbody>
            {envoyes.map((p) => (
              <tr key={p.idMessage}>
                <td>{jour(p.datePrelevement)}</td>
                <td>{euros(p.montant)}</td>
                <td>
                  {p.resultat === 'EFFECTUE' ? (
                    <>
                      <span className="badge badge--acceptee">effectué</span> {p.nombreParts} part
                      {p.nombreParts > 1 ? 's' : ''}, jouissance au {jour(p.dateJouissance)} —{' '}
                      <span className="boite-scpi__mono">{p.referencePrelevement}</span>
                    </>
                  ) : (
                    <>
                      <span className="badge badge--refusee">rejeté</span>{' '}
                      {p.libelleMotif ? `« ${p.libelleMotif} »` : 'sans motif (non communiqué)'}
                    </>
                  )}
                </td>
                <td>{date(p.envoyeLe)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </li>
  );
}
