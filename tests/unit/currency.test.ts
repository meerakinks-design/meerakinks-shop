import { describe, expect, it } from 'vitest';
import {
  CURRENCIES,
  CURRENCY_CODES,
  EUR_FCFA_PEG,
  FIXED_RATES,
  KNOWN_COUNTRIES,
  convertFromFcfa,
  countryCodeFromHeaders,
  countryCurrency,
  countryFrom,
  formatPrice,
  hasRate,
  parseRates,
  ratesFromEurPayload,
  readCurrencyFromCookieHeader,
  serializeCurrencyCookie,
  suggestedCurrency,
} from '@/lib/currency';
import { DIAL_CODES } from '@/lib/shop/phone';

const flat = (text: string) => text.replace(/[  ]/g, ' ');
const payload = { result: 'success', time_last_update_utc: 'Sun, 29 Nov 2026 00:00:01 +0000', rates: { EUR: 1, USD: 1.2, CAD: 1.6, MAD: 10.9, GBP: 0.86, NGN: 1750, GHS: 13, CDF: 3400 } };

describe('pays → devise (cahier P-58 et formulaire de contact)', () => {
  it('les 13 pays d’expédition du cahier sont tous connus', () => {
    for (const iso of ['BF', 'ML', 'NE', 'TG', 'BJ', 'CM', 'CD', 'CG', 'GA', 'GH', 'NG', 'FR', 'CA']) expect(KNOWN_COUNTRIES, iso).toContain(iso);
  });

  it('les pays de la liste du formulaire de contact sont tous connus', () => {
    const fromContactForm: Record<string, string> = {
      '225': 'CI', '226': 'BF', '223': 'ML', '221': 'SN', '224': 'GN', '227': 'NE', '228': 'TG', '229': 'BJ', '233': 'GH', '234': 'NG',
      '231': 'LR', '237': 'CM', '241': 'GA', '242': 'CG', '243': 'CD', '212': 'MA', '216': 'TN', '213': 'DZ', '33': 'FR', '32': 'BE',
      '41': 'CH', '49': 'DE', '39': 'IT', '34': 'ES', '44': 'GB',
    };
    for (const dial of DIAL_CODES) {
      if (dial.code === '1') {
        expect(KNOWN_COUNTRIES).toEqual(expect.arrayContaining(['CA', 'US']));
        continue;
      }
      expect(fromContactForm[dial.code], dial.label).toBeDefined();
      expect(KNOWN_COUNTRIES, dial.label).toContain(fromContactForm[dial.code]);
    }
  });

  it('France → euro, Maroc → dirham, États-Unis → dollar, Canada → dollar canadien', () => {
    expect(countryCurrency('FR')).toBe('EUR');
    expect(countryCurrency('MA')).toBe('MAD');
    expect(countryCurrency('US')).toBe('USD');
    expect(countryCurrency('CA')).toBe('CAD');
    expect(countryCurrency('fr')).toBe('EUR');
  });

  it('un pays de la zone FCFA (Côte d’Ivoire, Cameroun, Gabon…) ne reçoit aucune proposition : il voit déjà des FCFA', () => {
    for (const iso of ['CI', 'BF', 'ML', 'SN', 'NE', 'TG', 'BJ', 'CM', 'GA', 'CG']) {
      expect(countryCurrency(iso), iso).toBe('XOF');
      expect(suggestedCurrency(iso), iso).toBeNull();
    }
  });

  it('un pays inconnu, absent ou mal écrit : pas de proposition, le FCFA reste', () => {
    for (const value of ['JP', 'XX', '', null, undefined]) expect(suggestedCurrency(value as string | null | undefined)).toBeNull();
  });

  it('chaque pays proposé a une devise connue et une phrase « depuis … »', () => {
    for (const iso of KNOWN_COUNTRIES) {
      const code = countryCurrency(iso);
      expect(code && CURRENCY_CODES.includes(code), iso).toBe(true);
      expect(countryFrom(iso), iso).toMatch(/^(la|le|les|l’)\s?\S/);
    }
  });

  it('lit le pays dans l’en-tête de l’hébergeur, et rejette une valeur qui n’est pas un code pays', () => {
    const headers = (value: string | null) => ({ get: (name: string) => (name === 'x-vercel-ip-country' ? value : null) });
    expect(countryCodeFromHeaders(headers('fr'))).toBe('FR');
    expect(countryCodeFromHeaders(headers(' MA '))).toBe('MA');
    expect(countryCodeFromHeaders(headers('<script>'))).toBeNull();
    expect(countryCodeFromHeaders(headers('FRA'))).toBeNull();
    expect(countryCodeFromHeaders(headers(null))).toBeNull();
  });
});

describe('taux de change', () => {
  it('l’euro est à parité FIXE du FCFA (655,957) sans aucun service', () => {
    expect(EUR_FCFA_PEG).toBe(655.957);
    expect(convertFromFcfa(655957, 'EUR', FIXED_RATES)).toBeCloseTo(1000, 6);
    expect(hasRate('EUR', FIXED_RATES)).toBe(true);
    expect(hasRate('USD', FIXED_RATES)).toBe(false);
  });

  it('transforme la réponse de la source (base euro) en taux pour 1 FCFA', () => {
    const rates = ratesFromEurPayload(payload);
    expect(rates.perFcfa.USD).toBeCloseTo(1.2 / 655.957, 10);
    expect(rates.perFcfa.MAD).toBeCloseTo(10.9 / 655.957, 10);
    expect(rates.asOf).toContain('29 Nov 2026');
    expect(hasRate('CHF', rates)).toBe(false); // absente de la réponse : jamais inventée
  });

  it('une réponse invalide ou incomplète ne donne que les taux fixes (aucun taux de secours inventé)', () => {
    for (const bad of [null, undefined, 'x', 42, {}, { result: 'error' }, { result: 'success' }, { result: 'success', rates: null }]) {
      expect(ratesFromEurPayload(bad).perFcfa).toEqual(FIXED_RATES.perFcfa);
    }
    const partial = ratesFromEurPayload({ result: 'success', rates: { USD: 0, CAD: -2, MAD: 'x', GBP: Number.NaN, NGN: Number.POSITIVE_INFINITY, GHS: 13 } });
    expect(Object.keys(partial.perFcfa).sort()).toEqual(['EUR', 'GHS', 'XOF']);
  });

  it('revalide le JSON reçu par le navigateur', () => {
    expect(parseRates({ perFcfa: { USD: 0.0018, EUR: 5, XOF: 9, ZZZ: 1, CAD: 'a' }, asOf: 'hier' }).perFcfa).toEqual({ XOF: 1, EUR: 1 / EUR_FCFA_PEG, USD: 0.0018 });
    expect(parseRates('nimporte quoi')).toEqual(FIXED_RATES);
  });
});

describe('affichage des prix', () => {
  const rates = ratesFromEurPayload(payload);

  it('FCFA par défaut : 8 000 FCFA', () => {
    expect(flat(formatPrice(8000, 'XOF', rates))).toBe('8 000 FCFA');
  });

  it('euro : montant exact à la parité fixe, sans « ≈ »', () => {
    expect(flat(formatPrice(8000, 'EUR', FIXED_RATES))).toBe('12,20 €');
    expect(flat(formatPrice(655957, 'EUR', FIXED_RATES))).toBe('1 000,00 €');
  });

  it('dollar, dirham, naira : taux du marché, donc repère « ≈ » et décimales de la devise', () => {
    expect(flat(formatPrice(8000, 'USD', rates))).toBe('≈ 14,64 $US');
    expect(flat(formatPrice(8000, 'MAD', rates))).toBe('≈ 132,94 MAD');
    expect(flat(formatPrice(8000, 'NGN', rates))).toBe('≈ 21 343 NGN');
  });

  it('sans taux pour la devise choisie, le prix reste en FCFA : jamais de prix inventé', () => {
    expect(flat(formatPrice(8000, 'CHF', rates))).toBe('8 000 FCFA');
    expect(flat(formatPrice(8000, 'USD', FIXED_RATES))).toBe('8 000 FCFA');
    expect(convertFromFcfa(8000, 'USD', FIXED_RATES)).toBeNull();
  });

  it('chaque devise a un nom pour le menu et une phrase pour la proposition', () => {
    for (const code of CURRENCY_CODES) {
      expect(CURRENCIES[code].name.length).toBeGreaterThan(2);
      expect(CURRENCIES[code].plural.length).toBeGreaterThan(2);
    }
    expect(CURRENCIES.EUR.fixed).toBe(true);
    expect(CURRENCIES.USD.fixed).toBe(false);
  });
});

describe('cookie de devise', () => {
  it('se lit dans l’en-tête Cookie et ignore une valeur inconnue', () => {
    expect(readCurrencyFromCookieHeader('a=1; boutique_devise=EUR; b=2')).toBe('EUR');
    expect(readCurrencyFromCookieHeader('boutique_devise=XOF')).toBe('XOF');
    expect(readCurrencyFromCookieHeader('boutique_devise=BTC')).toBeNull();
    expect(readCurrencyFromCookieHeader('boutique_devise=')).toBeNull();
    expect(readCurrencyFromCookieHeader('autre=EUR')).toBeNull();
    expect(readCurrencyFromCookieHeader(null)).toBeNull();
  });

  it('est propre au site, valable un an, Secure seulement en https', () => {
    const https = serializeCurrencyCookie('EUR', { secure: true });
    expect(https).toBe(`boutique_devise=EUR; Path=/; Max-Age=${365 * 24 * 3600}; SameSite=Lax; Secure`);
    expect(serializeCurrencyCookie('MAD', { secure: false })).not.toContain('Secure');
  });
});
