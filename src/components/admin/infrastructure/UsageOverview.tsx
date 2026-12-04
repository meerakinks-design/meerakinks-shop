import { gaugeModel, levelLegend, type GaugeModel } from '@/lib/monitoring/donut';
import { SERVICE_SHORT_LABELS, type ServiceKey } from '@/lib/monitoring/metrics';
import type { ServiceView } from '@/server/services/monitoring.service';
import { LevelBadge } from '@/components/admin/infrastructure/UsageBar';
import { UsageDonut } from '@/components/admin/infrastructure/UsageDonut';

type MetricEntry = ServiceView['metrics'][number];

/** Les mesures qui ont une limite : ce sont elles qui ont une jauge (une mesure sans limite n'a pas de « pourcentage de quoi »). */
const hasLimit = (entry: MetricEntry): boolean => ('missing' in entry ? entry.limit !== null : entry.percent !== null);

export interface GaugeEntry {
  service: ServiceKey;
  key: string;
  label: string;
  model: GaugeModel;
}

export function gaugeEntries(services: readonly ServiceView[]): GaugeEntry[] {
  return services.flatMap((service) =>
    service.metrics.filter(hasLimit).map((entry) => ({ service: service.service, key: `${service.service}-${entry.metric}`, label: entry.label, model: gaugeModel(entry) })),
  );
}

function GaugeTile({ entry }: { entry: GaugeEntry }) {
  const { model } = entry;
  const measured = model.state !== 'missing';
  return (
    <li className="gauge-tile" data-state={model.state} data-level={model.level ?? 'NONE'}>
      <p className="gauge-service">{SERVICE_SHORT_LABELS[entry.service]}</p>
      <UsageDonut
        segments={model.segments}
        center={model.center}
        summary={model.summary}
        role={measured ? 'meter' : 'img'}
        value={model.percent ?? 0}
        valueText={`${model.percent ?? 0} % de la limite`}
      />
      <p className="gauge-label">{entry.label}</p>
      {measured ? (
        <p className="gauge-figures">
          <strong>{model.used}</strong>
          {model.limit ? <span> sur {model.limit}</span> : null}
        </p>
      ) : (
        <p className="gauge-figures">Pas encore de mesure</p>
      )}
      {model.level ? <LevelBadge level={model.level} /> : model.state === 'stale' ? <span className="usage-chip usage-chip-stale">Mesure ancienne</span> : null}
    </li>
  );
}

/**
 * « Consommation actuelle » : un anneau par mesure qui a une limite, pour voir d'un coup d'œil où l'on en est. Deux colonnes sur téléphone,
 * trois sur tablette, une seule ligne sur grand écran (selon la largeur de la carte, pas de l'écran : le menu latéral en prend une part).
 * Le détail (source de la mesure, date, explication) est dans la carte de chaque service, plus bas.
 */
export function UsageOverview({ services }: { services: readonly ServiceView[] }) {
  const entries = gaugeEntries(services);
  if (entries.length === 0) return null;
  return (
    <section className="card infra-overview" aria-labelledby="infra-overview-title">
      <div className="infra-overview-head">
        <h2 id="infra-overview-title">Consommation actuelle</h2>
        <p className="help-text">Part de la limite de l’offre gratuite déjà utilisée, service par service.</p>
      </div>
      <ul className="gauge-grid plain-list">
        {entries.map((entry) => (
          <GaugeTile key={entry.key} entry={entry} />
        ))}
      </ul>
      <ul className="gauge-legend plain-list" aria-label="Seuils">
        {levelLegend().map((item) => (
          <li key={item.level}>
            <span className="swatch" style={{ background: item.color }} aria-hidden="true" />
            <span>
              {item.label} <span className="gauge-legend-from">{item.from === 0 ? 'sous 70 %' : `dès ${item.from} %`}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
