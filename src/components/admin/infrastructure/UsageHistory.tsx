'use client';

import { useState } from 'react';
import { formatSeriesValue } from '@/lib/admin-chart-format';
import { TrendChart } from '@/components/admin/charts/TrendChart';
import type { HistorySeries } from '@/server/services/monitoring.service';

/** Historique d'une mesure sur 30 jours : un sélecteur, une courbe (la même que celles du tableau de bord). */
export function UsageHistory({ series }: { series: readonly HistorySeries[] }) {
  const [selected, setSelected] = useState(series[0]?.key ?? '');
  const current = series.find((entry) => entry.key === selected) ?? series[0];

  if (!current) {
    return <p className="help-text">Les courbes apparaîtront après les premières mesures (clique sur « Actualiser »).</p>;
  }

  const values = current.points.map((point) => point.value).filter((value): value is number => value !== null);
  const first = values[0];
  const last = values[values.length - 1];
  const summary =
    first === undefined || last === undefined
      ? `Historique de ${current.label} : aucune mesure.`
      : `Historique de ${current.label} sur ${current.points.length} jour${current.points.length > 1 ? 's' : ''} : de ${formatSeriesValue(first, current.unit)} à ${formatSeriesValue(last, current.unit)}.`;

  return (
    <div className="stack">
      <div className="field">
        <label htmlFor="infra-history-select">Mesure</label>
        <select id="infra-history-select" value={current.key} onChange={(event) => setSelected(event.target.value)}>
          {series.map((entry) => (
            <option key={entry.key} value={entry.key}>
              {entry.label}
            </option>
          ))}
        </select>
      </div>
      <TrendChart data={current.points} unit={current.unit} name={current.label} summary={summary} />
      <p className="help-text">Un jour sans mesure reprend la valeur du jour précédent.</p>
    </div>
  );
}
