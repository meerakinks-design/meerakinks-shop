import { describe, expect, it, vi } from 'vitest';
import { collectCloudinary } from '@/server/services/monitoring/cloudinary';
import { describeHttpStatus, ProviderError, providerFetch, safeMessage } from '@/server/services/monitoring/http';
import { collectNeon } from '@/server/services/monitoring/neon';
import { collectResend, startOfUtcDay, startOfUtcMonth } from '@/server/services/monitoring/resend';
import type { CollectContext, CollectorDb, CollectorEnv } from '@/server/services/monitoring/types';
import { collectVercel, parseVercelCharges } from '@/server/services/monitoring/vercel';

const NOW = new Date('2026-12-01T10:00:00Z');
const NO_ENV: CollectorEnv = {
  NEON_API_KEY: undefined,
  NEON_PROJECT_ID: undefined,
  VERCEL_TOKEN: undefined,
  VERCEL_TEAM_ID: undefined,
  CLOUDINARY_CLOUD_NAME: undefined,
  CLOUDINARY_API_KEY: undefined,
  CLOUDINARY_API_SECRET: undefined,
  RESEND_API_KEY: undefined,
  EMAIL_FROM: undefined,
};

const reply = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

function makeContext(overrides: { env?: Partial<CollectorEnv>; db?: Partial<CollectorDb>; fetchImpl?: (url: string, init: RequestInit) => Promise<Response> } = {}) {
  const fetchImpl = vi.fn(overrides.fetchImpl ?? (async () => reply(200, {})));
  const db: CollectorDb = {
    databaseSizeBytes: async () => 412_000_000,
    countSentEmails: async () => 0,
    countFailedEmails: async () => 0,
    ...overrides.db,
  };
  const context: CollectContext = {
    now: NOW,
    env: { ...NO_ENV, ...overrides.env },
    db,
    fetchImpl: fetchImpl as unknown as typeof fetch,
    timeoutMs: 1000,
    retries: 1,
    retryWaitMs: 0,
    sleep: async () => undefined,
  };
  return { context, fetchImpl };
}

describe('providerFetch', () => {
  it('reprend une fois après un 503 puis réussit', async () => {
    let calls = 0;
    const { context, fetchImpl } = makeContext({ fetchImpl: async () => (++calls === 1 ? reply(503, 'oups') : reply(200, '{"ok":true}')) });
    const result = await providerFetch('https://exemple.test/x', {}, context);
    expect(result.text).toBe('{"ok":true}');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  it('ne reprend pas après une réponse 4xx (une clé refusée ne s’arrange pas en réessayant)', async () => {
    const { context, fetchImpl } = makeContext({ fetchImpl: async () => reply(401, 'secret-dans-le-corps') });
    await expect(providerFetch('https://exemple.test/x', {}, context)).rejects.toThrow('Clé refusée');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('reprend après un 429 et finit par l’annoncer', async () => {
    const { context, fetchImpl } = makeContext({ fetchImpl: async () => reply(429, '') });
    await expect(providerFetch('https://exemple.test/x', {}, context)).rejects.toThrow('HTTP 429');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  it('distingue un délai dépassé d’un fournisseur injoignable', async () => {
    const timeout = makeContext({ fetchImpl: async () => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }); } });
    await expect(providerFetch('https://exemple.test/x', {}, timeout.context)).rejects.toThrow('pas répondu');
    const down = makeContext({ fetchImpl: async () => { throw new TypeError('fetch failed'); } });
    await expect(providerFetch('https://exemple.test/x', {}, down.context)).rejects.toThrow('injoignable');
  });
  it('ne laisse jamais passer l’adresse, la clé ni le corps dans le message d’erreur', async () => {
    const { context } = makeContext({ fetchImpl: async () => reply(500, 'cle-super-secrete') });
    try {
      await providerFetch('https://exemple.test/x?token=cle-super-secrete', { headers: { Authorization: 'Bearer cle-super-secrete' } }, context);
      throw new Error('aurait dû lever');
    } catch (error) {
      expect(error instanceof ProviderError).toBe(true);
      expect((error as Error).message).not.toContain('cle-super-secrete');
      expect((error as Error).message).not.toContain('exemple.test');
    }
  });
  it('safeMessage masque toute erreur qui n’est pas une ProviderError', () => {
    expect(safeMessage(new Error('mot-de-passe-123'))).not.toContain('mot-de-passe-123');
    expect(safeMessage(new ProviderError('Message prévu.'))).toBe('Message prévu.');
    expect(describeHttpStatus(404)).toContain('404');
  });
});

describe('collecteur Neon', () => {
  it('sans clé d’API : la taille de la base seule, et une indication pour le reste', async () => {
    const { context, fetchImpl } = makeContext();
    const report = await collectNeon(context);
    expect(report.state).toBe('ok');
    expect(report.readings).toEqual([{ metric: 'storage_bytes', used: 412_000_000, limit: 1_000_000_000, unit: 'bytes', source: 'DATABASE' }]);
    expect(report.message).toContain('NEON_API_KEY');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('avec l’API : heures de calcul (secondes ÷ 3 600) et transfert', async () => {
    const { context, fetchImpl } = makeContext({
      env: { NEON_API_KEY: 'cle-neon', NEON_PROJECT_ID: 'proj-1' },
      fetchImpl: async () => reply(200, { project: { id: 'proj-1', compute_time_seconds: 45_000, data_transfer_bytes: 2_500_000_000 } }),
    });
    const report = await collectNeon(context);
    expect(report.state).toBe('ok');
    expect(report.message).toBeNull();
    expect(report.readings.map((reading) => reading.metric)).toEqual(['storage_bytes', 'compute_cu_hours', 'transfer_bytes']);
    expect(report.readings[1]).toEqual({ metric: 'compute_cu_hours', used: 12.5, limit: 100, unit: 'hours', source: 'API' });
    expect(report.readings[2]).toEqual({ metric: 'transfer_bytes', used: 2_500_000_000, limit: 5_000_000_000, unit: 'bytes', source: 'API' });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://console.neon.tech/api/v2/projects/proj-1');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer cle-neon');
  });

  it('clé refusée : état partiel, la taille reste lisible, la clé n’apparaît nulle part', async () => {
    const { context } = makeContext({ env: { NEON_API_KEY: 'cle-neon', NEON_PROJECT_ID: 'proj-1' }, fetchImpl: async () => reply(401, 'cle-neon') });
    const report = await collectNeon(context);
    expect(report.state).toBe('partial');
    expect(report.readings).toHaveLength(1);
    expect(report.message).toContain('Clé refusée');
    expect(JSON.stringify(report)).not.toContain('cle-neon');
  });

  it('API qui ne renvoie pas les heures de calcul : partiel, pas de valeur inventée', async () => {
    const { context } = makeContext({ env: { NEON_API_KEY: 'k', NEON_PROJECT_ID: 'p' }, fetchImpl: async () => reply(200, { project: { data_transfer_bytes: 10 } }) });
    const report = await collectNeon(context);
    expect(report.state).toBe('partial');
    expect(report.readings.map((reading) => reading.metric)).toEqual(['storage_bytes', 'transfer_bytes']);
  });

  it('réponse illisible : partiel', async () => {
    const { context } = makeContext({ env: { NEON_API_KEY: 'k', NEON_PROJECT_ID: 'p' }, fetchImpl: async () => reply(200, 'pas du json') });
    expect((await collectNeon(context)).state).toBe('partial');
  });

  it('base illisible et pas d’API : erreur, aucune lecture', async () => {
    const { context } = makeContext({ db: { databaseSizeBytes: async () => { throw new Error('boom'); } } });
    const report = await collectNeon(context);
    expect(report.state).toBe('error');
    expect(report.readings).toEqual([]);
  });
});

describe('collecteur Cloudinary', () => {
  const ENV = { CLOUDINARY_CLOUD_NAME: 'mon-compte', CLOUDINARY_API_KEY: 'cle', CLOUDINARY_API_SECRET: 'secret' };
  const PAYLOAD = {
    plan: 'Free',
    last_updated: '2026-12-01',
    credits: { usage: 3.42, limit: 25, used_percent: 13.68 },
    storage: { usage: 412_345_678, credits_usage: 0.4 },
    bandwidth: { usage: 1_234_567_890, credits_usage: 1.2 },
    transformations: { usage: 1800, credits_usage: 1.8 },
  };

  it('non configuré : liste les variables manquantes, sans appeler Cloudinary', async () => {
    const { context, fetchImpl } = makeContext({ env: { CLOUDINARY_CLOUD_NAME: 'mon-compte' } });
    const report = await collectCloudinary(context);
    expect(report.state).toBe('not_configured');
    expect(report.message).toContain('CLOUDINARY_API_KEY');
    expect(report.message).toContain('CLOUDINARY_API_SECRET');
    expect(report.message).not.toContain('CLOUDINARY_CLOUD_NAME');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('lit les crédits, le stockage, la bande passante et les transformations', async () => {
    const { context, fetchImpl } = makeContext({ env: ENV, fetchImpl: async () => reply(200, PAYLOAD) });
    const report = await collectCloudinary(context);
    expect(report.state).toBe('ok');
    expect(report.readings).toEqual([
      { metric: 'credits', used: 3.42, limit: 25, unit: 'credits', source: 'API' },
      { metric: 'storage_bytes', used: 412_345_678, limit: null, unit: 'bytes', source: 'API' },
      { metric: 'bandwidth_bytes', used: 1_234_567_890, limit: null, unit: 'bytes', source: 'API' },
      { metric: 'transformations', used: 1800, limit: null, unit: 'count', source: 'API' },
    ]);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.cloudinary.com/v1_1/mon-compte/usage');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from('cle:secret').toString('base64')}`);
  });

  it('prend la limite du compte dans la réponse, et la constante seulement si elle manque', async () => {
    const withLimit = makeContext({ env: ENV, fetchImpl: async () => reply(200, { ...PAYLOAD, credits: { usage: 1, limit: 50 } }) });
    expect((await collectCloudinary(withLimit.context)).readings[0]?.limit).toBe(50);
    const without = makeContext({ env: ENV, fetchImpl: async () => reply(200, { ...PAYLOAD, credits: { usage: 1 } }) });
    expect((await collectCloudinary(without.context)).readings[0]?.limit).toBe(25);
  });

  it('identifiants refusés : erreur sans fuite du secret', async () => {
    const { context } = makeContext({ env: ENV, fetchImpl: async () => reply(401, 'secret') });
    const report = await collectCloudinary(context);
    expect(report.state).toBe('error');
    expect(report.message).toContain('Clé refusée');
    expect(JSON.stringify(report)).not.toContain('secret');
  });

  it('réponse sans crédits ou illisible : erreur', async () => {
    const noCredits = makeContext({ env: ENV, fetchImpl: async () => reply(200, { plan: 'Free' }) });
    expect((await collectCloudinary(noCredits.context)).state).toBe('error');
    const garbage = makeContext({ env: ENV, fetchImpl: async () => reply(200, '<html>') });
    expect((await collectCloudinary(garbage.context)).state).toBe('error');
  });
});

describe('collecteur Resend (comptage dans notre base)', () => {
  it('compte aujourd’hui, ce mois-ci et les abandons, sur des jours et mois UTC', async () => {
    const countSentEmails = vi.fn(async (since: Date) => (since.getUTCDate() === 1 && since.getUTCHours() === 0 && since.toISOString() === '2026-12-01T00:00:00.000Z' ? 12 : 0));
    const countFailedEmails = vi.fn(async () => 2);
    const { context } = makeContext({ env: { RESEND_API_KEY: 're_x', EMAIL_FROM: 'a@b.ci' }, db: { countSentEmails, countFailedEmails } });
    const report = await collectResend(context);
    expect(report.state).toBe('ok');
    expect(report.message).toBeNull();
    expect(report.readings).toEqual([
      { metric: 'emails_day', used: 12, limit: 100, unit: 'count', source: 'LOCAL_COUNT' },
      { metric: 'emails_month', used: 12, limit: 3000, unit: 'count', source: 'LOCAL_COUNT' },
      { metric: 'emails_failed_month', used: 2, limit: null, unit: 'count', source: 'LOCAL_COUNT' },
    ]);
    expect(countSentEmails).toHaveBeenCalledWith(new Date('2026-12-01T00:00:00.000Z'));
    expect(countFailedEmails).toHaveBeenCalledWith(new Date('2026-12-01T00:00:00.000Z'));
  });

  it('distingue le jour du mois', async () => {
    const seen: string[] = [];
    const { context } = makeContext({ db: { countSentEmails: async (since) => { seen.push(since.toISOString()); return 0; } } });
    await collectResend({ ...context, now: new Date('2026-12-17T23:59:59Z') });
    expect(seen).toEqual(['2026-12-17T00:00:00.000Z', '2026-12-01T00:00:00.000Z']);
    expect(startOfUtcDay(new Date('2026-12-17T23:59:59Z')).toISOString()).toBe('2026-12-17T00:00:00.000Z');
    expect(startOfUtcMonth(new Date('2026-12-17T23:59:59Z')).toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('prévient quand Resend n’est pas configuré, mais compte quand même', async () => {
    const { context } = makeContext();
    const report = await collectResend(context);
    expect(report.state).toBe('ok');
    expect(report.message).toContain('RESEND_API_KEY');
  });

  it('erreur de base : état erreur, aucune lecture inventée', async () => {
    const { context } = makeContext({ db: { countSentEmails: async () => { throw new Error('db'); } } });
    const report = await collectResend(context);
    expect(report.state).toBe('error');
    expect(report.readings).toEqual([]);
  });
});

describe('collecteur Vercel', () => {
  const line = (row: Record<string, unknown>) => JSON.stringify(row);
  const JSONL = [
    line({ ChargeCategory: 'Usage', ChargeDescription: 'Fast Data Transfer', ConsumedQuantity: 12.5, ConsumedUnit: 'GB' }),
    line({ ChargeCategory: 'Usage', ChargeDescription: 'Fast Data Transfer', ConsumedQuantity: 2.5, ConsumedUnit: 'GB' }),
    line({ ChargeCategory: 'Usage', ChargeDescription: 'Edge Requests', ConsumedQuantity: 250_000, ConsumedUnit: 'Requests' }),
    line({ ChargeCategory: 'Usage', ServiceName: 'Functions', ChargeDescription: 'Function Invocations', ConsumedQuantity: 0.2, ConsumedUnit: '1M' }),
    line({ ChargeCategory: 'Purchase', ChargeDescription: 'Fast Data Transfer', ConsumedQuantity: 999, ConsumedUnit: 'GB' }),
    line({ ChargeCategory: 'Usage', ChargeDescription: 'Image Optimization', ConsumedQuantity: 5, ConsumedUnit: 'Images' }),
    line({ ChargeCategory: 'Usage', ChargeDescription: 'Fast Data Transfer', ConsumedQuantity: 5, ConsumedUnit: 'parsecs' }),
    '',
    'ligne qui n’est pas du json',
  ].join('\n');

  it('additionne les lignes d’usage reconnues et ignore le reste', () => {
    expect(parseVercelCharges(JSONL)).toEqual([
      { metric: 'fast_data_transfer_bytes', used: 15_000_000_000, limit: 100_000_000_000, unit: 'bytes', source: 'API' },
      { metric: 'cdn_requests', used: 250_000, limit: 1_000_000, unit: 'count', source: 'API' },
      { metric: 'function_invocations', used: 200_000, limit: 1_000_000, unit: 'count', source: 'API' },
    ]);
  });
  it('ne devine jamais une unité inconnue', () => {
    expect(parseVercelCharges(line({ ChargeCategory: 'Usage', ChargeDescription: 'Fast Data Transfer', ConsumedQuantity: 5, ConsumedUnit: 'parsecs' }))).toEqual([]);
    expect(parseVercelCharges('')).toEqual([]);
  });
  it('convertit les unités binaires en octets', () => {
    const [reading] = parseVercelCharges(line({ ChargeCategory: 'Usage', ChargeDescription: 'Fast Data Transfer', ConsumedQuantity: 1, ConsumedUnit: 'GiB' }));
    expect(reading?.used).toBe(1_073_741_824);
  });

  it('sans jeton : non configuré, saisie manuelle proposée, aucun appel', async () => {
    const { context, fetchImpl } = makeContext();
    const report = await collectVercel(context);
    expect(report.state).toBe('not_configured');
    expect(report.message).toContain('à la main');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('avec jeton : lit depuis le début du mois, filtre par équipe, envoie le jeton en en-tête', async () => {
    const { context, fetchImpl } = makeContext({ env: { VERCEL_TOKEN: 'jeton', VERCEL_TEAM_ID: 'team_1' }, fetchImpl: async () => reply(200, JSONL) });
    const report = await collectVercel(context);
    expect(report.state).toBe('ok');
    expect(report.readings).toHaveLength(3);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe('https://api.vercel.com/v1/billing/charges');
    expect(parsed.searchParams.get('from')).toBe('2026-12-01T00:00:00.000Z');
    expect(parsed.searchParams.get('to')).toBe(NOW.toISOString());
    expect(parsed.searchParams.get('teamId')).toBe('team_1');
    expect(url).not.toContain('jeton');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jeton');
  });

  it('une mesure manquante dans la réponse : partiel', async () => {
    const { context } = makeContext({ env: { VERCEL_TOKEN: 'j' }, fetchImpl: async () => reply(200, line({ ChargeCategory: 'Usage', ChargeDescription: 'Edge Requests', ConsumedQuantity: 10, ConsumedUnit: 'Requests' })) });
    const report = await collectVercel(context);
    expect(report.state).toBe('partial');
    expect(report.readings).toHaveLength(1);
  });

  it('réponse sans aucune ligne reconnue : partiel avec la marche à suivre', async () => {
    const { context } = makeContext({ env: { VERCEL_TOKEN: 'j' }, fetchImpl: async () => reply(200, '') });
    const report = await collectVercel(context);
    expect(report.state).toBe('partial');
    expect(report.message).toContain('à la main');
  });

  it('404 avec équipe : dit de vérifier VERCEL_TEAM_ID, sans fuite du jeton', async () => {
    const { context } = makeContext({ env: { VERCEL_TOKEN: 'jeton-secret', VERCEL_TEAM_ID: 'prj_mauvais' }, fetchImpl: async () => reply(404, 'jeton-secret') });
    const report = await collectVercel(context);
    expect(report.state).toBe('error');
    expect(report.message).toContain('VERCEL_TEAM_ID est inconnu');
    expect(report.message).toContain('saisie manuelle');
    expect(JSON.stringify(report)).not.toContain('jeton-secret');
  });

  it('404 sans équipe : dit de renseigner VERCEL_TEAM_ID', async () => {
    const { context } = makeContext({ env: { VERCEL_TOKEN: 'j' }, fetchImpl: async () => reply(404, '') });
    const report = await collectVercel(context);
    expect(report.state).toBe('error');
    expect(report.message).toContain('Pas de VERCEL_TEAM_ID');
  });

  it('API refusée (offre Hobby) : erreur lisible et saisie manuelle toujours possible, sans fuite du jeton', async () => {
    const { context } = makeContext({ env: { VERCEL_TOKEN: 'jeton-secret' }, fetchImpl: async () => reply(403, 'jeton-secret') });
    const report = await collectVercel(context);
    expect(report.state).toBe('error');
    expect(report.message).toContain('saisie manuelle');
    expect(JSON.stringify(report)).not.toContain('jeton-secret');
  });
});
