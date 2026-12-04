import { LEVEL_LABELS, type UsageLevel } from '@/lib/monitoring/levels';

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
