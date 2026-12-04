'use client';

import { useId, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PROMO_ADMIN, formatPromoMoment } from '@/content/promotions';
import { adminApi } from '@/lib/admin-api';
import { PROMO_BANNER_MAX, PROMO_NAME_MAX } from '@/lib/constants/promotions';
import { formatFcfa } from '@/lib/money';
import { fromLocalInput, toLocalInput } from '@/lib/promotion-dates';
import type { PromotionSummary } from '@/server/services/promotions.service';
import { scopeText } from './PromotionsList';

/** Détail d'une promotion : ses chiffres, ses statistiques, puis nom, texte du bandeau et date de fin (le pourcentage et la portée ne changent plus). */
export function PromotionDetail({ promotion }: { promotion: PromotionSummary }) {
  const router = useRouter();
  const id = useId();
  const active = promotion.state === 'running' || promotion.state === 'scheduled';
  const [name, setName] = useState(promotion.name);
  const [bannerText, setBannerText] = useState(promotion.bannerText ?? '');
  const [endLocal, setEndLocal] = useState(toLocalInput(new Date(promotion.endsAt)));
  const [errors, setErrors] = useState<Partial<Record<'name' | 'bannerText' | 'endsAt', string>>>({});
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [announcing, setAnnouncing] = useState(false);

  /** Prépare l'annonce (une ligne par abonnée active), puis ouvre la campagne : la jauge d'envoi y démarre toute seule. */
  async function announce() {
    setAnnouncing(true);
    setMessage(null);
    const result = await adminApi.promotions.announce(promotion.id);
    setAnnouncing(false);
    if (!result.ok) {
      setMessage({ kind: 'error', text: result.error.message });
      return;
    }
    router.push(`/admin/campagnes/${result.data.campaignId}`);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const input: { name?: string; bannerText?: string | null; endsAt?: string } = {};
    if (name.trim() !== promotion.name) input.name = name;
    if (bannerText.trim() !== (promotion.bannerText ?? '')) input.bannerText = bannerText.trim() ? bannerText : null;
    if (active) {
      const endsAt = fromLocalInput(endLocal);
      if (!endsAt) {
        setErrors({ endsAt: 'Indique la date de fin.' });
        return;
      }
      if (endsAt !== new Date(promotion.endsAt).toISOString()) input.endsAt = endsAt;
    }
    if (Object.keys(input).length === 0) {
      setErrors({});
      setMessage({ kind: 'ok', text: 'Rien à enregistrer : aucune modification.' });
      return;
    }
    setIsPending(true);
    const result = await adminApi.promotions.update(promotion.id, input);
    setIsPending(false);
    if (!result.ok) {
      const fields = result.error.fields ?? {};
      const next: typeof errors = {};
      for (const key of ['name', 'bannerText', 'endsAt'] as const) {
        const first = fields[key]?.[0];
        if (first) next[key] = first;
      }
      setErrors(next);
      setMessage(Object.keys(next).length > 0 ? null : { kind: 'error', text: result.error.message || PROMO_ADMIN.errors.generic });
      return;
    }
    setErrors({});
    setMessage({ kind: 'ok', text: 'Modifications enregistrées.' });
    router.refresh();
  }

  async function stop() {
    setIsPending(true);
    setMessage(null);
    const result = await adminApi.promotions.stop(promotion.id);
    setIsPending(false);
    if (!result.ok) {
      setMessage({ kind: 'error', text: result.error.message });
      return;
    }
    setConfirming(false);
    router.refresh();
  }

  const error = (key: 'name' | 'bannerText' | 'endsAt') =>
    errors[key] ? (
      <p className="field-error" role="alert">
        {errors[key]}
      </p>
    ) : null;

  return (
    <div className="stack">
      <section className="card" aria-labelledby={`${id}-facts`}>
        <h2 id={`${id}-facts`}>
          −{promotion.percent} % · {scopeText(promotion)}
        </h2>
        <p>
          <span className={`badge ${promotion.state === 'running' ? 'badge-ok' : promotion.state === 'scheduled' ? 'badge-warn' : 'badge-muted'}`}>{PROMO_ADMIN.states[promotion.state]}</span>
        </p>
        <p className="help-text">
          Du {formatPromoMoment(new Date(promotion.startsAt))} au {formatPromoMoment(new Date(promotion.endsAt))}
          {promotion.stoppedAt ? ` · arrêtée le ${formatPromoMoment(new Date(promotion.stoppedAt))}` : ''}
        </p>
        <p className="help-text">{PROMO_ADMIN.notes.locked}</p>
      </section>

      <section className="card" aria-labelledby={`${id}-stats`}>
        <h2 id={`${id}-stats`}>{PROMO_ADMIN.stats.title}</h2>
        {promotion.stats.orders === 0 ? (
          <p className="help-text">{PROMO_ADMIN.stats.none}</p>
        ) : (
          <dl className="promo-stats">
            <div>
              <dt>{PROMO_ADMIN.stats.orders}</dt>
              <dd>{promotion.stats.orders}</dd>
            </div>
            <div>
              <dt>{PROMO_ADMIN.stats.items}</dt>
              <dd>{promotion.stats.items}</dd>
            </div>
            <div>
              <dt>{PROMO_ADMIN.stats.revenue}</dt>
              <dd>{formatFcfa(promotion.stats.revenue)}</dd>
            </div>
          </dl>
        )}
      </section>

      <section className="card" aria-labelledby={`${id}-announce`}>
        <h2 id={`${id}-announce`}>{PROMO_ADMIN.notify.section}</h2>
        {promotion.campaign ? (
          <p>
            {PROMO_ADMIN.notify.announced} ({PROMO_ADMIN.notify.campaignStates[promotion.campaign.status]}) ·{' '}
            <Link href={`/admin/campagnes/${promotion.campaign.id}`}>{PROMO_ADMIN.notify.viewCampaign}</Link>
          </p>
        ) : promotion.notify === 'AT_START' && promotion.state === 'scheduled' ? (
          <p className="help-text">{PROMO_ADMIN.notify.scheduledNote}</p>
        ) : (
          <p className="help-text">Les abonnées n’ont pas été prévenues pour cette promotion.</p>
        )}
        {!promotion.campaign && active && (
          <div className="promo-row-actions">
            <button type="button" className="btn btn-quiet" onClick={announce} disabled={announcing}>
              {announcing ? PROMO_ADMIN.notify.announcing : PROMO_ADMIN.notify.announce}
            </button>
          </div>
        )}
      </section>

      <form className="card" onSubmit={save} noValidate>
        <div className="field">
          <label htmlFor={`${id}-name`}>{PROMO_ADMIN.fields.name}</label>
          <input id={`${id}-name`} value={name} onChange={(event) => setName(event.target.value)} maxLength={PROMO_NAME_MAX} aria-invalid={Boolean(errors.name)} />
          {error('name')}
        </div>
        <div className="field">
          <label htmlFor={`${id}-banner`}>{PROMO_ADMIN.fields.banner}</label>
          <input id={`${id}-banner`} value={bannerText} onChange={(event) => setBannerText(event.target.value)} maxLength={PROMO_BANNER_MAX} aria-invalid={Boolean(errors.bannerText)} />
          <p className="help-text">{PROMO_ADMIN.fields.bannerHint}</p>
          {error('bannerText')}
        </div>
        {active && (
          <div className="field">
            <label htmlFor={`${id}-end`}>{PROMO_ADMIN.fields.end}</label>
            <input id={`${id}-end`} type="datetime-local" value={endLocal} onChange={(event) => setEndLocal(event.target.value)} aria-invalid={Boolean(errors.endsAt)} />
            <p className="help-text">Heure d’Abidjan.</p>
            {error('endsAt')}
          </div>
        )}
        {message && (
          <p className={message.kind === 'ok' ? 'alert-success' : 'alert-error'} role={message.kind === 'ok' ? 'status' : 'alert'}>
            {message.text}
          </p>
        )}
        <div className="promo-row-actions">
          <button className="btn" type="submit" disabled={isPending}>
            {isPending ? 'Enregistrement…' : PROMO_ADMIN.actions.save}
          </button>
          {active && !confirming && (
            <button type="button" className="btn btn-danger" onClick={() => setConfirming(true)}>
              {PROMO_ADMIN.actions.stop}
            </button>
          )}
        </div>
        {active && confirming && (
          <div className="confirm-box" role="alertdialog" aria-label={PROMO_ADMIN.actions.stop}>
            <p>{PROMO_ADMIN.actions.stopConfirm}</p>
            <div className="promo-row-actions">
              <button type="button" className="btn btn-danger" onClick={stop} disabled={isPending}>
                {isPending ? 'Arrêt…' : PROMO_ADMIN.actions.stop}
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setConfirming(false)} disabled={isPending}>
                {PROMO_ADMIN.actions.cancel}
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
