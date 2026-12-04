// Catalogue des métriques surveillées : une seule source pour les libellés (cartes, courbes, e-mails d'alerte), les unités et les
// limites (lues dans constants/service-limits.ts). Pur : utilisable côté serveur et dans le navigateur.
import { CLOUDINARY_LIMITS, NEON_LIMITS, RESEND_LIMITS, SERVICE_DASHBOARD_URLS, VERCEL_LIMITS } from '@/lib/constants/service-limits';

export const SERVICES = ['NEON', 'CLOUDINARY', 'VERCEL', 'RESEND'] as const;
export type ServiceKey = (typeof SERVICES)[number];

export const USAGE_SOURCES = ['API', 'DATABASE', 'LOCAL_COUNT', 'MANUAL'] as const;
export type UsageSourceKey = (typeof USAGE_SOURCES)[number];

export type UsageUnit = 'bytes' | 'count' | 'credits' | 'hours';

/** Quand la consommation repart de zéro : chaque jour (Resend), chaque mois, ou jamais (taille de la base). */
export type UsagePeriod = 'day' | 'month' | 'none';

export const SERVICE_LABELS: Record<ServiceKey, string> = {
  NEON: 'Neon (base de données)',
  CLOUDINARY: 'Cloudinary (photos et vidéos)',
  VERCEL: 'Vercel (hébergement)',
  RESEND: 'Resend (e-mails)',
};

/** Nom court (e-mails, objets, titres de courbes). */
export const SERVICE_SHORT_LABELS: Record<ServiceKey, string> = { NEON: 'Neon', CLOUDINARY: 'Cloudinary', VERCEL: 'Vercel', RESEND: 'Resend' };

/** Étiquette « d'où vient le chiffre » : on doit toujours savoir s'il est mesuré, compté ou saisi. */
export const SOURCE_LABELS: Record<UsageSourceKey, string> = { API: 'API', DATABASE: 'Base', LOCAL_COUNT: 'Comptage', MANUAL: 'Saisie' };

export const SOURCE_DESCRIPTIONS: Record<UsageSourceKey, string> = {
  API: 'Mesuré chez le fournisseur',
  DATABASE: 'Mesuré dans notre base de données',
  LOCAL_COUNT: 'Compté dans notre base de données',
  MANUAL: 'Saisi à la main',
};

export interface MetricDefinition {
  key: string;
  label: string;
  unit: UsageUnit;
  period: UsagePeriod;
  /** Limite de l'offre gratuite ; null = pas de limite propre à cette métrique (elle compte dans un total, ou sert d'information). */
  limit: number | null;
  /** Précision affichée sous la valeur (ce que mesure exactement le chiffre). */
  hint?: string;
}

export const METRICS: Record<ServiceKey, readonly MetricDefinition[]> = {
  NEON: [
    { key: 'storage_bytes', label: 'Taille de la base', unit: 'bytes', period: 'none', limit: NEON_LIMITS.storage_bytes, hint: 'Taille réelle de la base de données (mesurée par la base elle-même).' },
    { key: 'compute_cu_hours', label: 'Heures de calcul', unit: 'hours', period: 'month', limit: NEON_LIMITS.compute_cu_hours, hint: 'Temps de calcul de la période en cours (secondes de calcul ÷ 3 600). À recouper avec la console Neon.' },
    { key: 'transfer_bytes', label: 'Transfert de données', unit: 'bytes', period: 'month', limit: NEON_LIMITS.transfer_bytes, hint: 'Données sorties de Neon pendant la période en cours.' },
  ],
  CLOUDINARY: [
    { key: 'credits', label: 'Crédits utilisés', unit: 'credits', period: 'month', limit: CLOUDINARY_LIMITS.credits, hint: '1 crédit = 1 000 transformations, ou 1 Go de stockage, ou 1 Go de bande passante.' },
    { key: 'storage_bytes', label: 'Stockage', unit: 'bytes', period: 'none', limit: null, hint: 'Compte dans les crédits.' },
    { key: 'bandwidth_bytes', label: 'Bande passante', unit: 'bytes', period: 'month', limit: null, hint: 'Compte dans les crédits.' },
    { key: 'transformations', label: 'Transformations', unit: 'count', period: 'month', limit: null, hint: 'Compte dans les crédits.' },
  ],
  VERCEL: [
    { key: 'fast_data_transfer_bytes', label: 'Transfert de données', unit: 'bytes', period: 'month', limit: VERCEL_LIMITS.fast_data_transfer_bytes },
    { key: 'cdn_requests', label: 'Requêtes CDN', unit: 'count', period: 'month', limit: VERCEL_LIMITS.cdn_requests },
    { key: 'function_invocations', label: 'Appels de fonctions', unit: 'count', period: 'month', limit: VERCEL_LIMITS.function_invocations },
  ],
  RESEND: [
    { key: 'emails_day', label: 'E-mails envoyés aujourd’hui', unit: 'count', period: 'day', limit: RESEND_LIMITS.emails_day, hint: 'Jour UTC (remise à zéro à minuit, heure d’Abidjan). Les e-mails de la boîte d’envoi et les envois de la newsletter sont comptés ; les messages du formulaire de contact et les e-mails de confirmation d’inscription (envoi direct) ne le sont pas.' },
    { key: 'emails_month', label: 'E-mails envoyés ce mois-ci', unit: 'count', period: 'month', limit: RESEND_LIMITS.emails_month, hint: 'Mois civil. Même périmètre que le compteur du jour.' },
    { key: 'emails_failed_month', label: 'E-mails abandonnés ce mois-ci', unit: 'count', period: 'month', limit: null, hint: 'E-mails que le serveur a renoncé à envoyer après plusieurs tentatives.' },
  ],
};

export function metricDefinition(service: ServiceKey, metric: string): MetricDefinition | null {
  return METRICS[service].find((definition) => definition.key === metric) ?? null;
}

/** Limite de l'offre pour une métrique (null si elle n'en a pas). */
export const limitFor = (service: ServiceKey, metric: string): number | null => metricDefinition(service, metric)?.limit ?? null;

export const isServiceKey = (value: unknown): value is ServiceKey => typeof value === 'string' && (SERVICES as readonly string[]).includes(value);

export const dashboardUrlFor = (service: ServiceKey): string => SERVICE_DASHBOARD_URLS[service];

/**
 * Métriques de Vercel saisissables à la main (l'API d'usage n'est pas toujours ouverte sur l'offre Hobby). `factor` : la valeur
 * tapée est multipliée par ce facteur pour obtenir l'unité stockée (le transfert se lit en Go dans le tableau de bord de Vercel).
 */
export const MANUAL_VERCEL_METRICS = [
  { key: 'fast_data_transfer_bytes', label: 'Transfert de données (Go)', inputUnit: 'Go', factor: 1_000_000_000, max: 100_000 },
  { key: 'cdn_requests', label: 'Requêtes CDN', inputUnit: 'requêtes', factor: 1, max: 1_000_000_000 },
  { key: 'function_invocations', label: 'Appels de fonctions', inputUnit: 'appels', factor: 1, max: 1_000_000_000 },
] as const;
export type ManualVercelMetric = (typeof MANUAL_VERCEL_METRICS)[number]['key'];
