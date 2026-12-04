import { shareText, type SplitModel } from '@/lib/monitoring/donut';
import { UsageDonut } from '@/components/admin/infrastructure/UsageDonut';

/**
 * Répartition d'un total en parts (ce qui consomme les crédits Cloudinary, e-mails envoyés ou abandonnés) : un anneau et sa légende.
 * La légende donne toujours les valeurs : l'anneau seul ne suffirait pas (couleurs, écran tactile sans survol).
 */
export function SplitBlock({ model }: { model: SplitModel }) {
  return (
    <div className="split">
      <h3 className="split-title">{model.title}</h3>
      <div className="split-body">
        <UsageDonut tone="split" tooltip segments={model.segments} center={model.centerValue} caption={model.centerLabel} summary={model.summary} />
        <ul className="split-legend plain-list">
          {model.segments.map((segment) => (
            <li key={segment.key}>
              <span className="swatch" style={{ background: segment.color }} aria-hidden="true" />
              <span className="split-name">{segment.label}</span>
              <span className="split-share">{shareText(segment.share)}</span>
              <span className="split-value">{segment.shown}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="help-text split-note">{model.note}</p>
    </div>
  );
}
