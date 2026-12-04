'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PROMO_ADMIN, formatPromoMoment, promoScopeLabel } from '@/content/promotions';
import { adminApi } from '@/lib/admin-api';
import type { PromotionState } from '@/lib/shop/promotion-pricing';
import type { PromotionSummary } from '@/server/services/promotions.service';

const BADGE: Record<PromotionState, string> = { running: 'badge-ok', scheduled: 'badge-warn', ended: 'badge-muted', stopped: 'badge-muted' };

/** Libellé court de la portée : « Tout le site » ou la liste des catégories. */
export const scopeText = (promotion: Pick<PromotionSummary, 'scope' | 'categoryNames'>): string => {
  const label = promoScopeLabel(promotion.scope, promotion.categoryNames);
  return label.charAt(0).toUpperCase() + label.slice(1);
};

export function PromotionsList({ promotions }: { promotions: PromotionSummary[] }) {
  if (promotions.length === 0) {
    return (
      <div className="empty-state">
        <h2>{PROMO_ADMIN.empty}</h2>
        <p>{PROMO_ADMIN.intro}</p>
        <Link className="btn" href="/admin/promotions/nouveau">
          {PROMO_ADMIN.newButton}
        </Link>
      </div>
    );
  }
  const groups: Array<{ key: 'running' | 'scheduled' | 'ended'; items: PromotionSummary[] }> = [
    { key: 'running', items: promotions.filter((promotion) => promotion.state === 'running') },
    { key: 'scheduled', items: promotions.filter((promotion) => promotion.state === 'scheduled') },
    { key: 'ended', items: promotions.filter((promotion) => promotion.state === 'ended' || promotion.state === 'stopped') },
  ];
  return (
    <div className="stack">
      {groups
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <section key={group.key} aria-labelledby={`promo-group-${group.key}`} className="stack">
            <h2 id={`promo-group-${group.key}`}>{PROMO_ADMIN.sections[group.key]}</h2>
            <ul className="plain-list">
              {group.items.map((promotion) => (
                <li key={promotion.id} className="card">
                  <PromotionRow promotion={promotion} />
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}

function PromotionRow({ promotion }: { promotion: PromotionSummary }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canStop = promotion.state === 'running' || promotion.state === 'scheduled';

  async function stop() {
    setIsPending(true);
    setError(null);
    const result = await adminApi.promotions.stop(promotion.id);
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
        <strong>{promotion.name}</strong>
        <span className={`badge ${BADGE[promotion.state]}`}>{PROMO_ADMIN.states[promotion.state]}</span>
      </div>
      <p className="promo-row-line">
        −{promotion.percent} % · {scopeText(promotion)}
      </p>
      <p className="help-text">
        Du {formatPromoMoment(new Date(promotion.startsAt))} au {formatPromoMoment(new Date(promotion.endsAt))}
        {promotion.stoppedAt ? ` · arrêtée le ${formatPromoMoment(new Date(promotion.stoppedAt))}` : ''}
      </p>
      {promotion.stats.orders > 0 && (
        <p className="help-text">
          {promotion.stats.orders} commande{promotion.stats.orders > 1 ? 's' : ''} · {promotion.stats.items} article{promotion.stats.items > 1 ? 's' : ''}
        </p>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="promo-row-actions">
        <Link className="btn btn-quiet btn-small" href={`/admin/promotions/${promotion.id}`}>
          {PROMO_ADMIN.actions.details}
        </Link>
        {canStop && !confirming && (
          <button type="button" className="btn btn-danger btn-small" onClick={() => setConfirming(true)}>
            {PROMO_ADMIN.actions.stop}
          </button>
        )}
      </div>
      {canStop && confirming && (
        <div className="confirm-box" role="alertdialog" aria-label={PROMO_ADMIN.actions.stop}>
          <p>{PROMO_ADMIN.actions.stopConfirm}</p>
          <div className="promo-row-actions">
            <button type="button" className="btn btn-danger btn-small" onClick={stop} disabled={isPending}>
              {isPending ? 'Arrêt…' : PROMO_ADMIN.actions.stop}
            </button>
            <button type="button" className="btn btn-quiet btn-small" onClick={() => setConfirming(false)} disabled={isPending}>
              {PROMO_ADMIN.actions.cancel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
