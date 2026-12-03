// Niveaux de consommation et clés d'alerte (pur, testé sans base ni réseau).
//
//   0–69 %  Normal          surveillance
//   70–84 % Attention       badge jaune + e-mail
//   85–94 % Avertissement   préparer l'optimisation
//   95–99 % Critique        intervention prioritaire
//   ≥ 100 % Limite atteinte plan d'action
//
// Le niveau se calcule sur le pourcentage EXACT, et l'affichage arrondit vers le BAS : 69,9 % reste « Normal » et s'affiche 69 %,
// 99,9 % reste « Critique » et s'affiche 99 % ; « 100 % » n'apparaît jamais avant la limite.
import { USAGE_THRESHOLDS } from '@/lib/constants/service-limits';
import { isServiceKey, type ServiceKey } from '@/lib/monitoring/metrics';

export const USAGE_LEVELS = ['NORMAL', 'ATTENTION', 'WARNING', 'CRITICAL', 'LIMIT'] as const;
export type UsageLevel = (typeof USAGE_LEVELS)[number];

export const LEVEL_LABELS: Record<UsageLevel, string> = {
  NORMAL: 'Normal',
  ATTENTION: 'Attention',
  WARNING: 'Avertissement',
  CRITICAL: 'Critique',
  LIMIT: 'Limite atteinte',
};

/** Ce qu'il faut faire à chaque niveau (repris dans l'e-mail d'alerte). */
export const LEVEL_ADVICE: Record<UsageLevel, string> = {
  NORMAL: 'Rien à faire : on surveille.',
  ATTENTION: 'Pas d’urgence, mais la consommation monte : garde un œil dessus ces prochains jours.',
  WARNING: 'Prépare une optimisation (alléger ce qui consomme, ou prévoir de changer d’offre) avant d’atteindre la limite.',
  CRITICAL: 'Intervention prioritaire : la limite est toute proche, agis aujourd’hui.',
  LIMIT: 'La limite est atteinte : certaines fonctions du site peuvent s’arrêter. Applique ton plan d’action maintenant (alléger ou changer d’offre).',
};

/** Niveau à partir duquel une alerte e-mail est envoyée. */
export const ALERT_MIN_LEVEL: UsageLevel = 'ATTENTION';

/** Consommation en % de la limite ; null quand la métrique n'a pas de limite (ou une limite inutilisable). */
export function usagePercent(used: number, limit: number | null | undefined): number | null {
  if (limit === null || limit === undefined || !Number.isFinite(limit) || limit <= 0) return null;
  if (!Number.isFinite(used) || used <= 0) return 0;
  return (used / limit) * 100;
}

/** Niveau d'un pourcentage ; null quand il n'y a pas de pourcentage (pas de limite : pas de niveau). */
export function levelFor(percent: number | null): UsageLevel | null {
  if (percent === null || Number.isNaN(percent)) return null;
  if (percent >= USAGE_THRESHOLDS.LIMIT) return 'LIMIT';
  if (percent >= USAGE_THRESHOLDS.CRITICAL) return 'CRITICAL';
  if (percent >= USAGE_THRESHOLDS.WARNING) return 'WARNING';
  if (percent >= USAGE_THRESHOLDS.ATTENTION) return 'ATTENTION';
  return 'NORMAL';
}

/** Pourcentage affiché : arrondi vers le bas (voir l'en-tête). */
export const displayPercent = (percent: number): number => Math.floor(percent + 1e-9);

/** Largeur de la barre, bornée à 0–100. */
export const barPercent = (percent: number): number => Math.min(100, Math.max(0, percent));

const levelRank = (level: UsageLevel): number => USAGE_LEVELS.indexOf(level);
export const isAlertLevel = (level: UsageLevel | null): level is UsageLevel => level !== null && levelRank(level) >= levelRank(ALERT_MIN_LEVEL);

/** Le plus élevé des deux niveaux (les valeurs nulles sont ignorées). */
export function highestLevel(a: UsageLevel | null, b: UsageLevel | null): UsageLevel | null {
  if (a === null) return b;
  if (b === null) return a;
  return levelRank(a) >= levelRank(b) ? a : b;
}

/** « 2026-12 » : mois civil UTC (Abidjan est en UTC toute l'année). */
export const monthKey = (date: Date): string => date.toISOString().slice(0, 7);

/** Clé d'unicité d'une alerte : UNE fois par seuil, par métrique et par mois. */
export const alertDedupeKey = (service: ServiceKey, metric: string, level: UsageLevel, now: Date): string => `monitor:${service}:${metric}:${level}:${monthKey(now)}`;

export interface ParsedAlertKey {
  service: ServiceKey;
  metric: string;
  level: UsageLevel;
  month: string;
}

/** Relit une clé d'alerte (l'e-mail d'alerte retrouve ainsi le service, la métrique et le niveau). null si la clé n'a pas la forme attendue. */
export function parseAlertDedupeKey(key: string): ParsedAlertKey | null {
  const parts = key.split(':');
  if (parts.length !== 5 || parts[0] !== 'monitor') return null;
  const [, service, metric, level, month] = parts as [string, string, string, string, string];
  if (!isServiceKey(service) || !metric || !(USAGE_LEVELS as readonly string[]).includes(level) || !/^\d{4}-\d{2}$/.test(month)) return null;
  return { service, metric, level: level as UsageLevel, month };
}
