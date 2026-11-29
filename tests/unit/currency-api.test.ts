import { afterEach, describe, expect, it, vi } from 'vitest';
import { FIXED_RATES } from '@/lib/currency';
import { EXCHANGE_RATES_URL, getExchangeRates } from '@/server/services/exchange-rates';

const okPayload = { result: 'success', time_last_update_utc: 'Sun, 29 Nov 2026 00:00:01 +0000', rates: { EUR: 1, USD: 1.2, MAD: 10.9, CAD: 1.6, NGN: 1750 } };
const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('taux de change (service)', () => {
  it('interroge la source (base euro) et garde la réponse 12 heures', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(okPayload));
    const rates = await getExchangeRates(fetchMock as unknown as typeof fetch);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { next?: { revalidate?: number } }];
    expect(url).toBe(EXCHANGE_RATES_URL);
    expect(init.next?.revalidate).toBe(12 * 60 * 60);
    expect(rates.perFcfa.USD).toBeGreaterThan(0);
    expect(rates.perFcfa.EUR).toBe(FIXED_RATES.perFcfa.EUR);
  });

  it('source en panne (erreur HTTP, réseau, JSON invalide) : seulement FCFA et euro, rien d’inventé', async () => {
    for (const failing of [
      async () => jsonResponse({}, 503),
      async () => {
        throw new Error('réseau');
      },
      async () => new Response('pas du json', { status: 200 }),
    ]) {
      const rates = await getExchangeRates(failing as unknown as typeof fetch);
      expect(rates.perFcfa).toEqual(FIXED_RATES.perFcfa);
    }
  });
});

describe('GET /api/v1/currency', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function call(country: string | null, fetchImpl: () => Promise<Response>) {
    vi.stubGlobal('fetch', vi.fn(fetchImpl));
    const { GET } = await import('@/app/api/v1/currency/route');
    const headers = new Headers(country ? { 'x-vercel-ip-country': country } : {});
    const response = await GET(new Request('https://boutique.test/api/v1/currency', { headers }), undefined);
    return { response, body: (await response.json()) as { ok: boolean; data: { suggested: string | null; from: string | null; rates: { perFcfa: Record<string, number> } } } };
  }

  it('visiteur en France : propose l’euro, avec « la France »', async () => {
    const { response, body } = await call('FR', async () => jsonResponse(okPayload));
    expect(body.ok).toBe(true);
    expect(body.data.suggested).toBe('EUR');
    expect(body.data.from).toBe('la France');
    expect(body.data.rates.perFcfa.EUR).toBeGreaterThan(0);
  });

  it('visiteur au Maroc : propose le dirham ; aux États-Unis : le dollar', async () => {
    expect((await call('MA', async () => jsonResponse(okPayload))).body.data.suggested).toBe('MAD');
    expect((await call('US', async () => jsonResponse(okPayload))).body.data.suggested).toBe('USD');
  });

  it('visiteur en Côte d’Ivoire, au Cameroun ou dans un pays inconnu : aucune proposition', async () => {
    for (const country of ['CI', 'CM', 'JP', null]) {
      const { body } = await call(country, async () => jsonResponse(okPayload));
      expect(body.data.suggested, String(country)).toBeNull();
      expect(body.data.from).toBeNull();
    }
  });

  it('source de taux en panne : le Maroc n’est pas proposé (pas de taux), la France l’est (parité fixe)', async () => {
    const down = async () => jsonResponse({}, 503);
    expect((await call('MA', down)).body.data.suggested).toBeNull();
    expect((await call('FR', down)).body.data.suggested).toBe('EUR');
  });

  it('la réponse ne contient ni le pays ni l’adresse du visiteur, et n’est jamais mise en cache partagé', async () => {
    const { response, body } = await call('FR', async () => jsonResponse(okPayload));
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(JSON.stringify(body)).not.toMatch(/"FR"|country|ip/i);
  });
});
