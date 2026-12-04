import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ handleSaspayEvent: vi.fn(), getSaspayConfig: vi.fn(), logInfo: vi.fn(), logError: vi.fn() }));
vi.mock('@/server/services/online-payments.service', () => ({ handleSaspayEvent: h.handleSaspayEvent }));
vi.mock('@/server/logger', () => ({ logInfo: h.logInfo, logError: h.logError }));
vi.mock('@/server/integrations/saspay', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/server/integrations/saspay')>()), getSaspayConfig: h.getSaspayConfig }));

const { POST } = await import('@/app/api/v1/webhooks/saspay/route');

const SECRET = 'whsec_route_test';
const CONFIG = { apiKey: 'sk_test_x', webhookSecret: SECRET, apiBase: 'https://api.saspay.me/api/v1', feeMode: 'DEDUCTED' as const };
const nowSeconds = () => Math.floor(Date.now() / 1000);
const sign = (body: string, timestamp: string | number, secret = SECRET) => createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');

function signed(body: string, overrides: { timestamp?: string; signature?: string | null; headers?: Record<string, string> } = {}) {
  const timestamp = overrides.timestamp ?? String(nowSeconds());
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-webhook-timestamp': timestamp, ...overrides.headers };
  const signature = overrides.signature === undefined ? sign(body, timestamp) : overrides.signature;
  if (signature !== null) headers['x-webhook-signature'] = signature;
  return new Request('http://localhost/api/v1/webhooks/saspay', { method: 'POST', headers, body });
}
const call = async (request: Request) => {
  const response = await POST(request, undefined);
  return { status: response.status, json: (await response.json()) as { ok: boolean; data?: any; error?: any } };
};

beforeEach(() => {
  vi.clearAllMocks();
  h.getSaspayConfig.mockReturnValue(CONFIG);
  h.handleSaspayEvent.mockResolvedValue('credited');
});

describe('POST /api/v1/webhooks/saspay', () => {
  const body = JSON.stringify({ event: 'transaction.success', data: { id: 'pay_1', metadata: { attempt_id: 'att_1' } } });

  it('paiement en ligne non configuré : 503, rien n’est traité', async () => {
    h.getSaspayConfig.mockReturnValue(null);
    expect((await call(signed(body))).status).toBe(503);
    expect(h.handleSaspayEvent).not.toHaveBeenCalled();
  });
  it('signature absente, fausse, ou faite avec un autre secret : 401, rien n’est traité', async () => {
    for (const request of [signed(body, { signature: null }), signed(body, { signature: 'a'.repeat(64) }), signed(body, { signature: sign(body, nowSeconds(), 'autre') })]) {
      const { status, json } = await call(request);
      expect(status).toBe(401);
      expect(json.error.code).toBe('UNAUTHENTICATED');
    }
    expect(h.handleSaspayEvent).not.toHaveBeenCalled();
  });
  it('corps modifié après signature : 401', async () => {
    const timestamp = String(nowSeconds());
    expect((await call(signed(body.replace('pay_1', 'pay_2'), { timestamp, signature: sign(body, timestamp) }))).status).toBe(401);
    expect(h.handleSaspayEvent).not.toHaveBeenCalled();
  });
  it('horodatage trop ancien (rejeu d’un vieux webhook valide) : 401', async () => {
    const old = String(nowSeconds() - 3600);
    expect((await call(signed(body, { timestamp: old, signature: sign(body, old) }))).status).toBe(401);
    expect(h.handleSaspayEvent).not.toHaveBeenCalled();
  });
  it('événement signé : traité avec l’événement et les données, résultat renvoyé', async () => {
    const { status, json } = await call(signed(body));
    expect(status).toBe(200);
    expect(json).toEqual({ ok: true, data: { received: true, outcome: 'credited' } });
    expect(h.handleSaspayEvent).toHaveBeenCalledWith({ event: 'transaction.success', data: { id: 'pay_1', metadata: { attempt_id: 'att_1' } } }, CONFIG);
    expect(h.logInfo).toHaveBeenCalledWith('saspay.webhook.processed', { event: 'transaction.success', outcome: 'credited' });
  });
  it('la signature porte sur les octets reçus : un JSON mis en forme autrement reste accepté s’il est signé tel quel', async () => {
    const spaced = '{ "event" : "webhook.test" , "data" : { } }';
    h.handleSaspayEvent.mockResolvedValue('ignored');
    expect((await call(signed(spaced))).status).toBe(200);
  });
  it('événement absent du corps : repris de l’en-tête', async () => {
    const noEvent = JSON.stringify({ data: { id: 'pay_1' } });
    await call(signed(noEvent, { headers: { 'x-webhook-event': 'transaction.failed' } }));
    expect(h.handleSaspayEvent.mock.calls[0]?.[0]).toEqual({ event: 'transaction.failed', data: { id: 'pay_1' } });
  });
  it('corps signé mais pas du JSON : 422', async () => {
    const { status, json } = await call(signed('pas du json'));
    expect(status).toBe(422);
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });
  it('corps trop volumineux : 413, sans même vérifier la signature', async () => {
    const request = new Request('http://localhost/api/v1/webhooks/saspay', { method: 'POST', headers: { 'content-length': String(1024 * 1024) }, body: '{}' });
    expect((await call(request)).status).toBe(413);
    expect(h.handleSaspayEvent).not.toHaveBeenCalled();
  });
  it('panne passagère du traitement : 503 réessayable (le prestataire renverra l’événement)', async () => {
    h.handleSaspayEvent.mockRejectedValue(new Error('SasPay injoignable'));
    const { status, json } = await call(signed(body));
    expect(status).toBe(503);
    expect(json.error.retryable).toBe(true);
    expect(h.logError).toHaveBeenCalledWith('saspay.webhook.failed', { event: 'transaction.success' }, expect.any(Error));
  });
  it('événement sans suite (aucune commande liée) : 200, pour ne pas être renvoyé en boucle', async () => {
    h.handleSaspayEvent.mockResolvedValue('unmatched');
    const { status, json } = await call(signed(body));
    expect(status).toBe(200);
    expect(json.data.outcome).toBe('unmatched');
  });
});
