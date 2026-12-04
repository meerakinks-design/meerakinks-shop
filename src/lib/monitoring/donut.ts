// Données des diagrammes circulaires de la page Infrastructure (pur : testé sans navigateur, ni base, ni réseau).
//
// Deux sortes de diagrammes :
//  - la JAUGE d'une mesure qui a une limite : un anneau « utilisé / reste », coloré selon le niveau (Normal, Attention…) ;
//  - la RÉPARTITION d'un total en parts (ce qui consomme les crédits Cloudinary, e-mails envoyés / abandonnés).
// La couleur ne porte jamais seule l'information : le niveau, le pourcentage et les valeurs sont toujours écrits à côté.
import { USAGE_THRESHOLDS } from '@/lib/constants/service-limits';
import { formatUsage, formatUsageOfLimit } from '@/lib/monitoring/format';
import { displayPercent, LEVEL_LABELS, USAGE_LEVELS, type UsageLevel } from '@/lib/monitoring/levels';
import type { UsageUnit } from '@/lib/monitoring/metrics';

/** Couleur de l'anneau selon le niveau. Chaque teinte fait au moins 3:1 contre le fond des cartes (#fffbf4), seuil WCAG des éléments graphiques. */
export const DONUT_LEVEL_COLORS: Record<UsageLevel, string> = {
  NORMAL: '#5d7d33',
  ATTENTION: '#b8860b',
  WARNING: '#d9631a',
  CRITICAL: '#b13e19',
  LIMIT: '#8e2b0d',
};
/** Partie « restante » de l'anneau. */
export const DONUT_TRACK_COLOR = '#ecd8c3';
/** Mesure ancienne : le chiffre est montré mais n'est plus qualifié, l'anneau devient neutre. */
export const DONUT_NEUTRAL_COLOR = '#9a7a66';

export interface DonutSegment {
  key: string;
  label: string;
  /** Poids du segment dans l'anneau (unité propre au diagramme). */
  value: number;
  color: string;
  /** Valeur lisible (« 412 Mo », « ≈ 0,8 crédit », « 1 204 e-mails »). */
  shown: string;
  /** Part du total, en % (0 à 100). */
  share: number;
}

// ---------------------------------------------------------------------------------------------------------------
// Anneau statique (rendu serveur, avant que Recharts prenne le relais dans le navigateur)
// ---------------------------------------------------------------------------------------------------------------
//
// Recharts calcule ses arcs avec sin/cos : Node et le navigateur n'arrondissent pas toujours le dernier chiffre pareil, et React signale alors
// une différence d'hydratation (sans conséquence visible, mais bruyante en développement). Le HTML du serveur contient donc un anneau tracé sans
// trigonométrie (cercles et tirets : mêmes nombres partout), aux mêmes dimensions que celui de Recharts, qui le remplace une fois la page chargée.

/** Côté du dessin, en unités du viewBox. */
export const RING_BOX = 160;
/** Rayons intérieur et extérieur de l'anneau : 76 % et 98 % du rayon pour une jauge, 68 % et 98 % pour une répartition (mêmes valeurs que Recharts). */
export const RING_RADII = { gauge: { inner: 60.8, outer: 78.4 }, split: { inner: 54.4, outer: 78.4 } } as const;
export type RingTone = keyof typeof RING_RADII;
/** Espace entre deux parts d'une répartition, en degrés (paddingAngle de Recharts). */
export const SPLIT_GAP_DEGREES = 2;

export interface RingArc {
  key: string;
  color: string;
  /** Tiret du cercle (longueur tracée, longueur vide), sur un cercle de longueur 100 (pathLength). */
  dasharray: string;
  dashoffset: number;
}

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

/** Les arcs de l'anneau, du haut vers la droite (sens des aiguilles d'une montre) ; une part nulle n'a pas d'arc. */
export function ringArcs(segments: readonly Pick<DonutSegment, 'key' | 'value' | 'color'>[], tone: RingTone): { radius: number; width: number; arcs: RingArc[] } {
  const { inner, outer } = RING_RADII[tone];
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  const gap = tone === 'split' && segments.filter((segment) => segment.value > 0).length > 1 ? (SPLIT_GAP_DEGREES / 360) * 100 : 0;
  const arcs: RingArc[] = [];
  let start = 0;
  if (total > 0) {
    for (const segment of segments) {
      const share = (Math.max(0, segment.value) / total) * 100;
      const drawn = Math.max(0, share - gap);
      if (drawn > 0) arcs.push({ key: segment.key, color: segment.color, dasharray: `${round3(drawn)} ${round3(100 - drawn)}`, dashoffset: round3(-(start + gap / 2)) || 0 });
      start += share;
    }
  }
  return { radius: round3((inner + outer) / 2), width: round3(outer - inner), arcs };
}

// ---------------------------------------------------------------------------------------------------------------
// Jauge d'une mesure avec limite
// ---------------------------------------------------------------------------------------------------------------

export interface MeasuredGaugeInput {
  label: string;
  unit: UsageUnit;
  used: number;
  limit: number | null;
  percent: number | null;
  level: UsageLevel | null;
  stale: boolean;
}
export interface MissingGaugeInput {
  label: string;
  unit: UsageUnit;
  missing: true;
  limit: number | null;
}

export type GaugeState = 'measured' | 'stale' | 'missing';

export interface GaugeModel {
  state: GaugeState;
  /** Part remplie de l'anneau, de 0 à 100 (au moins 1 dès qu'il y a de la consommation, pour qu'elle se voie ; jamais plus de 100). */
  fill: number;
  /** Pourcentage affiché (arrondi vers le bas) ; null sans mesure. */
  percent: number | null;
  /** Texte au centre de l'anneau : « 41 % » (arrondi vers le bas, comme partout) ou « — ». */
  center: string;
  color: string;
  /** null : mesure ancienne ou absente (pas de niveau). */
  level: UsageLevel | null;
  /** « 412 Mo » et « 1 Go » ; null sans mesure. */
  used: string | null;
  limit: string | null;
  /** Phrase lue par les lecteurs d'écran. */
  summary: string;
  segments: DonutSegment[];
}

const isMissingInput = (input: MeasuredGaugeInput | MissingGaugeInput): input is MissingGaugeInput => 'missing' in input;

export function gaugeModel(input: MeasuredGaugeInput | MissingGaugeInput): GaugeModel {
  if (isMissingInput(input) || input.percent === null) {
    const limit = input.limit === null ? null : formatUsage(input.limit, input.unit);
    return {
      state: 'missing',
      fill: 0,
      percent: null,
      center: '—',
      color: DONUT_NEUTRAL_COLOR,
      level: null,
      used: null,
      limit,
      summary: `${input.label} : pas encore de mesure.`,
      segments: [{ key: 'rest', label: 'Reste', value: 100, color: DONUT_TRACK_COLOR, shown: limit ?? '—', share: 100 }],
    };
  }

  const shown = displayPercent(input.percent);
  const fill = input.percent <= 0 ? 0 : Math.min(100, Math.max(1, input.percent));
  const stale = input.stale || input.level === null;
  const level = stale ? null : input.level;
  const color = level ? DONUT_LEVEL_COLORS[level] : DONUT_NEUTRAL_COLOR;
  const used = formatUsage(input.used, input.unit);
  const limit = input.limit === null ? null : formatUsage(input.limit, input.unit);
  const verdict = stale ? 'mesure ancienne, niveau non qualifié' : `niveau ${LEVEL_LABELS[level as UsageLevel]}`;
  return {
    state: stale ? 'stale' : 'measured',
    fill,
    percent: shown,
    center: `${shown} %`,
    color,
    level,
    used,
    limit,
    summary: `${input.label} : ${formatUsageOfLimit(input.used, input.limit, input.unit)}, ${shown} % de la limite, ${verdict}.`,
    segments: [
      { key: 'used', label: 'Utilisé', value: fill, color, shown: used, share: fill },
      { key: 'rest', label: 'Reste', value: 100 - fill, color: DONUT_TRACK_COLOR, shown: limit ?? '—', share: 100 - fill },
    ],
  };
}

/** Légende des seuils : du niveau le plus bas au plus haut, avec le pourcentage à partir duquel il s'applique. */
export function levelLegend(): { level: UsageLevel; label: string; from: number; color: string }[] {
  const from: Record<UsageLevel, number> = { NORMAL: 0, ATTENTION: USAGE_THRESHOLDS.ATTENTION, WARNING: USAGE_THRESHOLDS.WARNING, CRITICAL: USAGE_THRESHOLDS.CRITICAL, LIMIT: USAGE_THRESHOLDS.LIMIT };
  return USAGE_LEVELS.map((level) => ({ level, label: LEVEL_LABELS[level], from: from[level], color: DONUT_LEVEL_COLORS[level] }));
}

// ---------------------------------------------------------------------------------------------------------------
// Répartitions
// ---------------------------------------------------------------------------------------------------------------

/** Part d'un total, arrondie vers le bas comme les autres pourcentages de la page ; « < 1 % » plutôt que « 0 % » tant qu'il reste une trace. */
export function shareText(share: number): string {
  if (!Number.isFinite(share) || share <= 0) return '0 %';
  if (share < 1) return '< 1 %';
  return `${displayPercent(share)} %`;
}

/** Ce qu'il faut d'une mesure pour la répartir : sa clé, sa valeur et son âge. Les entrées « pas encore mesuré » n'ont pas de `used`. */
export type SplitInput = { metric: string; unit: UsageUnit; used?: number; stale?: boolean; missing?: true };

export interface SplitModel {
  title: string;
  /** Mise en garde (estimation, périmètre). */
  note: string;
  centerValue: string;
  centerLabel: string;
  segments: DonutSegment[];
  summary: string;
}

const NUMBER = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const TWO_DECIMALS = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

const find = (entries: readonly SplitInput[], metric: string): { used: number; stale: boolean } | null => {
  const entry = entries.find((candidate) => candidate.metric === metric);
  if (!entry || entry.missing || typeof entry.used !== 'number' || !Number.isFinite(entry.used)) return null;
  return { used: Math.max(0, entry.used), stale: entry.stale === true };
};

const toSegments = (parts: readonly { key: string; label: string; color: string; weight: number; shown: (weight: number) => string }[]): DonutSegment[] => {
  const total = parts.reduce((sum, part) => sum + part.weight, 0);
  return parts.map((part) => ({ key: part.key, label: part.label, value: part.weight, color: part.color, shown: part.shown(part.weight), share: total > 0 ? (part.weight / total) * 100 : 0 }));
};

/** Parts des crédits Cloudinary : 1 crédit = 1 Go de stockage = 1 Go de bande passante = 1 000 transformations (octets en base 1 000, comme les limites). */
export const CLOUDINARY_SPLIT_COLORS = { storage: '#7f3f20', bandwidth: '#d95525', transformations: '#f2b590' } as const;

export function creditSplit(entries: readonly SplitInput[]): SplitModel | null {
  const storage = find(entries, 'storage_bytes');
  const bandwidth = find(entries, 'bandwidth_bytes');
  const transformations = find(entries, 'transformations');
  if (!storage || !bandwidth || !transformations) return null;
  if (storage.stale || bandwidth.stale || transformations.stale) return null; // des chiffres de dates différentes ne se répartissent pas
  const credit = (weight: number) => `≈ ${TWO_DECIMALS.format(weight)} crédit${weight >= 2 ? 's' : ''}`;
  const parts = [
    { key: 'storage', label: 'Stockage', color: CLOUDINARY_SPLIT_COLORS.storage, weight: storage.used / 1e9, shown: credit },
    { key: 'bandwidth', label: 'Bande passante', color: CLOUDINARY_SPLIT_COLORS.bandwidth, weight: bandwidth.used / 1e9, shown: credit },
    { key: 'transformations', label: 'Transformations', color: CLOUDINARY_SPLIT_COLORS.transformations, weight: transformations.used / 1000, shown: credit },
  ];
  const total = parts.reduce((sum, part) => sum + part.weight, 0);
  if (total <= 0) return null;
  const segments = toSegments(parts);
  return {
    title: 'Ce qui consomme les crédits',
    note: 'Estimation d’après 1 crédit = 1 Go de stockage, 1 Go de bande passante ou 1 000 transformations. Le chiffre officiel est « Crédits utilisés », ci-dessus.',
    centerValue: `≈ ${TWO_DECIMALS.format(total)}`,
    centerLabel: total >= 2 ? 'crédits' : 'crédit',
    segments,
    summary: `Répartition estimée des crédits : ${segments.map((segment) => `${segment.label} ${shareText(segment.share)}`).join(', ')}.`,
  };
}

/** Fiabilité des envois du mois : envoyés (boîte d'envoi) et abandonnés après plusieurs tentatives. Les deux doivent être mesurés et récents. */
export const EMAIL_SPLIT_COLORS = { sent: '#5d7d33', failed: '#b13e19' } as const;

export function emailSplit(entries: readonly SplitInput[]): SplitModel | null {
  const sent = find(entries, 'emails_month');
  const failed = find(entries, 'emails_failed_month');
  if (!sent || !failed || sent.stale || failed.stale) return null;
  const total = sent.used + failed.used;
  if (total <= 0) return null;
  const count = (weight: number) => `${NUMBER.format(weight)} e-mail${weight >= 2 ? 's' : ''}`;
  const segments = toSegments([
    { key: 'sent', label: 'Envoyés', color: EMAIL_SPLIT_COLORS.sent, weight: sent.used, shown: count },
    { key: 'failed', label: 'Abandonnés', color: EMAIL_SPLIT_COLORS.failed, weight: failed.used, shown: count },
  ]);
  // Arrondi vers le bas : « 100 % » n'apparaît jamais tant qu'un seul e-mail a été abandonné.
  const rate = displayPercent((sent.used / total) * 100);
  return {
    title: 'Fiabilité des envois ce mois-ci',
    note: 'Un e-mail est « abandonné » quand le serveur y renonce après plusieurs tentatives. Les messages du formulaire de contact (envoi direct) ne sont pas comptés.',
    centerValue: `${rate} %`,
    centerLabel: 'réussite',
    segments,
    summary: `Envois du mois : ${count(sent.used)} envoyés, ${count(failed.used)} abandonnés, ${rate} % de réussite.`,
  };
}
