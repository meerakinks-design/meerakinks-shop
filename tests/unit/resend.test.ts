import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailSendError, classifyFailure, createResendTransport, isRetryableStatus, scrubError, senderHint, type EmailFailureReason, type OutgoingEmail } from '@/server/integrations/resend';

const email = (overrides: Partial<OutgoingEmail> = {}): OutgoingEmail => ({
  from: 'Awa Beauty <commandes@awa.example>',
  to: 'vendeuse@example.com',
  subject: 'Nouvelle commande',
  html: '<p>Bonjour</p>',
  text: 'Bonjour',
  idempotencyKey: 'CMD-7K3M9QXP:NEW_ORDER_SELLER:a1',
  ...overrides,
});

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const failureOf = async (promise: Promise<unknown>): Promise<EmailSendError> => {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(EmailSendError);
  return error as EmailSendError;
};

describe('transport Resend — requête', () => {
  it('appelle POST /emails avec la clé, un User-Agent, une clé d’idempotence et le corps attendu', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(200, { id: 'msg_123' }));
    const result = await createResendTransport('re_test_key', fetchMock as unknown as typeof fetch).send(email({ replyTo: 'awa@example.com' }));
    expect(result).toEqual({ id: 'msg_123' });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer re_test_key');
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['User-Agent']).toMatch(/^boutique-ecommerce\//);
    expect(headers['Idempotency-Key']).toBe('CMD-7K3M9QXP:NEW_ORDER_SELLER:a1');
    expect(JSON.parse(init.body as string)).toEqual({
      from: 'Awa Beauty <commandes@awa.example>',
      to: ['vendeuse@example.com'],
      subject: 'Nouvelle commande',
      html: '<p>Bonjour</p>',
      text: 'Bonjour',
      reply_to: 'awa@example.com',
    });
  });

  it('joint le PDF en base64 sous le nom prévu, et n’envoie aucun champ vide sinon', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => reply(200, { id: 'msg_1' }));
    const transport = createResendTransport('re_k', fetchMock as unknown as typeof fetch);
    await transport.send(email({ attachments: [{ filename: 'REC-7K3M9QXP.pdf', content: 'JVBERi0xLjc=' }] }));
    expect(JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string).attachments).toEqual([{ filename: 'REC-7K3M9QXP.pdf', content: 'JVBERi0xLjc=' }]);

    await transport.send(email({ attachments: [] }));
    const body = JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string);
    expect(body).not.toHaveProperty('attachments');
    expect(body).not.toHaveProperty('reply_to');
  });

  it('borne l’attente (délai d’abandon) quand le navigateur de Node sait le faire', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(200, { id: 'msg_1' }));
    await createResendTransport('re_k', fetchMock as unknown as typeof fetch).send(email(), { timeoutMs: 4000 });
    expect((fetchMock.mock.calls[0]![1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });
});

describe('transport Resend — erreurs', () => {
  const failing = (status: number, body: unknown = { name: 'validation_error', message: 'Adresse refusée' }) =>
    createResendTransport('re_k', vi.fn().mockResolvedValue(reply(status, body)) as unknown as typeof fetch).send(email());

  it.each([401, 403, 408, 409, 425, 429, 500, 502, 503])('HTTP %i : on réessaiera', async (status) => {
    const error = await failureOf(failing(status));
    expect(error.retryable).toBe(true);
    expect(error.status).toBe(status);
    expect(isRetryableStatus(status)).toBe(true);
  });

  it.each([400, 404, 422])('HTTP %i : inutile de réessayer', async (status) => {
    const error = await failureOf(failing(status));
    expect(error.retryable).toBe(false);
    expect(isRetryableStatus(status)).toBe(false);
  });

  it('garde le code et le message du prestataire, sans jamais exposer une clé d’API', async () => {
    const error = await failureOf(failing(403, { name: 'validation_error', message: 'The domain is not verified. Key re_AbC123_xyz rejected.' }));
    expect(error.code).toBe('validation_error');
    expect(error.message).toContain('403');
    expect(error.message).toContain('The domain is not verified');
    expect(error.message).not.toContain('re_AbC123_xyz');
  });

  it('tolère une réponse d’erreur qui n’est pas du JSON', async () => {
    const transport = createResendTransport('re_k', vi.fn().mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502 })) as unknown as typeof fetch);
    const error = await failureOf(transport.send(email()));
    expect(error.retryable).toBe(true);
    expect(error.message).toContain('502');
  });

  it('réseau coupé ou délai dépassé : on réessaiera', async () => {
    const network = await failureOf(createResendTransport('re_k', vi.fn().mockRejectedValue(new TypeError('fetch failed')) as unknown as typeof fetch).send(email()));
    expect(network).toMatchObject({ retryable: true, code: 'network', status: null });
    const timeout = await failureOf(createResendTransport('re_k', vi.fn().mockRejectedValue(Object.assign(new Error('timeout'), { name: 'TimeoutError' })) as unknown as typeof fetch).send(email()));
    expect(timeout).toMatchObject({ retryable: true, code: 'timeout' });
  });

  it('une réponse « OK » sans identifiant est traitée comme un échec à réessayer', async () => {
    const transport = createResendTransport('re_k', vi.fn().mockResolvedValue(reply(200, { oops: true })) as unknown as typeof fetch);
    expect(await failureOf(transport.send(email()))).toMatchObject({ retryable: true, code: 'bad_response' });
  });

  it('scrubError masque les clés, aplatit les espaces et borne la longueur', () => {
    expect(scrubError('clé re_live_ABC123 invalide')).toBe('clé [clé masquée] invalide');
    expect(scrubError('a\n\n  b')).toBe('a b');
    expect(scrubError('x'.repeat(1000))).toHaveLength(420);
  });
});

describe('configuration', () => {
  const load = async (env: Record<string, string | undefined>) => {
    vi.resetModules();
    vi.stubEnv('DATABASE_URL', 'postgresql://u:p@localhost:5432/db');
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value as string);
    return (await import('@/server/integrations/resend')).getEmailConfig();
  };
  afterEach(() => vi.unstubAllEnvs());

  it('exige la clé ET un expéditeur valide ; sinon null (les emails attendent)', async () => {
    expect(await load({ RESEND_API_KEY: '', EMAIL_FROM: '' })).toBeNull();
    expect(await load({ RESEND_API_KEY: 're_k', EMAIL_FROM: '' })).toBeNull();
    expect(await load({ RESEND_API_KEY: '', EMAIL_FROM: 'commandes@awa.example' })).toBeNull();
    expect(await load({ RESEND_API_KEY: 're_k', EMAIL_FROM: 'pas une adresse' })).toBeNull();
    expect(await load({ RESEND_API_KEY: 're_k', EMAIL_FROM: 'Awa <pas-une-adresse>' })).toBeNull();
  });

  it('accepte « adresse » et « Nom <adresse> »', async () => {
    expect(await load({ RESEND_API_KEY: 're_k', EMAIL_FROM: 'commandes@awa.example' })).toEqual({ apiKey: 're_k', from: 'commandes@awa.example' });
    expect(await load({ RESEND_API_KEY: 're_k', EMAIL_FROM: '  Awa Beauty <commandes@awa.example> ' })).toEqual({ apiKey: 're_k', from: 'Awa Beauty <commandes@awa.example>' });
  });
});

describe('senderHint : expéditeur non vérifié (gmail.com…)', () => {
  it('explique la cause probable en français pour un domaine non vérifié', () => {
    const hint = senderHint(403, 'The gmail.com domain is not verified. Please, add and verify your domain on https://resend.com/domains');
    expect(hint).toContain('EMAIL_FROM');
    expect(hint).toContain('onboarding@resend.dev');
  });
  it('ne dit rien pour les autres erreurs', () => {
    expect(senderHint(500, 'domain')).toBe('');
    expect(senderHint(403, 'Invalid API key')).toBe('');
  });
  it('apparaît dans l’erreur du transport', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(403, { name: 'validation_error', message: 'The gmail.com domain is not verified.' }));
    const failure = await failureOf(createResendTransport('re_test_key', fetchMock as unknown as typeof fetch).send(email()));
    expect(failure.message).toContain('EMAIL_FROM');
  });
});

describe('classifyFailure : ce que veut dire un 403 de Resend', () => {
  const cases: [number | null, string | null, string, EmailFailureReason][] = [
    [403, 'validation_error', 'The gmail.com domain is not verified. Please, add and verify your domain.', 'domain_not_verified'],
    [403, 'validation_error', 'The meerakinks.com domain is not verified. Please, add and verify your domain on https://resend.com/domains', 'domain_not_verified'],
    // Le message du mode test parle AUSSI de vérifier un domaine : il doit rester classé « mode test ».
    [403, 'validation_error', 'You can only send testing emails to your own email address (a@b.c). To send emails to other recipients, please verify a domain at resend.com/domains.', 'testing_recipient_only'],
    [401, 'validation_error', 'API key is invalid', 'api_key_invalid'],
    [401, 'missing_api_key', 'Missing API Key', 'api_key_invalid'],
    [403, 'invalid_api_key', 'API key is invalid', 'api_key_invalid'],
    [403, 'restricted_api_key', 'API key is not active', 'api_key_restricted'],
    [401, 'restricted_api_key', 'This API key is restricted to only send emails.', 'api_key_restricted'],
    [403, 'suspended_api_key', 'This API key is suspended', 'api_key_suspended'],
    [429, 'rate_limit_exceeded', 'Too many requests', 'rate_limited'],
    [500, 'application_error', 'Oups', 'other'],
    [403, 'validation_error', 'Autre refus', 'other'],
    [null, 'timeout', '', 'timeout'],
    [null, 'network', '', 'network'],
  ];
  it.each(cases)('HTTP %s / %s → %s', (status, code, detail, expected) => {
    expect(classifyFailure(status, code, detail)).toBe(expected);
  });

  it('le transport la renseigne sur l’erreur (domaine, clé, réseau)', async () => {
    const domain = await failureOf(createResendTransport('re_k', vi.fn().mockResolvedValue(reply(403, { name: 'validation_error', message: 'The gmail.com domain is not verified.' })) as unknown as typeof fetch).send(email()));
    expect(domain.reason).toBe('domain_not_verified');
    const key = await failureOf(createResendTransport('re_k', vi.fn().mockResolvedValue(reply(401, { name: 'validation_error', message: 'API key is invalid' })) as unknown as typeof fetch).send(email()));
    expect(key.reason).toBe('api_key_invalid');
    const network = await failureOf(createResendTransport('re_k', vi.fn().mockRejectedValue(new TypeError('fetch failed')) as unknown as typeof fetch).send(email()));
    expect(network.reason).toBe('network');
    const timeout = await failureOf(createResendTransport('re_k', vi.fn().mockRejectedValue(Object.assign(new Error('t'), { name: 'TimeoutError' })) as unknown as typeof fetch).send(email()));
    expect(timeout.reason).toBe('timeout');
  });

  it('une erreur construite à la main (4 arguments) reste « other »', () => {
    expect(new EmailSendError('x', true, 503, 'application_error').reason).toBe('other');
  });
});

describe('transport Resend — en-têtes personnalisés et envoi par lot (newsletter)', () => {
  const batchEmail = (to: string) => ({
    from: 'Meëra Kinks <commandes@meerakinks.com>',
    to,
    subject: '−20 % sur Nos soins',
    html: '<p>Offre</p>',
    text: 'Offre',
    headers: { 'List-Unsubscribe': '<https://meerakinks.com/api/v1/newsletter/unsubscribe?token=abc>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  });

  it('un e-mail simple transmet les en-têtes personnalisés (List-Unsubscribe) tels quels ; sans en-têtes, le corps est inchangé', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(200, { id: 'msg_1' }));
    const transport = createResendTransport('re_test_key', fetchMock as unknown as typeof fetch);
    await transport.send(email({ headers: { 'List-Unsubscribe': '<https://x.example/u>' } }));
    expect(JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string).headers).toEqual({ 'List-Unsubscribe': '<https://x.example/u>' });
    await transport.send(email());
    expect(JSON.parse((fetchMock.mock.calls[1] as [string, RequestInit])[1].body as string)).not.toHaveProperty('headers');
  });

  it('sendBatch : POST /emails/batch avec un tableau, UNE clé d’idempotence pour le lot, et les identifiants dans l’ordre', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(200, { data: [{ id: 'a' }, { id: 'b' }] }));
    const result = await createResendTransport('re_test_key', fetchMock as unknown as typeof fetch).sendBatch!([batchEmail('un@example.com'), batchEmail('deux@example.com')], { idempotencyKey: 'nl:camp:abc' });
    expect(result).toEqual({ ids: ['a', 'b'] });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails/batch');
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe('nl:camp:abc');
    const body = JSON.parse(init.body as string) as Array<Record<string, unknown>>;
    expect(body).toHaveLength(2);
    expect(body[0]).toMatchObject({ to: ['un@example.com'], headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } });
    expect(body[1]).toMatchObject({ to: ['deux@example.com'] });
  });

  it('sendBatch : lot vide sans appel ; plus de 100 e-mails refusé sans appel', async () => {
    const fetchMock = vi.fn();
    const transport = createResendTransport('re_test_key', fetchMock as unknown as typeof fetch);
    expect(await transport.sendBatch!([], { idempotencyKey: 'k' })).toEqual({ ids: [] });
    const failure = await failureOf(transport.sendBatch!(Array.from({ length: 101 }, (_, index) => batchEmail(`a${index}@example.com`)), { idempotencyKey: 'k' }));
    expect(failure.retryable).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sendBatch : réponse illisible ou incomplète = erreur réessayable (jamais « envoyé » à tort)', async () => {
    for (const body of [{}, { data: [{ id: 'a' }] }, { data: [{ id: 'a' }, {}] }, null]) {
      const fetchMock = vi.fn().mockResolvedValue(reply(200, body));
      const failure = await failureOf(createResendTransport('re_test_key', fetchMock as unknown as typeof fetch).sendBatch!([batchEmail('un@example.com'), batchEmail('deux@example.com')], { idempotencyKey: 'k' }));
      expect(failure.retryable).toBe(true);
      expect(failure.code).toBe('bad_response');
    }
  });

  it('sendBatch : une erreur de validation (422) est DÉFINITIVE, une panne (503) est réessayable ; la clé n’apparaît jamais dans le message', async () => {
    const rejected = vi.fn().mockResolvedValue(reply(422, { name: 'validation_error', message: 'Invalid `to` field re_secret_key_123' }));
    const definitive = await failureOf(createResendTransport('re_test_key', rejected as unknown as typeof fetch).sendBatch!([batchEmail('mauvaise')], { idempotencyKey: 'k' }));
    expect(definitive.retryable).toBe(false);
    expect(definitive.message).not.toContain('re_secret_key_123');
    const down = vi.fn().mockResolvedValue(reply(503, { name: 'application_error', message: 'indisponible' }));
    expect((await failureOf(createResendTransport('re_test_key', down as unknown as typeof fetch).sendBatch!([batchEmail('a@example.com')], { idempotencyKey: 'k' }))).retryable).toBe(true);
  });
});
