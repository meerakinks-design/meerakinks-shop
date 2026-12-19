'use client';

import { useState } from 'react';
import { downloadFile } from '@/lib/api-client';
import { ANALYTICS_EXPORT_API_PATH, ANALYTICS_EXPORT_FORMATS, ANALYTICS_EXPORT_FORMAT_LABELS, ANALYTICS_EXPORT_ROWS_HEADER, type AnalyticsExportFormat } from '@/lib/constants/analytics-export';

interface Outcome {
  filename: string;
  rows: number | null;
}

/** Télécharge les données de la période affichée (Excel complet ou CSV des visiteurs). Propriétaire seulement : la page l'est déjà. */
export function AnalyticsExportButtons({ days }: { days: number }) {
  const [pending, setPending] = useState<AnalyticsExportFormat | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function download(format: AnalyticsExportFormat) {
    if (pending) return;
    setPending(format);
    setErrorMessage(null);
    setOutcome(null);
    const result = await downloadFile(`${ANALYTICS_EXPORT_API_PATH}?jours=${days}&format=${format}`, `analytics-${days}j.${format}`);
    if (result.ok) {
      const rows = Number(result.headers.get(ANALYTICS_EXPORT_ROWS_HEADER));
      setOutcome({ filename: result.filename, rows: Number.isInteger(rows) ? rows : null });
    } else {
      setErrorMessage(result.error.message);
    }
    setPending(null);
  }

  return (
    <div className="stack">
      <div className="export-actions">
        {ANALYTICS_EXPORT_FORMATS.map((format, index) => (
          <button key={format} type="button" className={index === 0 ? 'btn' : 'btn btn-quiet'} onClick={() => void download(format)} disabled={pending !== null}>
            {pending === format ? 'Préparation du fichier…' : ANALYTICS_EXPORT_FORMAT_LABELS[format]}
          </button>
        ))}
      </div>
      <p className="help-text">
        Période affichée : {days} jours. L’Excel contient le résumé, les chiffres jour par jour, les visiteurs et leurs actions ; le CSV ne contient que les visiteurs. Aucune adresse IP, aucun nom, aucun e-mail : ces données ne sont jamais enregistrées.
      </p>
      <div aria-live="polite">
        {errorMessage && (
          <p className="alert-error" role="alert">
            {errorMessage}
          </p>
        )}
        {outcome && (
          <p className="alert-success" role="status">
            {outcome.rows === null ? `Fichier téléchargé : ${outcome.filename}.` : `Fichier téléchargé : ${outcome.filename} (${outcome.rows} visiteur${outcome.rows > 1 ? 's' : ''}).`}
          </p>
        )}
      </div>
    </div>
  );
}
