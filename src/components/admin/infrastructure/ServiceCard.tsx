import type { ReactNode } from 'react';
import { formatAbidjanDateTime } from '@/lib/analytics/classify';
import { formatUsage, formatUsageOfLimit } from '@/lib/monitoring/format';
import { displayPercent } from '@/lib/monitoring/levels';
import { dashboardUrlFor, SERVICE_LABELS, SERVICE_SHORT_LABELS, SOURCE_DESCRIPTIONS, SOURCE_LABELS } from '@/lib/monitoring/metrics';
import type { MetricView, ServiceView, ServiceViewState } from '@/server/services/monitoring.service';
import { LevelBadge, UsageBar } from '@/components/admin/infrastructure/UsageBar';

const STATE_LABEL: Record<ServiceViewState, string> = {
  ok: 'À jour',
  partial: 'Partiel',
  error: 'Erreur du fournisseur',
  not_configured: 'Non configuré',
  unknown: 'Pas encore mesuré',
};

const STATE_CLASS: Record<ServiceViewState, string> = {
  ok: 'badge-ok',
  partial: 'badge-warn',
  error: 'badge-danger',
  not_configured: 'badge-muted',
  unknown: 'badge-muted',
};

type MetricEntry = ServiceView['metrics'][number];
const isMissing = (entry: MetricEntry): entry is Extract<MetricEntry, { missing: true }> => 'missing' in entry;

function MetricRow({ entry }: { entry: MetricEntry }) {
  if (isMissing(entry)) {
    return (
      <li className="usage-row">
        <div className="usage-row-head">
          <span className="usage-label">{entry.label}</span>
          <span className="help-text">Pas encore de mesure</span>
        </div>
      </li>
    );
  }
  return <MeasuredRow metric={entry} />;
}

function MeasuredRow({ metric }: { metric: MetricView }) {
  const hasBar = metric.percent !== null && !metric.stale;
  return (
    <li className="usage-row">
      <div className="usage-row-head">
        <span className="usage-label">{metric.label}</span>
        {metric.level && !metric.stale ? <LevelBadge level={metric.level} /> : null}
      </div>
      <p className="usage-value">
        <strong>{formatUsage(metric.used, metric.unit)}</strong>
        {metric.limit !== null ? <span className="help-text"> sur {formatUsage(metric.limit, metric.unit)}{metric.percent !== null ? ` · ${displayPercent(metric.percent)} %` : ''}</span> : null}
      </p>
      {hasBar && metric.percent !== null ? <UsageBar percent={metric.percent} level={metric.level} label={`${metric.label} : ${formatUsageOfLimit(metric.used, metric.limit, metric.unit)}`} /> : null}
      <p className="usage-meta help-text">
        <span className="usage-chip" title={SOURCE_DESCRIPTIONS[metric.source]}>{SOURCE_LABELS[metric.source]}</span>
        <span>{formatAbidjanDateTime(metric.takenAt)}</span>
        {metric.stale ? <span className="usage-chip usage-chip-stale">Mesure ancienne</span> : null}
      </p>
      {metric.hint ? <p className="usage-hint help-text">{metric.hint}</p> : null}
    </li>
  );
}

/** Carte d'un service : état, une ligne par mesure (valeur, limite, barre, niveau, source et date), lien vers le tableau de bord du fournisseur. */
export function ServiceCard({ service, children }: { service: ServiceView; children?: ReactNode }) {
  const titleId = `infra-${service.service.toLowerCase()}`;
  return (
    <section className="card infra-card" aria-labelledby={titleId}>
      <header className="infra-card-head">
        <h2 id={titleId}>{SERVICE_LABELS[service.service]}</h2>
        <span className={`badge ${STATE_CLASS[service.state]}`}>{STATE_LABEL[service.state]}</span>
      </header>
      {service.message ? <p className="help-text infra-note">{service.message}</p> : null}
      {service.metrics.length === 0 ? (
        <p className="help-text">Aucune mesure pour l’instant. Clique sur « Actualiser » pour lancer une première lecture.</p>
      ) : (
        <ul className="plain-list infra-metrics">
          {service.metrics.map((entry) => (
            <MetricRow key={entry.metric} entry={entry} />
          ))}
        </ul>
      )}
      {children}
      <p className="infra-foot">
        <a href={dashboardUrlFor(service.service)} target="_blank" rel="noopener noreferrer">
          Ouvrir le tableau de bord {SERVICE_SHORT_LABELS[service.service]}
          <span className="sr-only"> (s’ouvre dans un nouvel onglet)</span>
        </a>
      </p>
    </section>
  );
}
