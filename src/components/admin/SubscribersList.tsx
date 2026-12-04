'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { NEWSLETTER_ADMIN } from '@/content/newsletter';
import { formatPromoDay } from '@/content/promotions';
import { adminApi } from '@/lib/admin-api';
import type { SubscriberRow } from '@/server/services/newsletter.service';

const BADGE = { ACTIVE: 'badge-ok', PENDING: 'badge-warn', UNSUBSCRIBED: 'badge-muted' } as const;

export function SubscribersList({ items }: { items: SubscriberRow[] }) {
  return (
    <ul className="plain-list">
      {items.map((item) => (
        <li key={item.id} className="card">
          <SubscriberItem item={item} />
        </li>
      ))}
    </ul>
  );
}

function SubscriberItem({ item }: { item: SubscriberRow }) {
  const t = NEWSLETTER_ADMIN.subscribers;
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setIsPending(true);
    setError(null);
    const result = await adminApi.newsletter.deleteSubscriber(item.id);
    setIsPending(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setConfirming(false);
    router.refresh();
  }

  return (
    <div className="promo-row">
      <div className="promo-row-head">
        <strong>{item.email}</strong>
        <span className={`badge ${BADGE[item.status]}`}>{t.statuses[item.status]}</span>
      </div>
      <p className="help-text">
        {t.sources[item.source]} · {t.consent} le {formatPromoDay(new Date(item.consentAt))} (texte du {item.consentTextVersion})
        {item.confirmedAt ? ` · confirmée le ${formatPromoDay(new Date(item.confirmedAt))}` : ''}
        {item.unsubscribedAt ? ` · désinscrite le ${formatPromoDay(new Date(item.unsubscribedAt))}` : ''}
      </p>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {!confirming ? (
        <div className="promo-row-actions">
          <button type="button" className="btn btn-danger btn-small" onClick={() => setConfirming(true)}>
            {t.delete}
          </button>
        </div>
      ) : (
        <div className="confirm-box" role="alertdialog" aria-label={t.delete}>
          <p>{t.deleteConfirm}</p>
          <div className="promo-row-actions">
            <button type="button" className="btn btn-danger btn-small" onClick={remove} disabled={isPending}>
              {isPending ? 'Suppression…' : t.delete}
            </button>
            <button type="button" className="btn btn-quiet btn-small" onClick={() => setConfirming(false)} disabled={isPending}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
