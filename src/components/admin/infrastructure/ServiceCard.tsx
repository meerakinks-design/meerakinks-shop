import type { ReactNode } from 'react';
import { formatAbidjanDateTime } from '@/lib/analytics/classify';
import { creditSplit, emailSplit, type SplitInput, type SplitModel } from '@/lib/monitoring/donut';
import { formatUsage } from '@/lib/monitoring/format';
import { displayPercent } from '@/lib/monitoring/levels';
import { dashboardUrlFor, SERVICE_LABELS, SERVICE_SHORT_LABELS, SOURCE_DESCRIPTIONS, SOURCE_LABELS } from '@/lib/monitoring/metrics';
import type { MetricView, ServiceView, ServiceViewState } from '@/server/services/monitoring.service';
import { SplitBlock } from '@/components/admin/infrastructure/SplitBlock';
import { LevelBadge } from '@/components/admin/infrastructure/UsageBar';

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
      <p className="usage-meta help-text">
        <span className="usage-chip" title={SOURCE_DESCRIPTIONS[metric.source]}>{SOURCE_LABELS[metric.source]}</span>
        <span>{formatAbidjanDateTime(metric.takenAt)}</span>
        {metric.stale ? <span className="usage-chip usage-chip-stale">Mesure ancienne</span> : null}
      </p>
      {metric.hint ? <p className="usage-hint help-text">{metric.hint}</p> : null}
    </li>
  );
}

const splitInputs = (service: ServiceView): SplitInput[] =>
  service.metrics.map((entry) => (isMissing(entry) ? { metric: entry.metric, unit: entry.unit, missing: true } : { metric: entry.metric, unit: entry.unit, used: entry.used, stale: entry.stale }));

/** La répartition qui a un sens pour ce service : ce qui consomme les crédits Cloudinary, la fiabilité des envois Resend. */
export function splitFor(service: ServiceView): SplitModel | null {
  if (service.service === 'CLOUDINARY') return creditSplit(splitInputs(service));
  if (service.service === 'RESEND') return emailSplit(splitInputs(service));
  return null;
}

/**
 * Carte d'un service : état, une ligne par mesure (valeur, limite, pourcentage, niveau, source et date), la répartition en anneau quand elle existe,
 * lien vers le tableau de bord du fournisseur. L'anneau de chaque mesure avec limite est dans « Consommation actuelle », en haut de la page.
 */
export function ServiceCard({ service, children }: { service: ServiceView; children?: ReactNode }) {
  const titleId = `infra-${service.service.toLowerCase()}`;
  const split = splitFor(service);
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
      {split ? <SplitBlock model={split} /> : null}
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
