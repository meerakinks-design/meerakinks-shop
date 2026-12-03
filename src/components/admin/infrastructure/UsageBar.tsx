import { barPercent, displayPercent, LEVEL_LABELS, type UsageLevel } from '@/lib/monitoring/levels';

/** Classe de badge de chaque niveau. Le niveau est TOUJOURS écrit en toutes lettres à côté : la couleur ne porte jamais seule l'information. */
export const LEVEL_BADGE_CLASS: Record<UsageLevel, string> = {
  NORMAL: 'badge-ok',
  ATTENTION: 'badge-warn',
  WARNING: 'badge-warn',
  CRITICAL: 'badge-danger',
  LIMIT: 'badge-limit',
};

export function LevelBadge({ level }: { level: UsageLevel }) {
  return <span className={`badge ${LEVEL_BADGE_CLASS[level]}`}>{LEVEL_LABELS[level]}</span>;
}

/** Barre de consommation : largeur bornée à 100 %, pourcentage affiché arrondi vers le bas, lue comme un « meter » par les lecteurs d'écran. */
export function UsageBar({ percent, level, label }: { percent: number; level: UsageLevel | null; label: string }) {
  const shown = displayPercent(percent);
  return (
    <div className="usage-bar" data-level={level ?? 'NORMAL'} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, shown)} aria-valuetext={`${shown} % de la limite`}>
      <span style={{ width: `${barPercent(percent)}%` }} />
    </div>
  );
}
