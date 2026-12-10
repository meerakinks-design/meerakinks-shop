import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/server/http';

const { submitFeedback, sendFeedbackAlertNow, consumeRateLimit, requireAdminApi, updateFeedback, deleteFeedback, recordAudit } = vi.hoisted(() => ({
  submitFeedback: vi.fn(),
  sendFeedbackAlertNow: vi.fn(),
  consumeRateLimit: vi.fn(),
  requireAdminApi: vi.fn(),
  updateFeedback: vi.fn(),
  deleteFeedback: vi.fn(),
  recordAudit: vi.fn(),
}));
vi.mock('@/server/services/feedback.service', () => ({ submitFeedback, updateFeedback, deleteFeedback }));
vi.mock('@/server/services/notifications.service', () => ({ sendFeedbackAlertNow }));
vi.mock('@/server/services/rate-limit', () => ({ consumeRateLimit }));
vi.mock('@/server/auth/guards', () => ({ requireAdminApi }));
vi.mock('@/server/services/audit.service', () => ({ recordAudit }));
vi.mock('@/server/logger', () => ({ logInfo: vi.fn(), logError: vi.fn() }));

const { POST } = await import('@/app/api/v1/feedback/route');
const { PATCH, DELETE } = await import('@/app/api/v1/admin/feedback/[id]/route');

const KEY = 'a1b2c3d4-e5f6-4789-8abc-0123456789ab';
const GOOD = { siteRating: 5, idempotencyKey: KEY, message: 'Merci !' };
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request('http://localhost/api/v1/feedback', { method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }), undefined);
const json = async (response: Response) => (await response.json()) as { ok: boolean; data?: any; error?: { code: string; message: string; fields?: Record<string, string[]> } };

beforeEach(() => {
  vi.clearAllMocks();
  consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  submitFeedback.mockResolvedValue({ id: 'cm9feedback0001', duplicate: false });
  sendFeedbackAlertNow.mockResolvedValue(null);
  requireAdminApi.mockResolvedValue({ id: 'admin_1', role: 'ADMIN' });
  updateFeedback.mockResolvedValue({ isPublished: true });
  deleteFeedback.mockResolvedValue(undefined);
});

describe('POST /api/v1/feedback', () => {
  it('enregistre l’avis (201), tente l’alerte tout de suite, et ne renvoie ni identifiant ni information sur la commande', async () => {
    const response = await post({ ...GOOD, orderReference: 'CMD-7K3M9QXP' });
    expect(response.status).toBe(201);
    expect(await json(response)).toEqual({ ok: true, data: { saved: true } });
    expect(submitFeedback).toHaveBeenCalledTimes(1);
    expect(sendFeedbackAlertNow).toHaveBeenCalledWith('feedback:cm9feedback0001');
  });

  it('double envoi (même clé) : même réponse, aucune seconde alerte', async () => {
    submitFeedback.mockResolvedValue({ id: null, duplicate: true });
    const response = await post(GOOD);
    expect(response.status).toBe(201);
    expect(sendFeedbackAlertNow).not.toHaveBeenCalled();
  });

  it('champ piège rempli : faux succès, rien d’enregistré', async () => {
    const response = await post({ ...GOOD, companyFax: '0102030405' });
    expect(response.status).toBe(201);
    expect(submitFeedback).not.toHaveBeenCalled();
  });

  it('422 avec le champ en erreur : note du site absente', async () => {
    const response = await post({ idempotencyKey: KEY });
    expect(response.status).toBe(422);
    expect((await json(response)).error?.fields?.siteRating).toBeDefined();
    expect(submitFeedback).not.toHaveBeenCalled();
  });

  it('422 : l’accord de publication demande un prénom', async () => {
    const response = await post({ ...GOOD, publishConsent: true });
    expect(response.status).toBe(422);
    expect((await json(response)).error?.fields?.firstName).toBeDefined();
    expect(submitFeedback).not.toHaveBeenCalled();
  });

  it('429 au-delà de 5 avis par heure et par appareil, sans rien enregistrer ; la limite utilise une empreinte, jamais l’adresse', async () => {
    consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 900 });
    const response = await post(GOOD, { 'x-forwarded-for': '203.0.113.7' });
    expect(response.status).toBe(429);
    expect(submitFeedback).not.toHaveBeenCalled();
    const [key, limit, windowSeconds] = consumeRateLimit.mock.calls[0] as [string, number, number];
    expect(key).toMatch(/^feedback:ip:[0-9a-f]{64}$/);
    expect(key).not.toContain('203.0.113.7');
    expect([limit, windowSeconds]).toEqual([5, 3600]);
  });

  it('403 pour une requête venue d’un autre site, avant tout traitement', async () => {
    const response = await post(GOOD, { origin: 'https://site-pirate.example' });
    expect(response.status).toBe(403);
    expect(consumeRateLimit).not.toHaveBeenCalled();
    expect(submitFeedback).not.toHaveBeenCalled();
  });

  it('500 sans détail technique quand la base plante', async () => {
    submitFeedback.mockRejectedValue(new Error('password authentication failed for user "neondb_owner"'));
    const response = await post(GOOD);
    expect(response.status).toBe(500);
    expect(JSON.stringify(await json(response))).not.toContain('neondb_owner');
  });
});

describe('/api/v1/admin/feedback/[id]', () => {
  const patch = (body: unknown, headers: Record<string, string> = {}) =>
    PATCH(new Request('http://localhost/api/v1/admin/feedback/fb1', { method: 'PATCH', headers: { 'content-type': 'application/json', host: 'localhost', ...headers }, body: JSON.stringify(body) }), { params: { id: 'fb1' } });
  const remove = () => DELETE(new Request('http://localhost/api/v1/admin/feedback/fb1', { method: 'DELETE', headers: { host: 'localhost' } }), { params: { id: 'fb1' } });

  it('publier un retour : journalisé SANS le texte ; marquer « traité » n’est pas un événement de publication', async () => {
    expect((await patch({ isPublished: true })).status).toBe(200);
    expect(recordAudit).toHaveBeenCalledWith({ action: 'FEEDBACK_PUBLISHED', adminUserId: 'admin_1', details: { id: 'fb1', isPublished: true } });
    recordAudit.mockClear();
    await patch({ status: 'TREATED' });
    expect(updateFeedback).toHaveBeenLastCalledWith('fb1', { status: 'TREATED' });
    expect(recordAudit).not.toHaveBeenCalled();
  });

  it('422 sans modification ou avec un champ inconnu ; 401 sans session ; 403 hors site', async () => {
    expect((await patch({})).status).toBe(422);
    expect((await patch({ status: 'SEEN', message: 'pirate' })).status).toBe(422);
    requireAdminApi.mockRejectedValue(new HttpError(401, 'UNAUTHENTICATED', 'Connexion requise.'));
    expect((await patch({ status: 'SEEN' })).status).toBe(401);
    expect(updateFeedback).not.toHaveBeenCalled();
    expect((await patch({ status: 'SEEN' }, { origin: 'https://site-pirate.example' })).status).toBe(403);
  });

  it('supprimer : journalisé avec l’identifiant seulement', async () => {
    expect((await remove()).status).toBe(200);
    expect(deleteFeedback).toHaveBeenCalledWith('fb1');
    expect(recordAudit).toHaveBeenCalledWith({ action: 'FEEDBACK_DELETED', adminUserId: 'admin_1', details: { id: 'fb1' } });
  });

  it('relaie le refus du service de publier un retour sans accord (409)', async () => {
    updateFeedback.mockRejectedValue(new HttpError(409, 'CONFLICT', 'Ce retour ne peut pas être affiché.'));
    expect((await patch({ isPublished: true })).status).toBe(409);
    expect(recordAudit).not.toHaveBeenCalled();
  });
});
