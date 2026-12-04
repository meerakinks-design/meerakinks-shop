import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const envState: Record<string, string | undefined> = {};
vi.mock('@/lib/env', () => ({ getServerEnv: () => envState }));
vi.mock('@/server/logger', () => ({ logInfo: vi.fn(), logError: vi.fn() }));

const saspay = await import('@/server/integrations/saspay');

const SECRET = 'whsec_test_secret_value';
const NOW = 1_800_000_000_000;
const sign = (body: string, timestamp: string, secret = SECRET) => createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
const verify = (overrides: Partial<Parameters<typeof saspay.verifyWebhookSignature>[0]> = {}) => {
  const body = '{"event":"transaction.success","data":{"id":"p1"}}';
  const timestamp = String(NOW / 1000);
  return saspay.verifyWebhookSignature({ rawBody: Buffer.from(body), signature: sign(body, timestamp), timestamp, secret: SECRET, nowMs: NOW, ...overrides });
};

describe('verifyWebhookSignature', () => {
  it('accepte une signature correcte sur le corps brut', () => {
    expect(verify()).toEqual({ ok: true });
  });
  it('accepte une signature en majuscules (comparaison normalisée)', () => {
    const body = '{"a":1}';
    const timestamp = String(NOW / 1000);
    expect(verify({ rawBody: Buffer.from(body), signature: sign(body, timestamp).toUpperCase(), timestamp })).toEqual({ ok: true });
  });
  it('refuse un corps modifié d’un seul caractère', () => {
    const timestamp = String(NOW / 1000);
    expect(verify({ rawBody: Buffer.from('{"event":"transaction.success","data":{"id":"p2"}}'), signature: sign('{"event":"transaction.success","data":{"id":"p1"}}', timestamp), timestamp })).toEqual({ ok: false, reason: 'bad_signature' });
  });
  it('refuse un mauvais secret', () => {
    expect(verify({ secret: 'autre_secret' })).toEqual({ ok: false, reason: 'bad_signature' });
  });
  it('refuse un horodatage trop ancien ou trop lointain (rejeu)', () => {
    const body = '{"a":1}';
    for (const ts of [String(NOW / 1000 - 301), String(NOW / 1000 + 301)]) {
      expect(verify({ rawBody: Buffer.from(body), signature: sign(body, ts), timestamp: ts })).toEqual({ ok: false, reason: 'stale' });
    }
  });
  it('accepte juste dans la fenêtre de tolérance', () => {
    const body = '{"a":1}';
    const ts = String(NOW / 1000 - 300);
    expect(verify({ rawBody: Buffer.from(body), signature: sign(body, ts), timestamp: ts })).toEqual({ ok: true });
  });
  it('refuse les en-têtes absents ou mal formés', () => {
    expect(verify({ signature: null })).toEqual({ ok: false, reason: 'missing' });
    expect(verify({ timestamp: null })).toEqual({ ok: false, reason: 'missing' });
    expect(verify({ timestamp: 'hier' })).toEqual({ ok: false, reason: 'missing' });
    expect(verify({ signature: '' })).toEqual({ ok: false, reason: 'missing' });
  });
  it('refuse une signature de mauvaise longueur ou non hexadécimale sans lever d’erreur', () => {
    expect(verify({ signature: 'abc' })).toEqual({ ok: false, reason: 'bad_signature' });
    expect(verify({ signature: 'z'.repeat(64) })).toEqual({ ok: false, reason: 'bad_signature' });
  });
  it('signe les octets reçus, pas une version re-sérialisée du JSON', () => {
    const spaced = '{ "event" : "webhook.test" , "data" : {} }';
    const timestamp = String(NOW / 1000);
    expect(verify({ rawBody: Buffer.from(spaced), signature: sign(spaced, timestamp), timestamp })).toEqual({ ok: true });
    expect(verify({ rawBody: Buffer.from(JSON.stringify(JSON.parse(spaced))), signature: sign(spaced, timestamp), timestamp })).toEqual({ ok: false, reason: 'bad_signature' });
  });
});

describe('getSaspayConfig', () => {
  beforeEach(() => {
    for (const key of Object.keys(envState)) delete envState[key];
  });
  it('inactif sans clé API ou sans secret du webhook', () => {
    expect(saspay.getSaspayConfig()).toBeNull();
    envState['SASPAY_API_KEY'] = 'sk_test_x';
    expect(saspay.getSaspayConfig()).toBeNull();
    delete envState['SASPAY_API_KEY'];
    envState['SASPAY_WEBHOOK_SECRET'] = SECRET;
    expect(saspay.getSaspayConfig()).toBeNull();
    expect(saspay.isOnlinePaymentEnabled()).toBe(false);
  });
  it('actif avec les deux ; valeurs par défaut : API officielle, frais prélevés', () => {
    envState['SASPAY_API_KEY'] = 'sk_test_x';
    envState['SASPAY_WEBHOOK_SECRET'] = SECRET;
    expect(saspay.getSaspayConfig()).toEqual({ apiKey: 'sk_test_x', webhookSecret: SECRET, apiBase: 'https://api.saspay.me/api/v1', feeMode: 'DEDUCTED' });
    expect(saspay.isOnlinePaymentEnabled()).toBe(true);
  });
  it('SASPAY_ENABLED=0 coupe le paiement en ligne sans retirer les clés', () => {
    envState['SASPAY_API_KEY'] = 'sk_test_x';
    envState['SASPAY_WEBHOOK_SECRET'] = SECRET;
    envState['SASPAY_ENABLED'] = '0';
    expect(saspay.getSaspayConfig()).toBeNull();
  });
  it('mode des frais : valeur reconnue (casse libre), sinon défaut', () => {
    envState['SASPAY_API_KEY'] = 'sk_test_x';
    envState['SASPAY_WEBHOOK_SECRET'] = SECRET;
    envState['SASPAY_FEE_MODE'] = 'add_on';
    expect(saspay.getSaspayConfig()?.feeMode).toBe('ADD_ON');
    envState['SASPAY_FEE_MODE'] = 'n_importe_quoi';
    expect(saspay.getSaspayConfig()?.feeMode).toBe('DEDUCTED');
  });
  it('adresse de l’API : https requis (sauf localhost), sans « / » final ; invalide → inactif', () => {
    envState['SASPAY_API_KEY'] = 'sk_test_x';
    envState['SASPAY_WEBHOOK_SECRET'] = SECRET;
    envState['SASPAY_API_BASE'] = 'https://sandbox.example.com/api/v1/';
    expect(saspay.getSaspayConfig()?.apiBase).toBe('https://sandbox.example.com/api/v1');
    envState['SASPAY_API_BASE'] = 'http://evil.example.com';
    expect(saspay.getSaspayConfig()).toBeNull();
    envState['SASPAY_API_BASE'] = 'pas une url';
    expect(saspay.getSaspayConfig()).toBeNull();
    envState['SASPAY_API_BASE'] = 'http://localhost:4010/api/v1';
    expect(saspay.getSaspayConfig()?.apiBase).toBe('http://localhost:4010/api/v1');
  });
});

describe('appels à l’API', () => {
  const config = { apiKey: 'sk_test_SECRETKEY', webhookSecret: SECRET, apiBase: 'https://api.saspay.me/api/v1', feeMode: 'DEDUCTED' as const };
  const fetchMock = vi.fn();
  const reply = (status: number, body: unknown) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
  const session = {
    amount: '2000.00',
    description: 'Commande CMD-7K3M9QXP',
    customerEmail: 'awa@example.com',
    customerName: 'Awa Koné',
    customerPhone: '+2250700000000',
    returnUrl: 'https://boutique.example/commande/confirmation?ref=CMD-7K3M9QXP&paiement=retour',
    metadata: { order_reference: 'CMD-7K3M9QXP', attempt_id: 'att_1' },
  };

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('ouvre une session : montant en chaîne, XOF, mode des frais, métadonnées, clé dans l’en-tête seulement', async () => {
    reply(201, { success: true, data: { id: 'cs_1', checkout_url: 'https://pay.saspay.me/c/abc' }, code: 201 });
    await expect(saspay.createCheckoutSession(config, session)).resolves.toEqual({ id: 'cs_1', checkoutUrl: 'https://pay.saspay.me/c/abc' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.saspay.me/api/v1/checkout-sessions/');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer sk_test_SECRETKEY');
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ amount: '2000.00', currency: 'XOF', customer_email: 'awa@example.com', customer_name: 'Awa Koné', customer_phone: '+2250700000000', fee_charge_mode: 'DEDUCTED', metadata: { attempt_id: 'att_1' } });
    expect(String(init.body)).not.toContain('sk_test_SECRETKEY');
  });
  it('n’envoie ni téléphone ni adresse de retour absents', async () => {
    reply(201, { success: true, data: { id: 'cs_1', checkout_url: 'https://pay.saspay.me/c/abc' } });
    await saspay.createCheckoutSession(config, { ...session, customerPhone: undefined, returnUrl: undefined });
    const body = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
    expect(body).not.toHaveProperty('customer_phone');
    expect(body).not.toHaveProperty('return_url');
  });
  it('refuse un lien de paiement qui n’est pas en https', async () => {
    reply(201, { success: true, data: { id: 'cs_1', checkout_url: 'javascript:alert(1)' } });
    await expect(saspay.createCheckoutSession(config, session)).rejects.toThrow('Lien de paiement invalide');
    reply(201, { success: true, data: { id: 'cs_1', checkout_url: 'http://pay.saspay.me/c/abc' } });
    await expect(saspay.createCheckoutSession(config, session)).rejects.toThrow('Lien de paiement invalide');
  });
  it('réponse sans identifiant ou sans lien : erreur claire', async () => {
    reply(201, { success: true, data: { id: 'cs_1' } });
    await expect(saspay.createCheckoutSession(config, session)).rejects.toThrow('pas renvoyé de lien');
  });
  it('erreur de l’API : code HTTP et code métier, jamais la clé', async () => {
    reply(422, { success: false, error: { message: 'bad', code: 'currency_country_mismatch' }, code: 422 });
    const error = await saspay.createCheckoutSession(config, session).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(saspay.SaspayError);
    expect(error).toMatchObject({ status: 422, code: 'currency_country_mismatch', retryable: false });
    expect(String((error as Error).message)).not.toContain('sk_test_SECRETKEY');
  });
  it('429 et 5xx sont réessayables, 401 non', async () => {
    reply(429, {});
    expect(await saspay.verifyPayment(config, 'p1').catch((e: unknown) => e)).toMatchObject({ status: 429, retryable: true });
    reply(503, {});
    expect(await saspay.verifyPayment(config, 'p1').catch((e: unknown) => e)).toMatchObject({ status: 503, retryable: true });
    reply(401, {});
    expect(await saspay.verifyPayment(config, 'p1').catch((e: unknown) => e)).toMatchObject({ status: 401, retryable: false });
  });
  it('panne réseau et délai dépassé : erreurs réessayables', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect(await saspay.verifyPayment(config, 'p1').catch((e: unknown) => e)).toMatchObject({ code: 'network', retryable: true });
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    fetchMock.mockRejectedValueOnce(abort);
    expect(await saspay.verifyPayment(config, 'p1').catch((e: unknown) => e)).toMatchObject({ code: 'timeout', retryable: true });
  });
  it('vérifie un paiement : statut normalisé, identifiant encodé dans l’adresse', async () => {
    reply(200, { success: true, data: { id: 'b1f2/..', status: 'success', net_amount: '2500.00', currency: 'xof', amount: '2500.00' }, code: 200 });
    const verified = await saspay.verifyPayment(config, 'b1f2/..');
    expect(verified).toMatchObject({ status: 'SUCCESS', netAmount: '2500.00', amount: '2500.00', currency: 'XOF' });
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe('https://api.saspay.me/api/v1/payments/b1f2%2F../verify/');
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].method).toBe('GET');
  });
  it('statut inconnu : « UNKNOWN », jamais assimilé à un succès', async () => {
    reply(200, { success: true, data: { id: 'p1', status: 'REFUNDED' } });
    expect((await saspay.verifyPayment(config, 'p1')).status).toBe('UNKNOWN');
  });
  it('réponse illisible : erreur', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 200 }));
    expect(await saspay.verifyPayment(config, 'p1').catch((e: unknown) => e)).toMatchObject({ code: 'bad_response' });
  });
});
