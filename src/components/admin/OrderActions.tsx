'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminApi } from '@/lib/admin-api';
import { ADMIN_NOTE_MAX } from '@/lib/constants/admin-orders';
import { DELIVERY_STATUS_LABELS, type DeliveryStatusValue } from '@/lib/constants/order-status';
import { formatFcfa } from '@/lib/money';
import type { OrderRecap } from '@/lib/shop/order-types';
import { DELIVERY_ADVANCE_LABELS, deliveryActions } from '@/lib/shop/order-admin';
import { downloadAdminReceipt } from '@/lib/shop/receipt-download';
import { whatsappLink } from '@/lib/shop/whatsapp';

interface OrderActionsProps {
  orderId: string;
  status: DeliveryStatusValue;
  /** Encaissé net : sert à prévenir qu'une annulation laisse de l'argent à rendre. */
  paid: number;
  /** Reste à payer (null : total à confirmer). */
  remaining: number | null;
  /** Pour télécharger tout de suite le reçu « confirmé » quand la vendeuse confirme la commande. */
  receipt?: { recap: OrderRecap; shopName?: string | undefined } | undefined;
  /** Pour demander au client, une fois la commande partie, s'il l'a bien reçue (WhatsApp ou e-mail). Absent : client anonymisé. */
  contact?: { reference: string; name: string; phone: string; email: string | null; shopName?: string | undefined } | undefined;
}

type Pending = 'advance' | 'cancel' | null;

/** Le prochain geste de la vendeuse, et l'annulation (avec retour du stock). Livrée ou annulée : définitif (RM-16). */
export function OrderActions({ orderId, status, paid, remaining, receipt, contact }: OrderActionsProps) {
  const router = useRouter();
  const { next, canCancel } = deliveryActions(status);
  const [confirming, setConfirming] = useState<'advance' | 'cancel' | null>(null);
  const [note, setNote] = useState('');
  const [pending, setPending] = useState<Pending>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(target: DeliveryStatusValue, kind: 'advance' | 'cancel') {
    setPending(kind);
    setError(null);
    setMessage(null);
    const result = await adminApi.orders.changeStatus(orderId, target, note.trim() || undefined);
    setPending(null);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setConfirming(null);
    setNote('');
    if (target === 'CANCELLED') {
      const parts = [result.data.stockRestored ? 'Commande annulée, stock remis en rayon.' : 'Commande annulée.'];
      if (result.data.refundDue > 0) parts.push(`Pense à rembourser ${formatFcfa(result.data.refundDue)} au client.`);
      setMessage(parts.join(' '));
    } else {
      if (target === 'CONFIRMED') {
        const confirmedText = 'Commande confirmée : elle est prise en charge. Le stock reste réservé pour elle.';
        setMessage(confirmedText);
        // Le reçu « confirmé » (le même que celui de la cliente) se télécharge tout de suite, pour être remis à son client.
        if (receipt) {
          try {
            await downloadAdminReceipt(receipt.recap, { shopName: receipt.shopName, issuedAt: new Date(), confirmed: true });
            setMessage(`${confirmedText} Le reçu confirmé a été téléchargé : tu peux le donner à ton client.`);
          } catch {
            setMessage(`${confirmedText} Le reçu n’a pas pu être téléchargé : utilise le bouton « Télécharger le reçu confirmé » plus bas.`);
          }
        }
      } else {
        setMessage(`Statut mis à jour : ${DELIVERY_STATUS_LABELS[target]}.`);
      }
    }
    router.refresh();
  }

  if (!next && !canCancel) {
    return (
      <section className="card action-panel" aria-label="Statut de la commande">
        <p style={{ margin: 0 }}>
          <strong>{status === 'DELIVERED' ? 'Commande livrée.' : 'Commande annulée.'}</strong> Ce statut est définitif : en cas d’erreur, crée une nouvelle commande.
        </p>
        {message && (
          <p role="status" className="notice" style={{ marginTop: 'var(--space-3)', marginBottom: 0 }}>
            {message}
          </p>
        )}
      </section>
    );
  }

  const needsConfirm = next === 'DELIVERED';

  // Commande partie : la vendeuse demande au client s'il a bien reçu (message déjà rédigé), puis confirme la livraison sur le site.
  const askText = contact ? `Bonjour ${contact.name}, c’est ${contact.shopName ?? 'la boutique'}. Votre commande ${contact.reference} est partie : l’avez-vous bien reçue ? Merci de nous le confirmer.` : null;
  const askWhatsapp = contact && askText ? whatsappLink(contact.phone, askText) : null;
  const askEmail = contact?.email && askText ? `mailto:${contact.email}?subject=${encodeURIComponent(`Votre commande ${contact.reference} : bien reçue ?`)}&body=${encodeURIComponent(askText)}` : null;

  return (
    <section className="card action-panel" aria-label="Traiter la commande">
      <h2 style={{ fontSize: '1.125rem' }}>Que faire maintenant ?</h2>
      {status === 'PENDING' && (
        <p className="help-text" style={{ marginTop: 0 }}>
          Les articles de cette commande sont déjà retirés du stock. Quand tu l’as vue et que tu t’en occupes avec la cliente, confirme-la : le statut est mis à jour sur le site et la cliente est prévenue par e-mail si elle en a donné un. Si elle ne donne pas suite, annule-la : le stock est remis en rayon.
        </p>
      )}
      {status === 'SHIPPED' && (
        <div className="next-step-ask">
          <p className="help-text" style={{ marginTop: 0 }}>
            Prochain mouvement : <strong>confirmer la livraison ou l’expédition</strong>. Demande d’abord au client s’il a bien reçu sa commande ; s’il répond oui, confirme-le sur le site.
          </p>
          {(askWhatsapp || askEmail) && (
            <div className="form-actions" style={{ marginBottom: 'var(--space-3)' }}>
              {askWhatsapp && (
                <a className="btn btn-quiet" href={askWhatsapp} target="_blank" rel="noopener noreferrer">
                  Demander par WhatsApp
                </a>
              )}
              {askEmail && (
                <a className="btn btn-quiet" href={askEmail}>
                  Demander par e-mail
                </a>
              )}
            </div>
          )}
        </div>
      )}
      {error && (
        <p className="alert-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}

      {confirming === null && (
        <div className="form-actions">
          {next && (
            <button
              type="button"
              className="btn"
              disabled={pending !== null}
              onClick={() => (needsConfirm ? setConfirming('advance') : void submit(next, 'advance'))}
            >
              {pending === 'advance' ? 'Enregistrement…' : (DELIVERY_ADVANCE_LABELS[next] ?? DELIVERY_STATUS_LABELS[next])}
            </button>
          )}
          {canCancel && (
            <button type="button" className="btn btn-quiet" disabled={pending !== null} onClick={() => setConfirming('cancel')}>
              Annuler la commande
            </button>
          )}
        </div>
      )}

      {confirming === 'advance' && next && (
        <div className="confirm-box">
          <p style={{ margin: 0 }}>
            Le client t’a-t-il confirmé qu’il a bien reçu sa commande (e-mail ou WhatsApp) ? Alors marque-la comme <strong>livrée</strong>. Ce statut est définitif.
            {remaining !== null && remaining > 0 && <> Il reste encore <strong>{formatFcfa(remaining)}</strong> à encaisser : enregistre le paiement ci-dessous.</>}
          </p>
          <div className="form-actions">
            <button type="button" className="btn" disabled={pending !== null} onClick={() => void submit(next, 'advance')}>
              {pending === 'advance' ? 'Enregistrement…' : 'Oui, elle est livrée'}
            </button>
            <button type="button" className="btn btn-quiet" disabled={pending !== null} onClick={() => setConfirming(null)}>
              Pas encore
            </button>
          </div>
        </div>
      )}

      {confirming === 'cancel' && (
        <div className="confirm-box">
          <p style={{ margin: 0 }}>
            Annuler cette commande ? Le stock des articles suivis sera remis en rayon. L’annulation est définitive.
            {paid > 0 && <> <strong>{formatFcfa(paid)}</strong> ont déjà été encaissés : tu pourras enregistrer le remboursement ensuite.</>}
          </p>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="cancel-note">Motif (facultatif)</label>
            <textarea id="cancel-note" rows={2} maxLength={ADMIN_NOTE_MAX} value={note} onChange={(event) => setNote(event.target.value)} />
          </div>
          <div className="form-actions">
            <button type="button" className="btn btn-danger" disabled={pending !== null} onClick={() => void submit('CANCELLED', 'cancel')}>
              {pending === 'cancel' ? 'Annulation…' : 'Oui, annuler la commande'}
            </button>
            <button type="button" className="btn btn-quiet" disabled={pending !== null} onClick={() => setConfirming(null)}>
              Garder la commande
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
