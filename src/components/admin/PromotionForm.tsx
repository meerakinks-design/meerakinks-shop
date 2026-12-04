'use client';

import { useId, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { PROMO_ADMIN } from '@/content/promotions';
import { adminApi } from '@/lib/admin-api';
import { MAX_PROMO_PERCENT, MIN_PROMO_PERCENT, PROMO_BANNER_MAX, PROMO_NAME_MAX, QUICK_PERCENTS, type PromotionNotifyValue, type PromotionScopeValue } from '@/lib/constants/promotions';
import { formatFcfa } from '@/lib/money';
import { fromLocalInput, toLocalInput } from '@/lib/promotion-dates';
import { promotionCovers, resolvePrice, type PromotionRule } from '@/lib/shop/promotion-pricing';
import { effectivePrice } from '@/lib/shop/product-display';
import type { PreviewProduct } from '@/server/services/promotions.service';

interface PromotionFormProps {
  categories: Array<{ id: string; name: string }>;
  products: PreviewProduct[];
  /** Fin proposée par défaut (ISO). */
  defaultEnd: string;
  /** Abonnées « actives » : combien recevront l'annonce. */
  activeSubscribers: number;
}

type FieldErrors = Partial<Record<'name' | 'percent' | 'scope' | 'categoryIds' | 'startsAt' | 'endsAt' | 'bannerText' | 'notify', string>>;

/** Instants fixes pour l'aperçu : la promotion « simulée » est active de 1970 à l'infini, on regarde simplement ce qu'elle ferait aux prix. */
const PREVIEW_NOW = new Date(1_000);

export function PromotionForm({ categories, products, defaultEnd, activeSubscribers }: PromotionFormProps) {
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState('');
  const [percentText, setPercentText] = useState('');
  const [scope, setScope] = useState<PromotionScopeValue>('ALL');
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [startMode, setStartMode] = useState<'now' | 'later'>('now');
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState(() => toLocalInput(new Date(defaultEnd)));
  const [bannerText, setBannerText] = useState('');
  const [notify, setNotify] = useState<PromotionNotifyValue>('NONE');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  const percent = /^\d{1,3}$/.test(percentText.trim()) ? Number(percentText.trim()) : null;
  const percentValid = percent !== null && percent >= MIN_PROMO_PERCENT && percent <= MAX_PROMO_PERCENT;

  // Aperçu en direct : le MÊME calcul que le site et la facturation (lib/shop/promotion-pricing).
  const preview = useMemo(() => {
    if (!percentValid || percent === null) return [];
    const rule: PromotionRule = {
      id: 'apercu',
      percent,
      scope,
      categoryIds,
      startsAt: new Date(0),
      endsAt: new Date(8_640_000_000_000_000),
      stoppedAt: null,
    };
    return products
      .filter((product) => promotionCovers(rule, product.categoryId))
      .map((product) => {
        const resolved = resolvePrice({ price: product.price, salePrice: product.salePrice }, product.categoryId, [rule], PREVIEW_NOW);
        const current = effectivePrice({ price: product.price, salePrice: product.salePrice });
        const next = effectivePrice(resolved);
        return { id: product.id, name: product.name, current, next, changed: resolved.promotionId !== null };
      });
  }, [percent, percentValid, scope, categoryIds, products]);

  function toggleCategory(categoryId: string) {
    setCategoryIds((current) => (current.includes(categoryId) ? current.filter((item) => item !== categoryId) : [...current, categoryId]));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const next: FieldErrors = {};
    if (!name.trim()) next.name = 'Donne un nom à la promotion.';
    if (percent === null) next.percent = 'Indique le pourcentage de réduction.';
    else if (!percentValid) next.percent = `Le pourcentage doit être compris entre ${MIN_PROMO_PERCENT} et ${MAX_PROMO_PERCENT} %.`;
    if (scope === 'CATEGORIES' && categoryIds.length === 0) next.categoryIds = 'Coche au moins une catégorie.';
    const endsAt = fromLocalInput(endLocal);
    if (!endsAt) next.endsAt = 'Indique la date de fin.';
    const startsAt = startMode === 'later' ? fromLocalInput(startLocal) : null;
    if (startMode === 'later' && !startsAt) next.startsAt = 'Indique le début.';
    setErrors(next);
    if (Object.keys(next).length > 0 || percent === null || !endsAt) return;

    setIsPending(true);
    const result = await adminApi.promotions.create({
      name,
      percent,
      scope,
      categoryIds: scope === 'CATEGORIES' ? categoryIds : [],
      startsAt,
      endsAt,
      bannerText: bannerText.trim() ? bannerText : null,
      notify,
    });
    setIsPending(false);
    if (!result.ok) {
      const fields = result.error.fields ?? {};
      const fromServer: FieldErrors = {};
      for (const key of ['name', 'percent', 'scope', 'categoryIds', 'startsAt', 'endsAt', 'bannerText', 'notify'] as const) {
        const first = fields[key]?.[0];
        if (first) fromServer[key] = first;
      }
      setErrors(fromServer);
      setMessage(Object.keys(fromServer).length > 0 ? null : result.error.message || PROMO_ADMIN.errors.generic);
      return;
    }
    // Annonce « tout de suite » : on va sur la campagne, où la jauge d'envoi démarre toute seule.
    router.push(result.data.campaignId ? `/admin/campagnes/${result.data.campaignId}` : '/admin/promotions');
    router.refresh();
  }

  const fieldError = (key: keyof FieldErrors) =>
    errors[key] ? (
      <p className="field-error" role="alert" id={`${id}-${key}-error`}>
        {errors[key]}
      </p>
    ) : null;

  return (
    <form onSubmit={handleSubmit} className="stack" noValidate>
      <div className="card">
        <div className="field">
          <label htmlFor={`${id}-name`}>{PROMO_ADMIN.fields.name}</label>
          <input id={`${id}-name`} value={name} onChange={(event) => setName(event.target.value)} maxLength={PROMO_NAME_MAX} aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? `${id}-name-error` : undefined} />
          <p className="help-text">{PROMO_ADMIN.fields.nameHint}</p>
          {fieldError('name')}
        </div>

        <div className="field">
          <label htmlFor={`${id}-percent`}>{PROMO_ADMIN.fields.percent}</label>
          <div className="promo-quick" role="group" aria-label="Pourcentages rapides">
            {QUICK_PERCENTS.map((value) => (
              <button key={value} type="button" className={`btn btn-small${percent === value ? '' : ' btn-quiet'}`} aria-pressed={percent === value} onClick={() => setPercentText(String(value))}>
                {value} %
              </button>
            ))}
          </div>
          <input
            id={`${id}-percent`}
            value={percentText}
            onChange={(event) => setPercentText(event.target.value.replace(/[^\d]/g, '').slice(0, 3))}
            inputMode="numeric"
            autoComplete="off"
            aria-invalid={Boolean(errors.percent)}
            aria-describedby={errors.percent ? `${id}-percent-error` : undefined}
          />
          <p className="help-text">{PROMO_ADMIN.notes.rounding}</p>
          {fieldError('percent')}
        </div>

        <fieldset className="field choice-group">
          <legend>{PROMO_ADMIN.fields.scope}</legend>
          <label className="check-row">
            <input type="radio" name={`${id}-scope`} checked={scope === 'ALL'} onChange={() => setScope('ALL')} />
            <span>{PROMO_ADMIN.fields.scopeAll}</span>
          </label>
          <label className="check-row">
            <input type="radio" name={`${id}-scope`} checked={scope === 'CATEGORIES'} onChange={() => setScope('CATEGORIES')} />
            <span>{PROMO_ADMIN.fields.scopeCategories}</span>
          </label>
          {scope === 'CATEGORIES' && (
            <div className="promo-categories">
              {categories.map((category) => (
                <label key={category.id} className="check-row">
                  <input type="checkbox" checked={categoryIds.includes(category.id)} onChange={() => toggleCategory(category.id)} />
                  <span>{category.name}</span>
                </label>
              ))}
              {fieldError('categoryIds')}
            </div>
          )}
          {fieldError('scope')}
        </fieldset>

        <fieldset className="field choice-group">
          <legend>{PROMO_ADMIN.fields.start}</legend>
          <label className="check-row">
            <input
              type="radio"
              name={`${id}-start`}
              checked={startMode === 'now'}
              onChange={() => {
                setStartMode('now');
                // « Au début de la promotion » exige un début programmé.
                setNotify((current) => (current === 'AT_START' ? 'NOW' : current));
              }}
            />
            <span>{PROMO_ADMIN.fields.startNow}</span>
          </label>
          <label className="check-row">
            <input type="radio" name={`${id}-start`} checked={startMode === 'later'} onChange={() => setStartMode('later')} />
            <span>{PROMO_ADMIN.fields.startLater}</span>
          </label>
          {startMode === 'later' && (
            <input type="datetime-local" value={startLocal} onChange={(event) => setStartLocal(event.target.value)} aria-label={PROMO_ADMIN.fields.start} aria-invalid={Boolean(errors.startsAt)} />
          )}
          {fieldError('startsAt')}
        </fieldset>

        <div className="field">
          <label htmlFor={`${id}-end`}>{PROMO_ADMIN.fields.end}</label>
          <input id={`${id}-end`} type="datetime-local" value={endLocal} onChange={(event) => setEndLocal(event.target.value)} aria-invalid={Boolean(errors.endsAt)} aria-describedby={errors.endsAt ? `${id}-endsAt-error` : undefined} />
          <p className="help-text">Heure d’Abidjan.</p>
          {fieldError('endsAt')}
        </div>

        <div className="field">
          <label htmlFor={`${id}-banner`}>{PROMO_ADMIN.fields.banner}</label>
          <input id={`${id}-banner`} value={bannerText} onChange={(event) => setBannerText(event.target.value)} maxLength={PROMO_BANNER_MAX} aria-invalid={Boolean(errors.bannerText)} />
          <p className="help-text">{PROMO_ADMIN.fields.bannerHint}</p>
          {fieldError('bannerText')}
        </div>
      </div>

      <fieldset className="card choice-group">
        <legend>{PROMO_ADMIN.notify.legend}</legend>
        <label className="check-row">
          <input type="radio" name={`${id}-notify`} checked={notify === 'NONE'} onChange={() => setNotify('NONE')} />
          <span>{PROMO_ADMIN.notify.none}</span>
        </label>
        <label className="check-row">
          <input type="radio" name={`${id}-notify`} checked={notify === 'NOW'} onChange={() => setNotify('NOW')} />
          <span>{PROMO_ADMIN.notify.now}</span>
        </label>
        <label className="check-row">
          <input type="radio" name={`${id}-notify`} checked={notify === 'AT_START'} onChange={() => setNotify('AT_START')} disabled={startMode !== 'later'} />
          <span>{PROMO_ADMIN.notify.atStart}</span>
        </label>
        <p className="help-text">{PROMO_ADMIN.notify.count(activeSubscribers)}</p>
        {startMode !== 'later' && <p className="help-text">{PROMO_ADMIN.notify.atStartNote}</p>}
        <p className="help-text">{PROMO_ADMIN.notify.once}</p>
        {fieldError('notify')}
      </fieldset>

      <section className="card" aria-labelledby={`${id}-preview`}>
        <h2 id={`${id}-preview`}>{PROMO_ADMIN.preview.title}</h2>
        {preview.length === 0 ? (
          <p className="help-text">{percentValid ? PROMO_ADMIN.preview.empty : 'Choisis un pourcentage pour voir les nouveaux prix.'}</p>
        ) : (
          <ul className="plain-list promo-preview">
            {preview.map((row) => (
              <li key={row.id} className="promo-preview-row">
                <strong>{row.name}</strong>
                {row.changed ? (
                  <span>
                    <s aria-label={`${PROMO_ADMIN.preview.before} ${formatFcfa(row.current)}`}>{formatFcfa(row.current)}</s> → <strong>{formatFcfa(row.next)}</strong>
                    <span className="help-text"> · {PROMO_ADMIN.preview.saving} {formatFcfa(row.current - row.next)}</span>
                  </span>
                ) : (
                  <span className="help-text">
                    {formatFcfa(row.current)} · {PROMO_ADMIN.preview.unchanged}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="help-text">{PROMO_ADMIN.notes.bundles}</p>
        <p className="help-text">{PROMO_ADMIN.notes.locked}</p>
      </section>

      {message && (
        <p className="alert-error" role="alert">
          {message}
        </p>
      )}
      <div>
        <button className="btn" type="submit" disabled={isPending}>
          {isPending ? 'Enregistrement…' : startMode === 'later' ? PROMO_ADMIN.actions.schedule : PROMO_ADMIN.actions.launch}
        </button>
      </div>
    </form>
  );
}
