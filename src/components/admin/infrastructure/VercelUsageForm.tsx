'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { adminApi } from '@/lib/admin-api';
import { parseManualNumber } from '@/lib/monitoring/format';
import { MANUAL_VERCEL_METRICS, type ManualVercelMetric } from '@/lib/monitoring/metrics';

type Values = Record<ManualVercelMetric, string>;
const EMPTY: Values = { fast_data_transfer_bytes: '', cdn_requests: '', function_invocations: '' };

/**
 * Saisie à la main des chiffres du tableau de bord Vercel (Usage). L'API d'usage de Vercel n'est pas toujours ouverte à l'offre
 * Hobby : ces chiffres, datés, la remplacent. Chaque valeur remplie est enregistrée ; les champs vides sont ignorés.
 */
export function VercelUsageForm() {
  const router = useRouter();
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<ManualVercelMetric, string>>>({});
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const nextErrors: Partial<Record<ManualVercelMetric, string>> = {};
    const entries: { metric: ManualVercelMetric; value: number }[] = [];
    for (const field of MANUAL_VERCEL_METRICS) {
      const parsed = parseManualNumber(values[field.key]);
      if (parsed === null) continue;
      if (Number.isNaN(parsed)) nextErrors[field.key] = 'Saisis un nombre positif (exemple : 12,5).';
      else entries.push({ metric: field.key, value: parsed });
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    if (entries.length === 0) {
      setMessage({ kind: 'error', text: 'Saisis au moins une valeur.' });
      return;
    }

    setPending(true);
    let saved = 0;
    const serverErrors: Partial<Record<ManualVercelMetric, string>> = {};
    const remaining: Values = { ...values };
    for (const entry of entries) {
      const result = await adminApi.monitoring.recordUsage(entry);
      if (result.ok) {
        saved += 1;
        remaining[entry.metric] = '';
      } else {
        serverErrors[entry.metric] = result.error.fields?.value?.[0] ?? result.error.message;
      }
    }
    setPending(false);
    setValues(remaining);
    setErrors(serverErrors);
    const failed = entries.length - saved;
    setMessage({ kind: failed > 0 ? 'error' : 'ok', text: saved > 0 ? `${saved} valeur${saved > 1 ? 's' : ''} enregistrée${saved > 1 ? 's' : ''}.${failed > 0 ? ' Les autres n’ont pas pu l’être.' : ''}` : 'Rien n’a pu être enregistré.' });
    if (saved > 0) router.refresh();
  }

  return (
    <form className="infra-manual" onSubmit={handleSubmit} noValidate>
      <h3>Saisie manuelle</h3>
      <p className="help-text">Recopie les chiffres de Vercel, rubrique Usage, pour le mois en cours. Ils seront datés d’aujourd’hui.</p>
      {MANUAL_VERCEL_METRICS.map((field) => {
        const error = errors[field.key];
        return (
          <div className="field" key={field.key}>
            <label htmlFor={`vercel-${field.key}`}>{field.label}</label>
            <input
              id={`vercel-${field.key}`}
              inputMode="decimal"
              autoComplete="off"
              value={values[field.key]}
              onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `vercel-${field.key}-error` : undefined}
              placeholder={field.inputUnit}
            />
            {error ? (
              <p id={`vercel-${field.key}-error`} className="field-error">
                {error}
              </p>
            ) : null}
          </div>
        );
      })}
      <button className="btn btn-quiet" type="submit" disabled={pending}>
        {pending ? 'Enregistrement…' : 'Enregistrer'}
      </button>
      <p className={message?.kind === 'error' ? 'field-error' : 'help-text'} role="status" aria-live="polite">
        {message?.text ?? ''}
      </p>
    </form>
  );
}
