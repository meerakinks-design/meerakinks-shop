// Mise en forme des valeurs de consommation (pur : serveur, navigateur et e-mails).
import type { UsageUnit } from '@/lib/monitoring/metrics';

const INTEGER = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const ONE_DECIMAL = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const TWO_DECIMALS = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

/** Octets en base 1 000 (« 412 Mo », « 1,3 Go »), comme les limites de service-limits.ts. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes >= 1e12) return `${ONE_DECIMAL.format(bytes / 1e12)} To`;
  if (bytes >= 1e9) return `${TWO_DECIMALS.format(bytes / 1e9)} Go`;
  if (bytes >= 1e6) return `${ONE_DECIMAL.format(bytes / 1e6)} Mo`;
  if (bytes >= 1e3) return `${INTEGER.format(bytes / 1e3)} Ko`;
  return `${INTEGER.format(bytes)} o`;
}

/** Version courte pour les graduations d'un axe (une décimale au plus). */
export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes >= 1e9) return `${ONE_DECIMAL.format(bytes / 1e9)} Go`;
  if (bytes >= 1e6) return `${INTEGER.format(bytes / 1e6)} Mo`;
  if (bytes >= 1e3) return `${INTEGER.format(bytes / 1e3)} Ko`;
  return `${INTEGER.format(bytes)} o`;
}

export function formatUsage(value: number, unit: UsageUnit): string {
  if (!Number.isFinite(value)) return '—';
  switch (unit) {
    case 'bytes':
      return formatBytes(value);
    case 'credits':
      return TWO_DECIMALS.format(value);
    case 'hours':
      return `${TWO_DECIMALS.format(value)} h`;
    case 'count':
      return INTEGER.format(value);
  }
}

/** « 412 Mo sur 1 Go ». */
export const formatUsageOfLimit = (used: number, limit: number | null, unit: UsageUnit): string =>
  limit === null ? formatUsage(used, unit) : `${formatUsage(used, unit)} sur ${formatUsage(limit, unit)}`;

/** Arrondit à `digits` décimales sans artefact de virgule flottante. */
export const roundTo = (value: number, digits: number): number => {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

/** Saisie à la française : « 1 234,5 » → 1234.5 ; vide → null (champ ignoré) ; illisible ou négatif → NaN. */
export function parseManualNumber(raw: string): number | null {
  const cleaned = raw.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (cleaned === '') return null;
  const value = Number(cleaned);
  return Number.isFinite(value) && value >= 0 ? value : Number.NaN;
}
