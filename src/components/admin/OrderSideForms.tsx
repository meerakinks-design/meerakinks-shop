'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { adminApi } from '@/lib/admin-api';
import { ADMIN_INTERNAL_NOTE_MAX, INTERNATIONAL_FEE_MAX } from '@/lib/constants/admin-orders';
import { formatFcfa } from '@/lib/money';

/** Note interne : jamais montrée au client. */
export function InternalNoteForm({ orderId, initial }: { orderId: string; initial: string | null }) {
  const router = useRouter();
  const [note, setNote] = useState(initial ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setSaved(false);
    const result = await adminApi.orders.setNote(orderId, note);
    setPending(false);
    if (!result.ok) {
      setError(result.error.fields?.note?.[0] ?? result.error.message);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="field">
        <label htmlFor="internal-note">Note interne</label>
        <textarea id="internal-note" rows={3} maxLength={ADMIN_INTERNAL_NOTE_MAX} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Visible de l’équipe seulement" />
        {error && <p className="field-error">{error}</p>}
      </div>
      <div className="form-actions">
        <button className="btn btn-quiet" type="submit" disabled={pending}>
          {pending ? 'Enregistrement…' : 'Enregistrer la note'}
        </button>
        {saved && (
          <span role="status" className="help-text">
            Note enregistrée.
          </span>
        )}
      </div>
    </form>
  );
}

/**
 * Frais d'expédition d'une commande hors Côte d'Ivoire : la vendeuse tape le montant confirmé avec le transporteur ; le total et le montant à
 * régler se recalculent. Le poids et la fourchette indicative sont rappelés pour qu'elle ait tout sous les yeux.
 */
export function DeliveryFeeForm({
  orderId,
  subtotal,
  currentFee,
  indication,
  weightLabel,
  locked,
}: {
  orderId: string;
  subtotal: number;
  currentFee: number | null;
  /** Fourchette indicative annoncée au client, déjà écrite (« de 6 500 à 12 000 FCFA »). */
  indication: string;
  /** Poids estimé du colis, déjà écrit (« 1,3 kg »), ou null s'il n'a pas pu être estimé. */
  weightLabel: string | null;
  /** Commande livrée ou annulée : les montants ne changent plus. */
  locked: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(currentFee === null ? '' : String(currentFee));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const typed = value.trim() === '' ? null : Number(value.replace(/\s/g, ''));
  const valid = typed !== null && Number.isInteger(typed) && typed >= 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || typed === null) {
      setError('Renseigne un montant entier en FCFA, par exemple 9500.');
      return;
    }
    setPending(true);
    setError(null);
    setSaved(false);
    const result = await adminApi.orders.setDeliveryFee(orderId, typed);
    setPending(false);
    if (!result.ok) {
      setError(result.error.fields?.fee?.[0] ?? result.error.message);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <p className="help-text" style={{ marginTop: 0 }}>
        {weightLabel ? `Colis estimé à ${weightLabel}. ` : 'Poids du colis non estimé : à peser. '}
        Fourchette annoncée au client : {indication}. Confirme le montant avec le client sur WhatsApp, puis saisis-le ici : le total se recalcule.
      </p>
      <div className="field">
        <label htmlFor="delivery-fee">Frais d’expédition confirmés (FCFA)</label>
        <input id="delivery-fee" inputMode="numeric" autoComplete="off" value={value} disabled={locked || pending} onChange={(event) => setValue(event.target.value)} placeholder="Ex. 9500" aria-describedby="delivery-fee-help" />
        <p id="delivery-fee-help" className="help-text">
          {valid && typed !== null ? `Total pour la cliente : ${formatFcfa(subtotal + typed)} (articles ${formatFcfa(subtotal)} + expédition ${formatFcfa(typed)}).` : `Maximum ${formatFcfa(INTERNATIONAL_FEE_MAX)}.`}
        </p>
        {error && <p className="field-error">{error}</p>}
      </div>
      <div className="form-actions">
        <button className="btn btn-quiet" type="submit" disabled={locked || pending || !valid}>
          {pending ? 'Enregistrement…' : currentFee === null ? 'Fixer les frais' : 'Modifier les frais'}
        </button>
        {saved && (
          <span role="status" className="help-text">
            Frais enregistrés : le total est à jour.
          </span>
        )}
        {locked && <span className="help-text">Commande terminée : les montants ne changent plus.</span>}
      </div>
    </form>
  );
}
