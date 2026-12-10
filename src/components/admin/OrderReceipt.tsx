'use client';

import { useState } from 'react';
import { RECEIPT_TEXT } from '@/content/receipt';
import type { OrderRecap } from '@/lib/shop/order-types';
import { downloadAdminReceipt, hasReceipt, isConfirmedStatus } from '@/lib/shop/receipt-download';

export interface OrderReceiptProps {
  recap: OrderRecap;
  status: string;
  shopName?: string | undefined;
  /** Date imprimée sur le reçu (ISO) : celle de la confirmation, sinon celle de la commande. */
  issuedAt: string;
  /** Montant encaissé (registre des paiements) : repris sur le ticket d'une vente remise en main propre. */
  paidAmount?: number | undefined;
}

/**
 * Le reçu de la commande, le même que celui de la cliente, à remettre à son client : en attente tant que la commande n'est pas confirmée,
 * puis avec le tampon « COMMANDE CONFIRMÉE ». Il reprend les frais et le total à jour. Aucun paiement n'y est présenté comme reçu.
 */
export function OrderReceipt({ recap, status, shopName, issuedAt, paidAmount }: OrderReceiptProps) {
  const [state, setState] = useState<{ kind: 'idle' | 'busy' } | { kind: 'ok' | 'error'; text: string }>({ kind: 'idle' });
  if (!hasReceipt(status)) return null;
  const confirmed = isConfirmedStatus(status);

  async function download() {
    setState({ kind: 'busy' });
    try {
      const filename = await downloadAdminReceipt(recap, { shopName, issuedAt: new Date(issuedAt), confirmed, paidAmount });
      setState({ kind: 'ok', text: `Reçu téléchargé : ${filename}.` });
    } catch {
      setState({ kind: 'error', text: 'Le reçu n’a pas pu être généré. Réessaie ; si cela continue, recharge la page.' });
    }
  }

  return (
    <div className="order-receipt">
      <button type="button" className="btn btn-quiet" disabled={state.kind === 'busy'} onClick={() => void download()}>
        {state.kind === 'busy' ? 'Préparation du reçu…' : confirmed ? RECEIPT_TEXT.adminDownloadConfirmedCta : RECEIPT_TEXT.adminDownloadCta}
      </button>
      <p className="help-text" style={{ margin: '0.4rem 0 0' }}>
        {confirmed ? 'Reçu « commande confirmée » : le même que celui de la cliente, avec la confirmation.' : 'Reçu « en attente de confirmation » : il passera en « confirmé » dès que tu auras confirmé la commande.'}
      </p>
      <div aria-live="polite">
        {state.kind === 'ok' && (
          <p className="help-text" role="status">
            {state.text}
          </p>
        )}
        {state.kind === 'error' && (
          <p className="field-error" role="alert">
            {state.text}
          </p>
        )}
      </div>
    </div>
  );
}
