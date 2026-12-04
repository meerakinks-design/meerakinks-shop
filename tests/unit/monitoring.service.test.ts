import { describe, expect, it, vi } from 'vitest';
import { buildSeries, collectMonitoring, createAlerts, createCollectorDb, getMonitoringOverview, isStaleSnapshot, purgeOldMonitoring, recordManualUsage, type MonitoringClient } from '@/server/services/monitoring.service';
import type { Collector, CollectorEnv, MetricReading, ServiceReport } from '@/server/services/monitoring/types';

const NOW = new Date('2026-12-01T10:00:00Z');
const DAY = 24 * 3600 * 1000;
const NO_ENV = { NEON_API_KEY: undefined, NEON_PROJECT_ID: undefined, VERCEL_TOKEN: undefined, VERCEL_TEAM_ID: undefined, CLOUDINARY_CLOUD_NAME: undefined, CLOUDINARY_API_KEY: undefined, CLOUDINARY_API_SECRET: undefined, RESEND_API_KEY: undefined, EMAIL_FROM: undefined } as CollectorEnv;

interface Row { [key: string]: any }

/**
 * Base simulée : reproduit ce dont le service dépend (unicité de dedupeKey, transaction tout-ou-rien, lecture dans une fenêtre).
 * Les requêtes Prisma sont « paresseuses » (elles ne s'exécutent qu'à l'`await`) : `$transaction([a, b])` les exécute dans l'ordre
 * et annule tout si l'une échoue, comme la vraie.
 */
function makeDb(options: { notificationEmail?: string | null; failEmailCreate?: boolean } = {}) {
  const state = { snapshots: [] as Row[], alerts: [] as Row[], emails: [] as Row[], audits: [] as Row[] };
  const lazy = <T,>(run: () => Promise<T>): PromiseLike<T> => ({ then: (resolve, reject) => run().then(resolve, reject) });
  const uniqueError = () => Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
  const notificationEmail = options.notificationEmail === undefined ? 'vendeuse@exemple.ci' : options.notificationEmail;

  const db = {
    serviceUsageSnapshot: {
      createMany: vi.fn(async ({ data }: { data: Row[] }) => { state.snapshots.push(...data); return { count: data.length }; }),
      create: vi.fn(({ data }: { data: Row }) => lazy(async () => { state.snapshots.push(data); return { id: `snap_${state.snapshots.length}` }; })),
      findMany: vi.fn(async ({ where, take }: { where: { takenAt: { gte: Date } }; take?: number }) =>
        state.snapshots.filter((row) => row.takenAt >= where.takenAt.gte).sort((a, b) => b.takenAt.getTime() - a.takenAt.getTime()).slice(0, take ?? 1e9)),
      deleteMany: vi.fn(async () => ({ count: 7 })),
    },
    serviceAlert: {
      create: vi.fn(({ data }: { data: Row }) => lazy(async () => {
        if (state.alerts.some((row) => row.dedupeKey === data.dedupeKey)) throw uniqueError();
        state.alerts.push(data);
        return { id: `alert_${state.alerts.length}` };
      })),
      deleteMany: vi.fn(async () => ({ count: 3 })),
    },
    emailNotification: {
      create: vi.fn(({ data }: { data: Row }) => lazy(async () => {
        if (options.failEmailCreate) throw new Error('boîte d’envoi indisponible');
        if (state.emails.some((row) => row.dedupeKey === data.dedupeKey)) throw uniqueError();
        state.emails.push(data);
        return { id: `mail_${state.emails.length}` };
      })),
    },
    storeSettings: { findUnique: vi.fn(async () => ({ notificationEmail })) },
    adminAuditLog: {
      create: vi.fn(({ data }: { data: Row }) => lazy(async () => { state.audits.push({ ...data, createdAt: NOW }); return { id: `audit_${state.audits.length}` }; })),
      findFirst: vi.fn(async ({ where }: { where: { action: string } }) => [...state.audits].reverse().find((row) => row.action === where.action) ?? null),
    },
    $transaction: vi.fn(async (operations: PromiseLike<unknown>[]) => {
      const backup = { snapshots: [...state.snapshots], alerts: [...state.alerts], emails: [...state.emails], audits: [...state.audits] };
      try {
        const results: unknown[] = [];
        for (const operation of operations) results.push(await operation);
        return results;
      } catch (error) {
        Object.assign(state, backup);
        throw error;
      }
    }),
    $queryRaw: vi.fn(async () => [{ size: 123_456_789n }]),
  };
  return { db: db as unknown as MonitoringClient, state, mocks: db };
}

const reading = (metric: string, used: number, limit: number | null, source: MetricReading['source'] = 'LOCAL_COUNT', unit: MetricReading['unit'] = 'count'): MetricReading => ({ metric, used, limit, unit, source });
const report = (service: ServiceReport['service'], readings: MetricReading[], state: ServiceReport['state'] = 'ok', message: string | null = null): ServiceReport => ({ service, state, readings, message });
const stub = (service: ServiceReport['service'], readings: MetricReading[], state: ServiceReport['state'] = 'ok', message: string | null = null): Collector => async () => report(service, readings, state, message);

const quiet = (resendUsed = 10): Partial<Record<ServiceReport['service'], Collector>> => ({
  NEON: stub('NEON', [reading('storage_bytes', 100_000_000, 1_000_000_000, 'DATABASE', 'bytes')]),
  CLOUDINARY: stub('CLOUDINARY', [reading('credits', 3, 25, 'API', 'credits')]),
  VERCEL: stub('VERCEL', [], 'not_configured', 'Pas de VERCEL_TOKEN.'),
  RESEND: stub('RESEND', [reading('emails_day', resendUsed, 100)]),
});

const collect = (db: MonitoringClient, collectors: Partial<Record<ServiceReport['service'], Collector>>, extra: Record<string, unknown> = {}) =>
  collectMonitoring({ trigger: 'cron', now: NOW, db, env: NO_ENV, collectors, ...extra });

describe('collectMonitoring', () => {
  it('enregistre les relevés de chaque service avec la date de la collecte et tient le journal', async () => {
    const { db, state } = makeDb();
    const summary = await collect(db, quiet());
    expect(summary.collectedAt).toEqual(NOW);
    expect(summary.services.map((entry) => `${entry.service}:${entry.state}`)).toEqual(['NEON:ok', 'CLOUDINARY:ok', 'VERCEL:not_configured', 'RESEND:ok']);
    expect(state.snapshots).toHaveLength(3);
    expect(state.snapshots.every((row) => row.takenAt === NOW)).toBe(true);
    expect(state.snapshots[0]).toEqual({ service: 'NEON', metric: 'storage_bytes', used: 100_000_000, limit: 1_000_000_000, unit: 'bytes', source: 'DATABASE', takenAt: NOW });
    expect(state.audits).toHaveLength(1);
    expect(state.audits[0]).toMatchObject({ action: 'MONITORING_COLLECTED', adminUserId: null, details: { trigger: 'cron', alerts: 0, neon: 'ok', vercel: 'not_configured', vercel_note: 'Pas de VERCEL_TOKEN.' } });
  });

  it('un déclenchement manuel garde l’identifiant du compte dans le journal', async () => {
    const { db, state } = makeDb();
    await collect(db, quiet(), { trigger: 'manual', adminUserId: 'admin_1' });
    expect(state.audits[0]).toMatchObject({ adminUserId: 'admin_1', details: { trigger: 'manual' } });
  });

  it('un service qui plante n’empêche jamais les autres : erreur générique, rien d’interne ne fuit', async () => {
    const { db, state } = makeDb();
    const collectors = { ...quiet(), CLOUDINARY: async () => { throw new Error('clé-secrète-dans-la-stack'); } } as Record<string, Collector>;
    const summary = await collect(db, collectors);
    const cloudinary = summary.services.find((entry) => entry.service === 'CLOUDINARY');
    expect(cloudinary?.state).toBe('error');
    expect(cloudinary?.message).not.toContain('clé-secrète');
    expect(summary.services.filter((entry) => entry.state === 'ok')).toHaveLength(2);
    expect(state.snapshots.map((row) => row.service).sort()).toEqual(['NEON', 'RESEND']);
    expect(JSON.stringify(state.audits)).not.toContain('clé-secrète');
  });

  it('ne casse pas si l’enregistrement des relevés échoue', async () => {
    const { db, mocks } = makeDb();
    mocks.serviceUsageSnapshot.createMany.mockRejectedValue(new Error('base indisponible'));
    const summary = await collect(db, quiet());
    expect(summary.services).toHaveLength(4);
  });

  it('collecte sans relevé : pas d’écriture de relevés, le journal est tenu quand même', async () => {
    const { db, state, mocks } = makeDb();
    await collect(db, { NEON: stub('NEON', [], 'error', 'x'), CLOUDINARY: stub('CLOUDINARY', [], 'error', 'x'), VERCEL: stub('VERCEL', [], 'error', 'x'), RESEND: stub('RESEND', [], 'error', 'x') });
    expect(mocks.serviceUsageSnapshot.createMany).not.toHaveBeenCalled();
    expect(state.audits).toHaveLength(1);
  });
});

describe('alertes de seuil', () => {
  it('rien en dessous de 70 %', async () => {
    const { db, state } = makeDb();
    const summary = await collect(db, quiet(69));
    expect(summary.alertsCreated).toBe(0);
    expect(state.alerts).toHaveLength(0);
    expect(state.emails).toHaveLength(0);
  });

  it('à 70 % : une alerte ET sa ligne d’e-mail (type MONITOR_ALERT, même clé), envoyées à l’adresse de notification', async () => {
    const { db, state } = makeDb();
    const summary = await collect(db, quiet(70));
    expect(summary.alertsCreated).toBe(1);
    expect(state.alerts).toEqual([{ service: 'RESEND', metric: 'emails_day', level: 'ATTENTION', dedupeKey: 'monitor:RESEND:emails_day:ATTENTION:2026-12' }]);
    expect(state.emails).toEqual([{ type: 'MONITOR_ALERT', toEmail: 'vendeuse@exemple.ci', dedupeKey: 'monitor:RESEND:emails_day:ATTENTION:2026-12', nextAttemptAt: NOW }]);
    expect(state.audits[0]?.details).toMatchObject({ alerts: 1 });
  });

  it('une seule alerte par niveau, par mesure et par mois, même si la collecte repasse dix fois', async () => {
    const { db, state } = makeDb();
    for (let i = 0; i < 10; i += 1) await collect(db, quiet(82));
    expect(state.alerts).toHaveLength(1);
    expect(state.emails).toHaveLength(1);
  });

  it('le mois suivant, la même situation prévient de nouveau', async () => {
    const { db, state } = makeDb();
    await collect(db, quiet(82), { now: new Date('2026-12-30T06:00:00Z') });
    await collect(db, quiet(82), { now: new Date('2027-01-02T06:00:00Z') });
    expect(state.alerts.map((row) => row.dedupeKey)).toEqual(['monitor:RESEND:emails_day:ATTENTION:2026-12', 'monitor:RESEND:emails_day:ATTENTION:2027-01']);
  });

  it('chaque niveau franchi prévient une fois', async () => {
    const { db, state } = makeDb();
    for (const used of [70, 85, 95, 100]) await collect(db, quiet(used));
    expect(state.alerts.map((row) => row.level)).toEqual(['ATTENTION', 'WARNING', 'CRITICAL', 'LIMIT']);
  });

  it('un saut de 60 % à 97 % ne produit qu’une alerte, au niveau atteint', async () => {
    const { db, state } = makeDb();
    await collect(db, quiet(60));
    await collect(db, quiet(97));
    expect(state.alerts.map((row) => row.level)).toEqual(['CRITICAL']);
  });

  it('une mesure sans limite ne déclenche jamais d’alerte', async () => {
    const { db, state } = makeDb();
    await collect(db, { ...quiet(), CLOUDINARY: stub('CLOUDINARY', [reading('storage_bytes', 9e12, null, 'API', 'bytes')]) });
    expect(state.alerts).toHaveLength(0);
  });

  it('sans adresse de notification : rien n’est « consommé », l’alerte partira dès qu’une adresse existera', async () => {
    const { db, state } = makeDb({ notificationEmail: null });
    expect((await collect(db, quiet(90))).alertsCreated).toBe(0);
    expect(state.alerts).toHaveLength(0);
    const withAddress = makeDb({ notificationEmail: '  ' });
    expect((await collect(withAddress.db, quiet(90))).alertsCreated).toBe(0);
  });

  it('tout ou rien : si la ligne d’e-mail ne peut pas être créée, l’alerte n’est pas enregistrée non plus (elle sera retentée)', async () => {
    const { db, state } = makeDb({ failEmailCreate: true });
    const summary = await collect(db, quiet(90));
    expect(summary.alertsCreated).toBe(0);
    expect(state.alerts).toHaveLength(0);
    expect(state.emails).toHaveLength(0);
  });

  it('envoie tout de suite les alertes créées seulement si on le demande (bouton Actualiser)', async () => {
    const sendAlertNow = vi.fn(async () => null);
    const a = makeDb();
    await collect(a.db, quiet(90), { sendNow: true, sendAlertNow });
    expect(sendAlertNow).toHaveBeenCalledTimes(1);
    expect(sendAlertNow).toHaveBeenCalledWith('monitor:RESEND:emails_day:WARNING:2026-12');
    const notNow = vi.fn(async () => null);
    const b = makeDb();
    await collect(b.db, quiet(90), { sendAlertNow: notNow });
    expect(notNow).not.toHaveBeenCalled();
  });

  it('un échec de l’envoi immédiat ne fait pas échouer la collecte', async () => {
    const { db } = makeDb();
    const summary = await collect(db, quiet(90), { sendNow: true, sendAlertNow: async () => { throw new Error('Resend en panne'); } });
    expect(summary.alertsCreated).toBe(1);
  });

  it('createAlerts ne fait rien (et ne lit pas les paramètres) quand aucune mesure n’atteint un seuil', async () => {
    const { db, mocks } = makeDb();
    expect(await createAlerts([{ service: 'NEON', metric: 'storage_bytes', used: 1, limit: 100 }], NOW, db)).toEqual([]);
    expect(mocks.storeSettings.findUnique).not.toHaveBeenCalled();
  });
});

describe('recordManualUsage (Vercel)', () => {
  it('enregistre la saisie en octets, datée, avec la source « Saisie », et la journalise', async () => {
    const { db, state } = makeDb();
    const result = await recordManualUsage({ metric: 'fast_data_transfer_bytes', value: 12.5 }, { id: 'admin_1' }, { now: NOW, db });
    expect(state.snapshots).toEqual([{ service: 'VERCEL', metric: 'fast_data_transfer_bytes', used: 12_500_000_000, limit: 100_000_000_000, unit: 'bytes', source: 'MANUAL', takenAt: NOW }]);
    expect(state.audits[0]).toMatchObject({ action: 'MONITORING_USAGE_RECORDED', adminUserId: 'admin_1', details: { service: 'VERCEL', metric: 'fast_data_transfer_bytes', value: 12.5 } });
    expect(result).toMatchObject({ used: 12_500_000_000, level: 'NORMAL', alertsCreated: 0 });
  });

  it('une saisie à 80 Go (80 %) déclenche l’alerte Attention', async () => {
    const { db, state } = makeDb();
    const sendAlertNow = vi.fn(async () => null);
    const result = await recordManualUsage({ metric: 'fast_data_transfer_bytes', value: 80 }, { id: 'admin_1' }, { now: NOW, db, sendNow: true, sendAlertNow });
    expect(result.level).toBe('ATTENTION');
    expect(result.alertsCreated).toBe(1);
    expect(state.alerts[0]?.dedupeKey).toBe('monitor:VERCEL:fast_data_transfer_bytes:ATTENTION:2026-12');
    expect(sendAlertNow).toHaveBeenCalledTimes(1);
  });

  it('les requêtes et appels se saisissent tels quels', async () => {
    const { db, state } = makeDb();
    await recordManualUsage({ metric: 'cdn_requests', value: 950_000 }, { id: 'a' }, { now: NOW, db });
    expect(state.snapshots[0]).toMatchObject({ used: 950_000, limit: 1_000_000, unit: 'count' });
    expect(state.alerts[0]?.level).toBe('CRITICAL');
  });

  it('refuse une mesure inconnue', async () => {
    const { db } = makeDb();
    await expect(recordManualUsage({ metric: 'inconnue' as never, value: 1 }, { id: 'a' }, { now: NOW, db })).rejects.toThrow();
  });
});

describe('purgeOldMonitoring', () => {
  it('supprime relevés et alertes de plus de 400 jours', async () => {
    const { db, mocks } = makeDb();
    const result = await purgeOldMonitoring(NOW, db);
    expect(result).toEqual({ snapshots: 7, alerts: 3 });
    const cutoff = new Date(NOW.getTime() - 400 * DAY);
    expect(mocks.serviceUsageSnapshot.deleteMany).toHaveBeenCalledWith({ where: { takenAt: { lt: cutoff } } });
    expect(mocks.serviceAlert.deleteMany).toHaveBeenCalledWith({ where: { createdAt: { lt: cutoff } } });
  });
});

describe('isStaleSnapshot', () => {
  it('une saisie manuelle d’un mois terminé est ancienne : la consommation a pu repartir de zéro', () => {
    expect(isStaleSnapshot('MANUAL', new Date('2026-11-30T23:00:00Z'), NOW, 'month')).toBe(true);
    expect(isStaleSnapshot('MANUAL', new Date('2026-12-01T00:00:00Z'), NOW, 'month')).toBe(false);
  });
  it('une saisie manuelle d’un jour passé est ancienne pour une mesure du jour', () => {
    expect(isStaleSnapshot('MANUAL', new Date('2026-11-30T23:00:00Z'), NOW, 'day')).toBe(true);
  });
  it('une mesure automatique est ancienne au-delà de 48 h', () => {
    expect(isStaleSnapshot('API', new Date(NOW.getTime() - 47 * 3600 * 1000), NOW, 'month')).toBe(false);
    expect(isStaleSnapshot('API', new Date(NOW.getTime() - 49 * 3600 * 1000), NOW, 'month')).toBe(true);
  });
});

describe('buildSeries', () => {
  const snap = (service: any, metric: string, used: number, iso: string) => ({ service, metric, used, limit: null, unit: 'count', source: 'LOCAL_COUNT' as const, takenAt: new Date(iso) });

  it('garde le dernier relevé de chaque jour, reprend la valeur d’un jour sans relevé, et commence à la première mesure', () => {
    const series = buildSeries(
      [snap('RESEND', 'emails_month', 5, '2026-11-28T06:00:00Z'), snap('RESEND', 'emails_month', 9, '2026-11-28T18:00:00Z'), snap('RESEND', 'emails_month', 20, '2026-11-30T06:00:00Z')],
      NOW,
    );
    expect(series).toHaveLength(1);
    const points = series[0]!.points;
    expect(points[0]).toEqual({ day: '2026-11-28', value: 9 });
    expect(points.map((point) => point.value)).toEqual([9, 9, 20, 20]);
    expect(points[points.length - 1]?.day).toBe('2026-12-01');
    expect(series[0]).toMatchObject({ key: 'RESEND:emails_month', label: 'Resend · E-mails envoyés ce mois-ci', unit: 'count' });
  });

  it('reprend la dernière valeur connue d’avant la fenêtre', () => {
    const series = buildSeries([snap('NEON', 'storage_bytes', 5, '2026-10-20T06:00:00Z')], NOW);
    expect(series[0]?.points).toHaveLength(30);
    expect(series[0]?.points.every((point) => point.value === 5)).toBe(true);
    expect(series[0]?.unit).toBe('bytes');
  });

  it('range les courbes dans l’ordre des services, ignore les mesures inconnues', () => {
    const series = buildSeries([snap('RESEND', 'emails_day', 1, '2026-12-01T01:00:00Z'), snap('NEON', 'storage_bytes', 1, '2026-12-01T01:00:00Z'), snap('NEON', 'inconnue', 1, '2026-12-01T01:00:00Z')], NOW);
    expect(series.map((entry) => entry.key)).toEqual(['NEON:storage_bytes', 'RESEND:emails_day']);
    expect(series[0]?.unit).toBe('bytes');
  });
});

describe('getMonitoringOverview', () => {
  async function seeded() {
    const made = makeDb();
    await collect(made.db, { ...quiet(82), VERCEL: stub('VERCEL', [], 'error', 'API Vercel : Clé refusée.') }, { now: new Date('2026-12-01T06:00:00Z') });
    made.state.audits.push({ action: 'DAILY_JOB_RUN', adminUserId: null, details: {}, createdAt: new Date('2026-12-01T06:00:05Z') });
    return made;
  }

  it('relit l’état de chaque service et le dernier passage de la tâche dans le journal', async () => {
    const { db } = await seeded();
    const overview = await getMonitoringOverview({ now: NOW, db, env: NO_ENV });
    const byService = Object.fromEntries(overview.services.map((service) => [service.service, service]));
    expect(byService.NEON?.state).toBe('ok');
    expect(byService.VERCEL).toMatchObject({ state: 'error', message: 'API Vercel : Clé refusée.' });
    expect(overview.health.lastCollectionTrigger).toBe('cron');
    expect(overview.health.lastDailyJobAt).toEqual(new Date('2026-12-01T06:00:05Z'));
    expect(overview.health.dbLatencyMs).not.toBeNull();
  });

  it('calcule pourcentage et niveau, et résume ce qui dépasse 70 %', async () => {
    const { db } = await seeded();
    const overview = await getMonitoringOverview({ now: NOW, db, env: NO_ENV });
    const resend = overview.services.find((service) => service.service === 'RESEND');
    const day = resend?.metrics.find((metric) => metric.metric === 'emails_day');
    expect(day).toMatchObject({ used: 82, limit: 100, percent: 82, level: 'ATTENTION', source: 'LOCAL_COUNT', stale: false });
    expect(overview.alerts).toEqual([{ service: 'RESEND', label: 'Resend · E-mails envoyés aujourd’hui', level: 'ATTENTION', percent: 82 }]);
  });

  it('une mesure qui a une limite mais pas encore de relevé s’affiche « pas encore mesuré »', async () => {
    const { db } = await seeded();
    const overview = await getMonitoringOverview({ now: NOW, db, env: NO_ENV });
    const vercel = overview.services.find((service) => service.service === 'VERCEL');
    expect(vercel?.metrics).toHaveLength(3);
    expect(vercel?.metrics.every((metric) => 'missing' in metric)).toBe(true);
  });

  it('une saisie manuelle du mois dernier est affichée mais plus qualifiée (aucun niveau, aucune alerte)', async () => {
    const { db, state } = makeDb();
    state.snapshots.push({ service: 'VERCEL', metric: 'cdn_requests', used: 990_000, limit: 1_000_000, unit: 'count', source: 'MANUAL', takenAt: new Date('2026-11-29T12:00:00Z') });
    const overview = await getMonitoringOverview({ now: NOW, db, env: NO_ENV });
    const cdn = overview.services.find((service) => service.service === 'VERCEL')?.metrics.find((metric) => metric.metric === 'cdn_requests');
    expect(cdn).toMatchObject({ stale: true, level: null });
    expect(overview.alerts).toEqual([]);
  });

  it('avant toute collecte : état « non configuré » quand une clé obligatoire manque, sinon « pas encore mesuré »', async () => {
    const { db } = makeDb();
    const overview = await getMonitoringOverview({ now: NOW, db, env: NO_ENV });
    const states = Object.fromEntries(overview.services.map((service) => [service.service, service.state]));
    expect(states).toEqual({ NEON: 'unknown', CLOUDINARY: 'not_configured', VERCEL: 'not_configured', RESEND: 'unknown' });
    expect(overview.health.lastCollectionAt).toBeNull();
    expect(overview.health.lastDailyJobAt).toBeNull();
    expect(overview.series).toEqual([]);
  });

  it('base injoignable pour le test de latence : la page s’affiche quand même', async () => {
    const { db, mocks } = makeDb();
    mocks.$queryRaw.mockRejectedValue(new Error('down'));
    const overview = await getMonitoringOverview({ now: NOW, db, env: NO_ENV });
    expect(overview.health.dbLatencyMs).toBeNull();
  });
});

describe('createCollectorDb — le quota d’e-mails de Resend est UN SEUL compteur (commandes + newsletter)', () => {
  const since = new Date('2026-12-05T00:00:00Z');
  const makeDb = () => {
    const emailNotification = { count: vi.fn(async (args: { where: { status: string } }) => (args.where.status === 'SENT' ? 12 : 1)) };
    const newsletterDelivery = { count: vi.fn(async (args: { where: { status: string } }) => (args.where.status === 'SENT' ? 30 : 4)) };
    return { db: { $queryRaw: vi.fn(), emailNotification, newsletterDelivery } as never, emailNotification, newsletterDelivery };
  };

  it('additionne les e-mails de la boîte d’envoi et les envois de la newsletter depuis le début du jour', async () => {
    const { db, emailNotification, newsletterDelivery } = makeDb();
    expect(await createCollectorDb(db).countSentEmails(since)).toBe(42);
    expect(emailNotification.count).toHaveBeenCalledWith({ where: { status: 'SENT', sentAt: { gte: since } } });
    expect(newsletterDelivery.count).toHaveBeenCalledWith({ where: { status: 'SENT', sentAt: { gte: since } } });
  });

  it('les échecs comptent aussi les envois de newsletter abandonnés (leur dernière tentative tient lieu de date)', async () => {
    const { db, newsletterDelivery } = makeDb();
    expect(await createCollectorDb(db).countFailedEmails(since)).toBe(5);
    expect(newsletterDelivery.count).toHaveBeenCalledWith({ where: { status: 'FAILED', nextAttemptAt: { gte: since } } });
  });
});
