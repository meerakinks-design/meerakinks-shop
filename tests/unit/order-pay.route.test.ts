import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ getOnlinePaymentState: vi.fn(), startOnlinePayment: vi.fn(), consumeRateLimit: vi.fn() }));
vi.mock('@/server/services/online-payments.service', () => ({ getOnlinePaymentState: h.getOnlinePaymentState, startOnlinePayment: h.startOnlinePayment }));
vi.mock('@/server/services/rate-limit', () => ({ consumeRateLimit: h.consumeRateLimit }));
vi.mock('@/server/logger', () => ({ logInfo: vi.fn(), logError: vi.fn() }));

const { GET, POST } = await import('@/app/api/v1/orders/[ref]/pay/route');

const REF = 'CMD-7K3M9QXP';
const context = (ref = REF) => ({ params: { ref } });
const post = (headers: Record<string, string> = {}) =>
  new Request(`http://localhost/api/v1/orders/${REF}/pay`, { method: 'POST', headers: { host: 'localhost', origin: 'http://localhost', 'x-forwarded-for': '203.0.113.9', ...headers } });
const get = () => new Request(`http://localhost/api/v1/orders/${REF}/pay`, { headers: { 'x-forwarded-for': '203.0.113.9' } });
const json = async (response: Response) => (await response.json()) as { ok: boolean; data?: any; error?: any };

beforeEach(() => {
  vi.clearAllMocks();
  h.consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  h.startOnlinePayment.mockResolvedValue({ checkoutUrl: 'https://pay.saspay.me/c/abc', amount: 2000, kind: 'DEPOSIT' });
  h.getOnlinePaymentState.mockResolvedValue({ enabled: true, offer: { amount: 2000, kind: 'DEPOSIT' }, received: null });
});

describe('POST /api/v1/orders/[ref]/pay', () => {
  it('renvoie le lien de paiement ; la référence vient de l’adresse (mise en forme normalisée), jamais un montant du navigateur', async () => {
    const response = await POST(post(), context(' cmd-7k3m9qxp '));
    expect(response.status).toBe(200);
    expect((await json(response)).data).toEqual({ checkoutUrl: 'https://pay.saspay.me/c/abc', amount: 2000, kind: 'DEPOSIT' });
    expect(h.startOnlinePayment).toHaveBeenCalledWith(REF);
  });
  it('origine étrangère : 403, aucun paiement ouvert', async () => {
    const response = await POST(post({ origin: 'https://evil.example' }), context());
    expect(response.status).toBe(403);
    expect(h.startOnlinePayment).not.toHaveBeenCalled();
  });
  it('trop d’essais : 429 avec délai, aucun paiement ouvert', async () => {
    h.consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 120 });
    const response = await POST(post(), context());
    expect(response.status).toBe(429);
    expect((await json(response)).error.code).toBe('RATE_LIMITED');
    expect(h.startOnlinePayment).not.toHaveBeenCalled();
  });
  it('deux freins : par adresse IP et par commande, sans IP ni référence en clair dans la clé', async () => {
    await POST(post(), context());
    const keys = h.consumeRateLimit.mock.calls.map((call) => String(call[0]));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^onlinepay:start:ip:[0-9a-f]{64}$/);
    expect(keys[1]).toMatch(/^onlinepay:start:order:[0-9a-f]{64}$/);
  });
  it('erreur métier du service : transmise telle quelle', async () => {
    const { HttpError } = await import('@/server/http');
    h.startOnlinePayment.mockRejectedValue(new HttpError(409, 'CONFLICT', 'Aucun paiement en ligne n’est attendu pour cette commande.'));
    const response = await POST(post(), context());
    expect(response.status).toBe(409);
  });
});

describe('GET /api/v1/orders/[ref]/pay', () => {
  it('renvoie l’état du paiement en ligne', async () => {
    const response = await GET(get(), context());
    expect(response.status).toBe(200);
    expect((await json(response)).data).toEqual({ enabled: true, offer: { amount: 2000, kind: 'DEPOSIT' }, received: null });
    expect(h.getOnlinePaymentState).toHaveBeenCalledWith(REF);
  });
  it('limité par adresse IP', async () => {
    h.consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 30 });
    expect((await GET(get(), context())).status).toBe(429);
    expect(h.getOnlinePaymentState).not.toHaveBeenCalled();
  });
});
