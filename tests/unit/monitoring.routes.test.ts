import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/server/http';

const { requireOwnerApi, consumeRateLimit, collectMonitoring, recordManualUsage, sendMonitorAlertNow, runDailyJob } = vi.hoisted(() => ({
  requireOwnerApi: vi.fn(),
  consumeRateLimit: vi.fn(),
  collectMonitoring: vi.fn(),
  recordManualUsage: vi.fn(),
  sendMonitorAlertNow: vi.fn(),
  runDailyJob: vi.fn(),
}));
vi.mock('@/server/auth/guards', () => ({ requireOwnerApi }));
vi.mock('@/server/services/rate-limit', () => ({ consumeRateLimit }));
vi.mock('@/server/services/monitoring.service', () => ({ collectMonitoring, recordManualUsage }));
vi.mock('@/server/services/notifications.service', () => ({ sendMonitorAlertNow }));
vi.mock('@/server/services/daily-job.service', () => ({ runDailyJob }));
vi.mock('@/server/logger', () => ({ logInfo: vi.fn(), logError: vi.fn() }));

const refreshRoute = await import('@/app/api/v1/admin/monitoring/refresh/route');
const usageRoute = await import('@/app/api/v1/admin/monitoring/usage/route');

type Json = { ok: boolean; data?: any; error?: { code: string; message: string; fields?: Record<string, string[]> } };
const json = async (response: Response) => (await response.json()) as Json;
const post = (handler: (request: Request, context: undefined) => Promise<Response>, path: string, body: unknown = {}, headers: Record<string, string> = {}) =>
  handler(new Request(`http://localhost${path}`, { method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost', ...headers }, body: JSON.stringify(body) }), undefined);
const refresh = (headers: Record<string, string> = {}) => post(refreshRoute.POST, '/api/v1/admin/monitoring/refresh', {}, headers);
const usage = (body: unknown, headers: Record<string, string> = {}) => post(usageRoute.POST, '/api/v1/admin/monitoring/usage', body, headers);

const COLLECTED = new Date('2026-12-01T10:00:00.000Z');

beforeEach(() => {
  vi.clearAllMocks();
  requireOwnerApi.mockResolvedValue({ id: 'admin_1', name: 'Awa', email: 'a@b.ci', role: 'OWNER' });
  consumeRateLimit.mockResolvedValue({ allowed: true, count: 1, retryAfterSeconds: 60 });
  collectMonitoring.mockResolvedValue({ collectedAt: COLLECTED, services: [{ service: 'NEON', state: 'ok', message: null }], alertsCreated: 1 });
  recordManualUsage.mockResolvedValue({ metric: 'cdn_requests', used: 800_000, limit: 1_000_000, level: 'ATTENTION', alertsCreated: 1 });
});

describe('POST /api/v1/admin/monitoring/refresh', () => {
  it('lance une collecte manuelle, envoie les alertes tout de suite et répond avec l’état de chaque service', async () => {
    const response = await refresh();
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ ok: true, data: { collectedAt: '2026-12-01T10:00:00.000Z', services: [{ service: 'NEON', state: 'ok', message: null }], alertsCreated: 1 } });
    expect(collectMonitoring).toHaveBeenCalledWith({ trigger: 'manual', adminUserId: 'admin_1', sendNow: true, sendAlertNow: sendMonitorAlertNow });
  });

  it('une seule collecte par minute, pour tous les comptes', async () => {
    await refresh();
    expect(consumeRateLimit).toHaveBeenCalledWith('monitoring:refresh', 1, 60);
  });

  it('429 quand une actualisation vient d’avoir lieu : aucun fournisseur n’est interrogé', async () => {
    consumeRateLimit.mockResolvedValue({ allowed: false, count: 2, retryAfterSeconds: 42 });
    const response = await refresh();
    expect(response.status).toBe(429);
    const body = await json(response);
    expect(body.error?.code).toBe('RATE_LIMITED');
    expect(body.error?.message).toContain('42 secondes');
    expect(response.headers.get('Retry-After')).toBe('42');
    expect(collectMonitoring).not.toHaveBeenCalled();
  });

  it('401 sans session et 403 hors propriétaire : ni collecte, ni jeton de limite consommé', async () => {
    requireOwnerApi.mockRejectedValue(new HttpError(401, 'UNAUTHENTICATED', 'Connexion requise.'));
    expect((await refresh()).status).toBe(401);
    requireOwnerApi.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Action réservée au compte propriétaire.'));
    expect((await refresh()).status).toBe(403);
    expect(consumeRateLimit).not.toHaveBeenCalled();
    expect(collectMonitoring).not.toHaveBeenCalled();
  });

  it('403 pour une requête venue d’un autre site, avant toute vérification de session', async () => {
    const response = await refresh({ origin: 'https://site-pirate.example' });
    expect(response.status).toBe(403);
    expect((await json(response)).error?.code).toBe('INVALID_ORIGIN');
    expect(requireOwnerApi).not.toHaveBeenCalled();
    expect(collectMonitoring).not.toHaveBeenCalled();
  });

  it('une panne inattendue ne montre aucun détail technique', async () => {
    collectMonitoring.mockRejectedValue(new Error('clé-secrète dans la trace'));
    const response = await refresh();
    expect(response.status).toBe(500);
    expect(JSON.stringify(await json(response))).not.toContain('clé-secrète');
  });
});

describe('POST /api/v1/admin/monitoring/usage', () => {
  it('enregistre la saisie au nom du compte propriétaire et répond sans donnée inutile', async () => {
    const response = await usage({ metric: 'cdn_requests', value: 800000 });
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ ok: true, data: { metric: 'cdn_requests', level: 'ATTENTION', alertsCreated: 1 } });
    expect(recordManualUsage).toHaveBeenCalledWith({ metric: 'cdn_requests', value: 800000 }, expect.objectContaining({ id: 'admin_1' }), { sendNow: true, sendAlertNow: sendMonitorAlertNow });
  });

  it('422 avec le champ en cause pour une saisie invalide : rien n’est enregistré', async () => {
    for (const body of [{ metric: 'cdn_requests', value: -1 }, { metric: 'cpu', value: 1 }, { metric: 'cdn_requests', value: 'beaucoup' }, { metric: 'fast_data_transfer_bytes', value: 9_999_999 }, {}]) {
      const response = await usage(body);
      expect(response.status).toBe(422);
      expect((await json(response)).error?.code).toBe('VALIDATION_ERROR');
    }
    expect(recordManualUsage).not.toHaveBeenCalled();
  });

  it('401 sans session, 403 hors propriétaire, 403 inter-sites', async () => {
    requireOwnerApi.mockRejectedValue(new HttpError(401, 'UNAUTHENTICATED', 'Connexion requise.'));
    expect((await usage({ metric: 'cdn_requests', value: 1 })).status).toBe(401);
    requireOwnerApi.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Action réservée au compte propriétaire.'));
    expect((await usage({ metric: 'cdn_requests', value: 1 })).status).toBe(403);
    requireOwnerApi.mockResolvedValue({ id: 'admin_1', role: 'OWNER' });
    expect((await usage({ metric: 'cdn_requests', value: 1 }, { origin: 'https://site-pirate.example' })).status).toBe(403);
    expect(recordManualUsage).not.toHaveBeenCalled();
  });
});

describe('GET /api/cron/daily', () => {
  const SECRET = 'un-secret-de-cron-bien-long-1234';
  const SUMMARY = { ranAt: COLLECTED.toISOString(), steps: { monitoring: { status: 'ok', detail: 'x' }, emails: { status: 'ok', detail: 'y' }, retention: { status: 'ok', detail: 'z' } } };

  async function loadGet(secret: string | undefined) {
    vi.resetModules();
    vi.stubEnv('DATABASE_URL', 'postgresql://u:p@localhost:5432/db');
    vi.stubEnv('CRON_SECRET', secret ?? '');
    return (await import('@/app/api/cron/daily/route')).GET;
  }
  const request = (authorization?: string) => new Request('http://localhost/api/cron/daily', { method: 'GET', headers: authorization === undefined ? {} : { authorization } });

  beforeEach(() => runDailyJob.mockResolvedValue(SUMMARY));
  afterEach(() => vi.unstubAllEnvs());

  it('lance la tâche quotidienne avec le secret de Vercel Cron et renvoie le bilan de chaque étape', async () => {
    const get = await loadGet(SECRET);
    const response = await get(request(`Bearer ${SECRET}`), undefined);
    expect(response.status).toBe(200);
    expect(await json(response)).toMatchObject({ ok: true, data: SUMMARY });
    expect(runDailyJob).toHaveBeenCalledTimes(1);
  });

  it('401 sans le bon secret : rien n’est lancé', async () => {
    const get = await loadGet(SECRET);
    for (const header of [undefined, '', 'Bearer mauvais-secret', `Bearer ${SECRET}x`, SECRET, `Basic ${SECRET}`]) {
      expect((await get(request(header), undefined)).status).toBe(401);
    }
    expect(runDailyJob).not.toHaveBeenCalled();
  });

  it('FERMÉE (503) tant que CRON_SECRET n’est pas configuré', async () => {
    const get = await loadGet(undefined);
    expect((await get(request('Bearer '), undefined)).status).toBe(503);
    expect(runDailyJob).not.toHaveBeenCalled();
  });
});
