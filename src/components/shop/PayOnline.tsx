'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ONLINE_PAY_ALTERNATIVE,
  ONLINE_PAY_CHECKING,
  ONLINE_PAY_CHECKING_HINT,
  ONLINE_PAY_NOT_CONFIRMED,
  ONLINE_PAY_REDIRECTING,
  ONLINE_PAY_TITLE,
  onlinePayButton,
  onlinePayIntro,
  onlinePayReceived,
} from '@/content/paiement-en-ligne';
import { getJson, postJson } from '@/lib/api-client';
import type { OnlinePaymentState } from '@/lib/shop/online-payment';
import { useReportReceived } from './PaymentReceivedProvider';

const POLL_EVERY_MS = 5_000;
const POLL_MAX_TRIES = 24; // 2 minutes

interface Started {
  checkoutUrl: string;
}

/**
 * Bouton « Payer en ligne » de la confirmation de commande. Le navigateur n'envoie que la référence : le montant est recalculé par le serveur.
 * Au retour du prestataire (`returnedFromPayment`), la page n'affiche JAMAIS « payé » sur la seule redirection : elle interroge le serveur
 * toutes les 5 s (2 minutes au plus) et n'annonce le paiement qu'une fois vérifié et enregistré.
 */
export function PayOnline({ reference, returnedFromPayment = false }: { reference: string; returnedFromPayment?: boolean }) {
  const [state, setState] = useState<OnlinePaymentState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const mounted = useRef(true);
  const reportReceived = useReportReceived();
  const url = `/api/v1/orders/${encodeURIComponent(reference)}/pay`;

  const load = useCallback(async () => {
    const result = await getJson<OnlinePaymentState>(url, { timeoutMs: 10_000 });
    if (mounted.current && result.ok) setState(result.data);
  }, [url]);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  // Le reçu se met à jour dès qu'un paiement VÉRIFIÉ est enregistré (jamais sur la seule redirection).
  const receivedAmount = state?.received?.amount ?? null;
  useEffect(() => {
    reportReceived(receivedAmount);
  }, [receivedAmount, reportReceived]);

  const waiting = returnedFromPayment && state !== null && state.received === null && tries < POLL_MAX_TRIES;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      setTries((count) => count + 1);
      void load();
    }, POLL_EVERY_MS);
    return () => clearTimeout(timer);
  }, [waiting, tries, load]);

  async function pay() {
    setBusy(true);
    setError(null);
    const result = await postJson<Started>(url, undefined, { timeoutMs: 20_000 });
    if (!result.ok) {
      setBusy(false);
      setError(result.error.message);
      return;
    }
    window.location.assign(result.data.checkoutUrl); // on reste « occupé » : la page quitte le site
  }

  if (state === null || (!state.enabled && state.received === null)) return null;
  const showChecking = returnedFromPayment && state.received === null;
  if (state.offer === null && state.received === null && !showChecking) return null;

  return (
    <section aria-labelledby="pay-online-title" className={state.received ? 'pay-online is-done' : 'pay-online'}>
      <h2 id="pay-online-title">{ONLINE_PAY_TITLE}</h2>

      {state.received ? (
        <p role="status" className="pay-online-received">
          {onlinePayReceived(state.received.amount)}
        </p>
      ) : null}

      {showChecking ? (
        <div role="status" aria-live="polite">
          <p>{waiting ? ONLINE_PAY_CHECKING : ONLINE_PAY_NOT_CONFIRMED}</p>
          {waiting ? <p className="help-text">{ONLINE_PAY_CHECKING_HINT}</p> : null}
        </div>
      ) : null}

      {state.offer ? (
        <>
          <p>{onlinePayIntro(state.offer.kind, state.offer.amount)}</p>
          <button type="button" className="btn btn-block" onClick={() => void pay()} disabled={busy}>
            {busy ? ONLINE_PAY_REDIRECTING : onlinePayButton(state.offer.amount)}
          </button>
          {error ? (
            <p role="alert" className="field-error">
              {error}
            </p>
          ) : null}
          <p className="help-text">{ONLINE_PAY_ALTERNATIVE}</p>
        </>
      ) : null}
    </section>
  );
}
