import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/server/http';

// Routes publiques de la newsletter : inscription, confirmation, désinscription (page et un clic dans Gmail).
const m = vi.hoisted(() => ({
  requestSubscription: vi.fn(),
  confirmSubscription: vi.fn(),
  unsubscribe: vi.fn(),
  consumeRateLimit: vi.fn(),
}));
vi.mock('@/server/services/newsletter.service', () => m);
vi.mock('@/server/services/rate-limit', () => ({ consumeRateLimit: m.consumeRateLimit }));
vi.mock('@/server/logger', () => ({ logInfo: vi.fn(), logError: vi.fn() }));

const IP = '203.0.113.20';
const TOKEN = 'k'.repeat(43);
const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${url}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': IP, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const run = async (handler: (request: Request, context: undefined) => Promise<Response>, request: Request) => {
  const response = await handler(request, undefined);
  return { response, json: (await response.json()) as { ok: boolean; data?: any; error?: any } };
};

const load = async () => {
  vi.resetModules();
  return {
    subscribe: (await import('@/app/api/v1/newsletter/route')).POST,
    confirm: (await import('@/app/api/v1/newsletter/confirm/route')).POST,
    unsubscribe: (await import('@/app/api/v1/newsletter/unsubscribe/route')).POST,
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  m.consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  m.requestSubscription.mockResolvedValue('created');
  m.confirmSubscription.mockResolvedValue('confirmed');
  m.unsubscribe.mockResolvedValue('unsubscribed');
});

describe('POST /api/v1/newsletter — inscription du pied de page', () => {
  it('202 : demande l’inscription (source « pied de page », avec e-mail de confirmation) ; l’adresse est mise en minuscules', async () => {
    const { subscribe } = await load();
    const { response, json } = await run(subscribe, post('/api/v1/newsletter', { email: ' Awa@Example.COM ', companyFax: '' }));
    expect(response.status).toBe(202);
    expect(json).toEqual({ ok: true, data: { sent: true } });
    expect(m.requestSubscription).toHaveBeenCalledWith('awa@example.com', { source: 'FOOTER', sendConfirmation: true });
  });

  it('la réponse est IDENTIQUE que l’adresse soit nouvelle, en attente ou déjà active (on ne révèle jamais qui est inscrit)', async () => {
    const { subscribe } = await load();
    const answers: string[] = [];
    for (const outcome of ['created', 'throttled', 'already_active', 'pending']) {
      m.requestSubscription.mockResolvedValue(outcome);
      const { response, json } = await run(subscribe, post('/api/v1/newsletter', { email: 'awa@example.com' }));
      answers.push(`${response.status} ${JSON.stringify(json)}`);
    }
    expect(new Set(answers).size).toBe(1);
  });

  it('champ piège rempli : faux succès, rien d’envoyé ni de créé', async () => {
    const { subscribe } = await load();
    const { response, json } = await run(subscribe, post('/api/v1/newsletter', { email: 'awa@example.com', companyFax: 'robot' }));
    expect(response.status).toBe(202);
    expect(json.data).toEqual({ sent: true });
    expect(m.requestSubscription).not.toHaveBeenCalled();
  });

  it('422 avec le détail par champ pour une adresse invalide ; 403 pour un autre site ; 415 hors JSON', async () => {
    const { subscribe } = await load();
    const invalid = await run(subscribe, post('/api/v1/newsletter', { email: 'pas-une-adresse' }));
    expect(invalid.response.status).toBe(422);
    expect(invalid.json.error.fields.email[0]).toContain('ne semble pas valide');
    const foreign = await run(subscribe, post('/api/v1/newsletter', { email: 'awa@example.com' }, { origin: 'https://evil.example' }));
    expect(foreign.response.status).toBe(403);
    const wrongType = await run(subscribe, post('/api/v1/newsletter', 'email=awa', { 'content-type': 'text/plain' }));
    expect(wrongType.response.status).toBe(415);
    expect(m.requestSubscription).not.toHaveBeenCalled();
  });

  it('429 avec Retry-After quand une limite est atteinte (visiteur, global ou adresse) ; rien n’est enregistré', async () => {
    const { subscribe } = await load();
    for (const refusedCall of [1, 2, 3]) {
      m.consumeRateLimit.mockReset();
      for (let index = 1; index < refusedCall; index += 1) m.consumeRateLimit.mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 0 });
      m.consumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 120 });
      const { response } = await run(subscribe, post('/api/v1/newsletter', { email: 'awa@example.com' }));
      expect(response.status).toBe(429);
      expect(response.headers.get('Retry-After')).toBe('120');
    }
    expect(m.requestSubscription).not.toHaveBeenCalled();
  });

  it('pseudonymise l’IP et l’adresse dans les clés de limitation (jamais en clair en base)', async () => {
    const { subscribe } = await load();
    await run(subscribe, post('/api/v1/newsletter', { email: 'awa@example.com' }));
    const keys = m.consumeRateLimit.mock.calls.map((call) => String(call[0]));
    expect(keys).toHaveLength(3);
    expect(keys.join(' ')).not.toContain(IP);
    expect(keys.join(' ')).not.toContain('awa@example.com');
    expect(keys[0]).toMatch(/^newsletter:ip:/);
    expect(keys[1]).toBe('newsletter:global');
    expect(keys[2]).toMatch(/^newsletter:email:/);
  });

  it('503 propre quand l’envoi d’e-mails n’est pas disponible (aucun détail technique)', async () => {
    m.requestSubscription.mockRejectedValue(new HttpError(503, 'SERVICE_UNAVAILABLE', 'L’inscription aux offres n’est pas disponible pour le moment. Réessayez plus tard.'));
    const { subscribe } = await load();
    const { response, json } = await run(subscribe, post('/api/v1/newsletter', { email: 'awa@example.com' }));
    expect(response.status).toBe(503);
    expect(json.error.message).toContain('pas disponible');
  });
});

describe('POST /api/v1/newsletter/confirm', () => {
  it('confirme avec le jeton du corps et renvoie le statut', async () => {
    const { confirm } = await load();
    const { response, json } = await run(confirm, post('/api/v1/newsletter/confirm', { token: TOKEN }));
    expect(response.status).toBe(200);
    expect(json.data).toEqual({ status: 'confirmed' });
    expect(m.confirmSubscription).toHaveBeenCalledWith(TOKEN);
  });
  it('jeton mal formé : 422, rien n’est lu en base ; autre site : 403 ; trop de tentatives : 429', async () => {
    const { confirm } = await load();
    expect((await run(confirm, post('/api/v1/newsletter/confirm', { token: 'court' }))).response.status).toBe(422);
    expect((await run(confirm, post('/api/v1/newsletter/confirm', { token: TOKEN }, { origin: 'https://evil.example' }))).response.status).toBe(403);
    m.consumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 60 });
    expect((await run(confirm, post('/api/v1/newsletter/confirm', { token: TOKEN }))).response.status).toBe(429);
    expect(m.confirmSubscription).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/newsletter/unsubscribe', () => {
  it('bouton de la page : jeton dans le corps JSON', async () => {
    const { unsubscribe } = await load();
    const { response, json } = await run(unsubscribe, post('/api/v1/newsletter/unsubscribe', { token: TOKEN }));
    expect(response.status).toBe(200);
    expect(json.data).toEqual({ status: 'unsubscribed' });
    expect(m.unsubscribe).toHaveBeenCalledWith(TOKEN);
  });

  it('clic dans Gmail ou Apple Mail (RFC 8058) : jeton dans l’adresse, corps de formulaire ignoré, AUCUN contrôle d’origine', async () => {
    const { unsubscribe } = await load();
    const request = new Request(`http://localhost/api/v1/newsletter/unsubscribe?token=${TOKEN}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': IP },
      body: 'List-Unsubscribe=One-Click',
    });
    const { response, json } = await run(unsubscribe, request);
    expect(response.status).toBe(200);
    expect(json.data).toEqual({ status: 'unsubscribed' });
    expect(m.unsubscribe).toHaveBeenCalledWith(TOKEN);
  });

  it('idempotente : déjà désinscrite = 200 ; jeton inconnu = 200 avec le statut « invalid » ; jeton mal formé = 422', async () => {
    const { unsubscribe } = await load();
    m.unsubscribe.mockResolvedValue('already');
    expect((await run(unsubscribe, post('/api/v1/newsletter/unsubscribe', { token: TOKEN }))).json.data).toEqual({ status: 'already' });
    m.unsubscribe.mockResolvedValue('invalid');
    expect((await run(unsubscribe, post('/api/v1/newsletter/unsubscribe', { token: TOKEN }))).json.data).toEqual({ status: 'invalid' });
    expect((await run(unsubscribe, post('/api/v1/newsletter/unsubscribe', { token: 'x' }))).response.status).toBe(422);
  });

  it('limité par visiteur : 429 avec Retry-After', async () => {
    m.consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 300 });
    const { unsubscribe } = await load();
    const { response } = await run(unsubscribe, post('/api/v1/newsletter/unsubscribe', { token: TOKEN }));
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('300');
    expect(m.unsubscribe).not.toHaveBeenCalled();
  });
});
