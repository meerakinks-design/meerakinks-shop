import type { ServerEnv } from '@/lib/env';
import type { ServiceKey, UsageSourceKey, UsageUnit } from '@/lib/monitoring/metrics';

/** Un chiffre relevé : ce qui est enregistré dans ServiceUsageSnapshot. */
export interface MetricReading {
  metric: string;
  used: number;
  /** Limite de l'offre ; null = pas de limite propre à cette métrique. */
  limit: number | null;
  unit: UsageUnit;
  source: UsageSourceKey;
}

/**
 * ok : tout ce qui est configuré a répondu · partial : une source a échoué mais on a des chiffres · error : aucun chiffre ·
 * not_configured : une clé manque, rien à lire.
 */
export type ReportState = 'ok' | 'partial' | 'not_configured' | 'error';

export interface ServiceReport {
  service: ServiceKey;
  state: ReportState;
  readings: MetricReading[];
  /** Raison lisible (jamais une clé, un jeton ni une adresse) : affichée sur la carte et enregistrée dans le journal. */
  message: string | null;
}

/** Variables lues par les collecteurs : injectables, donc testables sans toucher à process.env. */
export type CollectorEnv = Pick<
  ServerEnv,
  'NEON_API_KEY' | 'NEON_PROJECT_ID' | 'VERCEL_TOKEN' | 'VERCEL_TEAM_ID' | 'CLOUDINARY_CLOUD_NAME' | 'CLOUDINARY_API_KEY' | 'CLOUDINARY_API_SECRET' | 'RESEND_API_KEY' | 'EMAIL_FROM'
>;

/** Ce que les collecteurs lisent dans NOTRE base (tout le reste vient des fournisseurs). */
export interface CollectorDb {
  /** Taille de la base : `pg_database_size(current_database())`. */
  databaseSizeBytes(): Promise<number>;
  /** E-mails de la boîte d'envoi réellement envoyés depuis `since` (inclus). */
  countSentEmails(since: Date): Promise<number>;
  /** E-mails de la boîte d'envoi abandonnés (FAILED) créés depuis `since` (inclus). */
  countFailedEmails(since: Date): Promise<number>;
}

export interface CollectContext {
  now: Date;
  env: CollectorEnv;
  db: CollectorDb;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  retries: number;
  retryWaitMs: number;
  /** Attente entre deux tentatives : injectable pour que les tests n'attendent pas. */
  sleep?: (ms: number) => Promise<void>;
}

export type Collector = (context: CollectContext) => Promise<ServiceReport>;
