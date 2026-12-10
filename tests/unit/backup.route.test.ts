import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { runBackup, requireOwnerApi, consumeRateLimit, recordAudit } = vi.hoisted(() => ({
  runBackup: vi.fn(),
  requireOwnerApi: vi.fn(),
  consumeRateLimit: vi.fn(),
  recordAudit: vi.fn(),
}));
vi.mock('@/server/services/backup.service', () => ({ runBackup }));
vi.mock('@/server/auth/guards', () => ({ requireOwnerApi }));
vi.mock('@/server/services/rate-limit', () => ({ consumeRateLimit }));
vi.mock('@/server/services/audit.service', () => ({ recordAudit }));
vi.mock('@/server/logger', () => ({ logInfo: vi.fn(), logError: vi.fn() }));

const SECRET = 'un-secret-de-cron-bien-long-1234';
const OUTCOME = { id: 'run_1', status: 'OK', errorCode: null, bytes: 4096, emailsSent: 2, recipients: 2, counts: { Customer: 12 } };

async function loadCron(secret: string | undefined) {
  vi.resetModules();
  vi.stubEnv('DATABASE_URL', 'postgresql://u:p@localhost:5432/db');
  vi.stubEnv('CRON_SECRET', secret ?? '');
  return (await import('@/app/api/cron/backup/route')).GET;
}
const cronRequest = (authorization?: string) => new Request('http://localhost/api/cron/backup', { method: 'GET', headers: authorization === undefined ? {} : { authorization } });

beforeEach(() => {
  vi.clearAllMocks();
  runBackup.mockResolvedValue(OUTCOME);
  requireOwnerApi.mockResolvedValue({ id: 'admin_1', role: 'OWNER' });
  consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  recordAudit.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe('GET /api/cron/backup', () => {
  it('lance la sauvegarde automatique avec le secret, et ne renvoie que l’état et des compteurs', async () => {
    const get = await loadCron(SECRET);
    const response = await get(cronRequest(`Bearer ${SECRET}`), undefined);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, data: { status: 'OK', errorCode: null, bytes: 4096, emailsSent: 2 } });
    expect(runBackup).toHaveBeenCalledWith({ trigger: 'CRON' });
  });

  it('refuse sans secret ou avec un mauvais secret, et reste fermée (503) si CRON_SECRET n’est pas configuré', async () => {
    const get = await loadCron(SECRET);
    expect((await get(cronRequest(), undefined)).status).toBe(401);
    expect((await get(cronRequest('Bearer mauvais-secret-mauvais-secret'), undefined)).status).toBe(401);
    expect(runBackup).not.toHaveBeenCalled();
    const closed = await loadCron(undefined);
    expect((await closed(cronRequest(`Bearer ${SECRET}`), undefined)).status).toBe(503);
    expect(runBackup).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/admin/backup', () => {
  const post = async (headers: Record<string, string> = {}) => {
    const { POST } = await import('@/app/api/v1/admin/backup/route');
    return POST(new Request('http://localhost/api/v1/admin/backup', { method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost', ...headers }, body: '{}' }), undefined);
  };

  it('lance une sauvegarde à la main (propriétaire), la journalise sans contenu et répond avec l’état', async () => {
    const response = await post();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, data: { status: 'OK', errorCode: null, bytes: 4096, emailsSent: 2, recipients: 2 } });
    expect(runBackup).toHaveBeenCalledWith({ trigger: 'MANUAL', adminUserId: 'admin_1' });
    expect(recordAudit).toHaveBeenCalledWith({ action: 'BACKUP_RUN', adminUserId: 'admin_1', details: { status: 'OK', errorCode: null, bytes: 4096, emailsSent: 2 } });
  });

  it('réservé au propriétaire : sans lui, rien ne se lance', async () => {
    // Les tests du cron rechargent les modules : la classe d’erreur doit venir du même registre que la route.
    const { HttpError: RouteHttpError } = await import('@/server/http');
    requireOwnerApi.mockRejectedValue(new RouteHttpError(403, 'FORBIDDEN', 'Réservé au propriétaire.'));
    expect((await post()).status).toBe(403);
    expect(runBackup).not.toHaveBeenCalled();
  });

  it('trois passages par heure au plus : le suivant reçoit 429 avec le délai, sans rien lancer', async () => {
    consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 1500 });
    const response = await post();
    expect(response.status).toBe(429);
    expect(((await response.json()) as { error: { message: string } }).error.message).toContain('25 minutes');
    expect(runBackup).not.toHaveBeenCalled();
  });
});
