import type { PrismaClient } from '@prisma/client';
import { lastDayKeys, type SeriesPoint } from '@/lib/admin-series';
import type { AuditDetails } from '@/lib/constants/audit';
import { MONITORING_HISTORY_DAYS, MONITORING_REQUEST_TIMEOUT_MS, MONITORING_RETENTION_DAYS, MONITORING_RETRIES, MONITORING_RETRY_WAIT_MS, MONITORING_STALE_AFTER_HOURS } from '@/lib/constants/service-limits';
import { STORE_SETTINGS_ID } from '@/lib/constants/store';
import { getServerEnv } from '@/lib/env';
import { alertDedupeKey, isAlertLevel, levelFor, monthKey, usagePercent, type UsageLevel } from '@/lib/monitoring/levels';
import { limitFor, MANUAL_VERCEL_METRICS, metricDefinition, METRICS, SERVICE_SHORT_LABELS, SERVICES, type ManualVercelMetric, type ServiceKey, type UsageSourceKey, type UsageUnit } from '@/lib/monitoring/metrics';
import { prisma } from '@/server/db';
import { logError, logInfo } from '@/server/logger';
import { auditEntry } from '@/server/services/audit.service';
import { COLLECTORS } from '@/server/services/monitoring';
import type { Collector, CollectorDb, CollectorEnv, ReportState, ServiceReport } from '@/server/services/monitoring/types';

// Surveillance des services (lot 4). Trois entrées :
//  - collectMonitoring : interroge les quatre services (un échec n'empêche jamais les autres), enregistre les relevés, crée les
//    alertes (une fois par seuil, par métrique et par mois) et note le résultat dans le journal d'audit ;
//  - recordManualUsage : une consommation saisie à la main (Vercel quand l'API d'usage n'est pas ouverte) ;
//  - getMonitoringOverview : ce que l'écran /admin/infrastructure affiche (lit la base, jamais un fournisseur).
// Tout accepte un client de base et un `now` : les tests n'ont besoin ni de réseau ni de base.

export type MonitoringClient = Pick<PrismaClient, 'serviceUsageSnapshot' | 'serviceAlert' | 'emailNotification' | 'newsletterDelivery' | 'storeSettings' | 'adminAuditLog' | '$transaction' | '$queryRaw'>;

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
/** Fenêtre lue pour l'écran : l'historique tracé (30 jours) plus une marge pour retrouver le dernier relevé d'une saisie manuelle. */
const OVERVIEW_WINDOW_DAYS = MONITORING_HISTORY_DAYS + 5;
const OVERVIEW_MAX_ROWS = 4000;
const MAX_NOTE_LENGTH = 240;

const isUniqueViolation = (error: unknown): boolean => typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Ce que les collecteurs lisent dans notre base, branché sur Prisma. */
export function createCollectorDb(db: Pick<MonitoringClient, '$queryRaw' | 'emailNotification' | 'newsletterDelivery'>): CollectorDb {
  return {
    async databaseSizeBytes() {
      const rows = await db.$queryRaw<{ size: bigint | number | string }[]>`SELECT pg_database_size(current_database())::bigint AS size`;
      const size = Number(rows[0]?.size);
      if (!Number.isFinite(size)) throw new Error('taille illisible');
      return size;
    },
    // Le quota de Resend est UN SEUL compteur : e-mails de commande (boîte d'envoi) ET envois de la newsletter (lot 2).
    countSentEmails: async (since) =>
      (await db.emailNotification.count({ where: { status: 'SENT', sentAt: { gte: since } } })) + (await db.newsletterDelivery.count({ where: { status: 'SENT', sentAt: { gte: since } } })),
    // Un envoi de newsletter abandonné n'a pas de date de création : sa dernière tentative (nextAttemptAt, posée à l'abandon) en tient lieu.
    countFailedEmails: async (since) =>
      (await db.emailNotification.count({ where: { status: 'FAILED', createdAt: { gte: since } } })) + (await db.newsletterDelivery.count({ where: { status: 'FAILED', nextAttemptAt: { gte: since } } })),
  };
}

// ---------------------------------------------------------------------------
// Alertes
// ---------------------------------------------------------------------------

export interface AlertCandidate {
  service: ServiceKey;
  metric: string;
  used: number;
  limit: number | null;
}

/**
 * Crée l'alerte de chaque métrique qui a atteint un seuil, SI elle n'a pas déjà été envoyée ce mois-ci pour ce niveau. L'alerte
 * (ServiceAlert) et sa ligne d'e-mail (boîte d'envoi, type MONITOR_ALERT) naissent dans la même transaction : les deux, ou aucune.
 * Sans adresse de notification dans les paramètres, rien n'est créé : l'alerte se déclenchera dès qu'une adresse existera, au lieu
 * d'être « consommée » sans e-mail. Renvoie les clés des alertes créées.
 */
export async function createAlerts(candidates: readonly AlertCandidate[], now: Date, db: MonitoringClient = prisma): Promise<string[]> {
  const due = candidates
    .map((candidate) => ({ candidate, level: levelFor(usagePercent(candidate.used, candidate.limit)) }))
    .filter((entry): entry is { candidate: AlertCandidate; level: UsageLevel } => isAlertLevel(entry.level));
  if (due.length === 0) return [];

  const settings = await db.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { notificationEmail: true } });
  const recipient = settings?.notificationEmail?.trim();
  if (!recipient) {
    logInfo('monitoring.no_alert_recipient', { pending: due.length });
    return [];
  }

  const created: string[] = [];
  for (const { candidate, level } of due) {
    const dedupeKey = alertDedupeKey(candidate.service, candidate.metric, level, now);
    try {
      await db.$transaction([
        db.serviceAlert.create({ data: { service: candidate.service, metric: candidate.metric, level, dedupeKey }, select: { id: true } }),
        db.emailNotification.create({ data: { type: 'MONITOR_ALERT', toEmail: recipient, dedupeKey, nextAttemptAt: now }, select: { id: true } }),
      ]);
      created.push(dedupeKey);
    } catch (error) {
      if (isUniqueViolation(error)) continue; // déjà alerté ce mois-ci pour ce niveau
      logError('monitoring.alert_failed', { service: candidate.service, metric: candidate.metric, level }, error);
    }
  }
  return created;
}

// ---------------------------------------------------------------------------
// Collecte
// ---------------------------------------------------------------------------

export type CollectTrigger = 'cron' | 'manual';

export interface CollectOptions {
  trigger: CollectTrigger;
  /** null = tâche planifiée. */
  adminUserId?: string | null;
  now?: Date;
  db?: MonitoringClient;
  env?: CollectorEnv;
  fetchImpl?: typeof fetch;
  collectors?: Partial<Record<ServiceKey, Collector>>;
  sleep?: (ms: number) => Promise<void>;
  /** Envoyer tout de suite les alertes créées (bouton « Actualiser »). La tâche quotidienne, elle, laisse la boîte d'envoi s'en charger juste après. */
  sendNow?: boolean;
  sendAlertNow?: (dedupeKey: string) => Promise<unknown>;
}

export interface CollectSummary {
  collectedAt: Date;
  services: { service: ServiceKey; state: ReportState; message: string | null }[];
  alertsCreated: number;
}

async function runCollector(service: ServiceKey, collector: Collector, context: Parameters<Collector>[0]): Promise<ServiceReport> {
  try {
    return await collector(context);
  } catch (error) {
    // Un collecteur ne doit jamais lever, mais un oubli ne doit jamais empêcher les trois autres de répondre.
    logError('monitoring.collector_failed', { service }, error);
    return { service, state: 'error', readings: [], message: 'Erreur interne pendant la lecture de ce service.' };
  }
}

export async function collectMonitoring(options: CollectOptions): Promise<CollectSummary> {
  const db = options.db ?? prisma;
  const now = options.now ?? new Date();
  const context: Parameters<Collector>[0] = {
    now,
    env: options.env ?? getServerEnv(),
    db: createCollectorDb(db),
    fetchImpl: options.fetchImpl ?? fetch,
    timeoutMs: MONITORING_REQUEST_TIMEOUT_MS,
    retries: MONITORING_RETRIES,
    retryWaitMs: MONITORING_RETRY_WAIT_MS,
    ...(options.sleep ? { sleep: options.sleep } : {}),
  };

  const reports = await Promise.all(SERVICES.map((service) => runCollector(service, options.collectors?.[service] ?? COLLECTORS[service], context)));

  const readings = reports.flatMap((report) => report.readings.map((reading) => ({ service: report.service, ...reading })));
  if (readings.length > 0) {
    try {
      await db.serviceUsageSnapshot.createMany({
        data: readings.map((reading) => ({ service: reading.service, metric: reading.metric, used: reading.used, limit: reading.limit, unit: reading.unit, source: reading.source, takenAt: now })),
      });
    } catch (error) {
      logError('monitoring.snapshot_failed', { rows: readings.length }, error);
    }
  }

  let alertKeys: string[] = [];
  try {
    alertKeys = await createAlerts(readings, now, db);
  } catch (error) {
    logError('monitoring.alerts_failed', {}, error);
  }

  const services = reports.map(({ service, state, message }) => ({ service, state, message }));
  await writeCollectionAudit(db, options, services, alertKeys.length);

  if (options.sendNow) {
    const send = options.sendAlertNow;
    if (send) await Promise.all(alertKeys.map((key) => send(key).catch(() => undefined)));
  }
  logInfo('monitoring.collected', { trigger: options.trigger, states: Object.fromEntries(services.map((entry) => [entry.service.toLowerCase(), entry.state])), alerts: alertKeys.length });
  return { collectedAt: now, services, alertsCreated: alertKeys.length };
}

/** Résultat de la collecte, noté dans le journal d'audit : l'écran y relit l'état de chaque service (aucune donnée personnelle, aucune clé). */
async function writeCollectionAudit(db: MonitoringClient, options: CollectOptions, services: CollectSummary['services'], alerts: number): Promise<void> {
  const details: AuditDetails = { trigger: options.trigger, alerts };
  for (const entry of services) {
    const name = entry.service.toLowerCase();
    details[name] = entry.state;
    if (entry.message) details[`${name}_note`] = entry.message.slice(0, MAX_NOTE_LENGTH);
  }
  try {
    await auditEntry({ action: 'MONITORING_COLLECTED', adminUserId: options.adminUserId ?? null, details }, db);
  } catch (error) {
    logError('monitoring.audit_failed', {}, error);
  }
}

// ---------------------------------------------------------------------------
// Saisie manuelle (Vercel)
// ---------------------------------------------------------------------------

export interface ManualUsageResult {
  metric: ManualVercelMetric;
  used: number;
  limit: number | null;
  level: UsageLevel | null;
  alertsCreated: number;
}

/** Enregistre une consommation lue dans le tableau de bord de Vercel. `value` est dans l'unité de saisie (Go pour le transfert). */
export async function recordManualUsage(
  input: { metric: ManualVercelMetric; value: number },
  admin: { id: string },
  options: { now?: Date; db?: MonitoringClient; sendNow?: boolean; sendAlertNow?: (dedupeKey: string) => Promise<unknown> } = {},
): Promise<ManualUsageResult> {
  const db = options.db ?? prisma;
  const now = options.now ?? new Date();
  const definition = MANUAL_VERCEL_METRICS.find((metric) => metric.key === input.metric);
  const catalogue = metricDefinition('VERCEL', input.metric);
  if (!definition || !catalogue) throw new Error('Métrique inconnue.');

  const used = Math.round(input.value * definition.factor);
  const limit = limitFor('VERCEL', input.metric);
  await db.$transaction([
    db.serviceUsageSnapshot.create({ data: { service: 'VERCEL', metric: input.metric, used, limit, unit: catalogue.unit, source: 'MANUAL', takenAt: now }, select: { id: true } }),
    auditEntry({ action: 'MONITORING_USAGE_RECORDED', adminUserId: admin.id, details: { service: 'VERCEL', metric: input.metric, value: input.value } }, db),
  ]);

  const alerts = await createAlerts([{ service: 'VERCEL', metric: input.metric, used, limit }], now, db);
  if (options.sendNow && options.sendAlertNow) {
    const send = options.sendAlertNow;
    await Promise.all(alerts.map((key) => send(key).catch(() => undefined)));
  }
  return { metric: input.metric, used, limit, level: levelFor(usagePercent(used, limit)), alertsCreated: alerts.length };
}

// ---------------------------------------------------------------------------
// Conservation
// ---------------------------------------------------------------------------

/** Supprime les relevés et alertes de plus de MONITORING_RETENTION_DAYS (aucune donnée personnelle : seulement des compteurs). */
export async function purgeOldMonitoring(now: Date = new Date(), db: Pick<MonitoringClient, 'serviceUsageSnapshot' | 'serviceAlert'> = prisma): Promise<{ snapshots: number; alerts: number }> {
  const cutoff = new Date(now.getTime() - MONITORING_RETENTION_DAYS * DAY_MS);
  const [snapshots, alerts] = await Promise.all([db.serviceUsageSnapshot.deleteMany({ where: { takenAt: { lt: cutoff } } }), db.serviceAlert.deleteMany({ where: { createdAt: { lt: cutoff } } })]);
  return { snapshots: snapshots.count, alerts: alerts.count };
}

// ---------------------------------------------------------------------------
// Lecture pour l'écran /admin/infrastructure
// ---------------------------------------------------------------------------

export interface MetricView {
  metric: string;
  label: string;
  hint: string | null;
  unit: UsageUnit;
  used: number;
  limit: number | null;
  percent: number | null;
  /** null : pas de limite propre à la métrique, ou mesure trop ancienne pour qualifier un niveau. */
  level: UsageLevel | null;
  source: UsageSourceKey;
  takenAt: Date;
  /** Mesure ancienne (la collecte n'a pas tourné) ou saisie d'une période terminée : le chiffre est affiché mais n'est plus qualifié. */
  stale: boolean;
}

export type ServiceViewState = ReportState | 'unknown';

export interface ServiceView {
  service: ServiceKey;
  state: ServiceViewState;
  message: string | null;
  /** Les métriques qui ont un relevé, plus celles qui ont une limite (affichées « pas encore mesuré »). */
  metrics: (MetricView | { metric: string; label: string; unit: UsageUnit; missing: true; limit: number | null })[];
}

export interface HistorySeries {
  key: string;
  label: string;
  unit: 'bytes' | 'count' | 'decimal';
  points: SeriesPoint[];
}

export interface MonitoringOverview {
  generatedAt: Date;
  services: ServiceView[];
  series: HistorySeries[];
  health: { dbLatencyMs: number | null; lastCollectionAt: Date | null; lastCollectionTrigger: string | null; lastDailyJobAt: Date | null };
  /** Métriques à Attention ou plus : résumé affiché en haut de la page. */
  alerts: { service: ServiceKey; label: string; level: UsageLevel; percent: number }[];
}

interface SnapshotRow {
  service: ServiceKey;
  metric: string;
  used: number;
  limit: number | null;
  unit: string;
  source: UsageSourceKey;
  takenAt: Date;
}

const REPORT_STATES: readonly string[] = ['ok', 'partial', 'not_configured', 'error'];
const dayOf = (date: Date): string => date.toISOString().slice(0, 10);

/** Une mesure d'une période terminée (ou trop ancienne) n'est plus qualifiée : la consommation a pu repartir de zéro depuis. */
export function isStaleSnapshot(source: UsageSourceKey, takenAt: Date, now: Date, period: 'day' | 'month' | 'none'): boolean {
  if (source === 'MANUAL' && period === 'day') return dayOf(takenAt) !== dayOf(now);
  if (source === 'MANUAL' && period === 'month') return monthKey(takenAt) !== monthKey(now);
  return now.getTime() - takenAt.getTime() > MONITORING_STALE_AFTER_HOURS * HOUR_MS;
}

const chartUnit = (unit: UsageUnit): HistorySeries['unit'] => (unit === 'bytes' ? 'bytes' : unit === 'count' ? 'count' : 'decimal');

/** Courbe d'une métrique : le dernier relevé de chaque jour ; un jour sans relevé reprend le précédent (ce sont des cumuls). */
export function buildSeries(rows: readonly SnapshotRow[], now: Date): HistorySeries[] {
  const keys = lastDayKeys(now, MONITORING_HISTORY_DAYS);
  const firstKey = keys[0];
  const groups = new Map<string, SnapshotRow[]>();
  for (const row of rows) groups.set(`${row.service}:${row.metric}`, [...(groups.get(`${row.service}:${row.metric}`) ?? []), row]);

  const series: HistorySeries[] = [];
  for (const [key, group] of groups) {
    const [service, metric] = key.split(':') as [ServiceKey, string];
    const definition = metricDefinition(service, metric);
    if (!definition || !firstKey) continue;
    const ordered = [...group].sort((a, b) => a.takenAt.getTime() - b.takenAt.getTime());
    const byDay = new Map<string, number>();
    let carry: number | null = null;
    for (const row of ordered) {
      const day = dayOf(row.takenAt);
      if (day < firstKey) carry = row.used;
      else byDay.set(day, row.used);
    }
    const startIndex = carry !== null ? 0 : keys.findIndex((day) => byDay.has(day));
    if (startIndex === -1) continue;
    const points: SeriesPoint[] = [];
    for (const day of keys.slice(startIndex)) {
      const measured = byDay.get(day);
      if (measured !== undefined) carry = measured;
      points.push({ day, value: carry });
    }
    series.push({ key, label: `${SERVICE_SHORT_LABELS[service]} · ${definition.label}`, unit: chartUnit(definition.unit), points });
  }
  const order = (entry: HistorySeries) => {
    const [service, metric] = entry.key.split(':') as [ServiceKey, string];
    return SERVICES.indexOf(service) * 100 + METRICS[service].findIndex((definition) => definition.key === metric);
  };
  return series.sort((a, b) => order(a) - order(b));
}

function parseCollectionDetails(details: unknown): { states: Partial<Record<ServiceKey, { state: ReportState; note: string | null }>>; trigger: string | null } {
  const states: Partial<Record<ServiceKey, { state: ReportState; note: string | null }>> = {};
  if (!isRecord(details)) return { states, trigger: null };
  for (const service of SERVICES) {
    const name = service.toLowerCase();
    const state = details[name];
    if (typeof state === 'string' && REPORT_STATES.includes(state)) {
      const note = details[`${name}_note`];
      states[service] = { state: state as ReportState, note: typeof note === 'string' && note ? note : null };
    }
  }
  return { states, trigger: typeof details.trigger === 'string' ? details.trigger : null };
}

/** Pas encore de collecte : on sait au moins dire si une clé obligatoire manque. */
function configHint(service: ServiceKey, env: CollectorEnv): { state: ServiceViewState; message: string | null } {
  if (service === 'CLOUDINARY' && (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET)) {
    return { state: 'not_configured', message: 'Les clés Cloudinary ne sont pas toutes renseignées (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).' };
  }
  if (service === 'VERCEL' && !env.VERCEL_TOKEN) return { state: 'not_configured', message: 'Pas de VERCEL_TOKEN : saisis à la main les chiffres du tableau de bord Vercel.' };
  return { state: 'unknown', message: null };
}

export async function getMonitoringOverview(options: { now?: Date; db?: MonitoringClient; env?: CollectorEnv } = {}): Promise<MonitoringOverview> {
  const db = options.db ?? prisma;
  const now = options.now ?? new Date();
  const env = options.env ?? getServerEnv();

  const [rowsDesc, lastCollection, lastDaily, dbLatencyMs] = await Promise.all([
    db.serviceUsageSnapshot.findMany({
      where: { takenAt: { gte: new Date(now.getTime() - OVERVIEW_WINDOW_DAYS * DAY_MS) } },
      orderBy: { takenAt: 'desc' },
      take: OVERVIEW_MAX_ROWS,
      select: { service: true, metric: true, used: true, limit: true, unit: true, source: true, takenAt: true },
    }),
    db.adminAuditLog.findFirst({ where: { action: 'MONITORING_COLLECTED' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true, details: true } }),
    db.adminAuditLog.findFirst({ where: { action: 'DAILY_JOB_RUN' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    // Temps de réponse de la base : un SELECT 1, indépendant de la taille des tables.
    (async () => {
      try {
        const start = Date.now();
        await db.$queryRaw`SELECT 1`;
        return Date.now() - start;
      } catch {
        return null;
      }
    })(),
  ]);

  const rows: SnapshotRow[] = rowsDesc.map((row) => ({ ...row, service: row.service as ServiceKey, source: row.source as UsageSourceKey }));
  const latest = new Map<string, SnapshotRow>();
  for (const row of rows) {
    const key = `${row.service}:${row.metric}`;
    if (!latest.has(key)) latest.set(key, row); // rowsDesc : le premier rencontré est le plus récent
  }

  const collection = parseCollectionDetails(lastCollection?.details);
  const alerts: MonitoringOverview['alerts'] = [];
  const services: ServiceView[] = SERVICES.map((service) => {
    const metrics: ServiceView['metrics'] = [];
    for (const definition of METRICS[service]) {
      const snapshot = latest.get(`${service}:${definition.key}`);
      if (!snapshot) {
        if (definition.limit !== null) metrics.push({ metric: definition.key, label: definition.label, unit: definition.unit, missing: true, limit: definition.limit });
        continue;
      }
      const stale = isStaleSnapshot(snapshot.source, snapshot.takenAt, now, definition.period);
      const percent = usagePercent(snapshot.used, snapshot.limit);
      const level = stale ? null : levelFor(percent);
      metrics.push({ metric: definition.key, label: definition.label, hint: definition.hint ?? null, unit: definition.unit, used: snapshot.used, limit: snapshot.limit, percent, level, source: snapshot.source, takenAt: snapshot.takenAt, stale });
      if (isAlertLevel(level) && percent !== null) alerts.push({ service, label: `${SERVICE_SHORT_LABELS[service]} · ${definition.label}`, level, percent });
    }
    const reported = collection.states[service];
    const fallback = configHint(service, env);
    return { service, state: reported ? reported.state : fallback.state, message: reported ? reported.note : fallback.message, metrics };
  });

  return {
    generatedAt: now,
    services,
    series: buildSeries(rows, now),
    health: { dbLatencyMs, lastCollectionAt: lastCollection?.createdAt ?? null, lastCollectionTrigger: collection.trigger, lastDailyJobAt: lastDaily?.createdAt ?? null },
    alerts,
  };
}

