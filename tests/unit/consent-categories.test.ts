import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONSENT_CATEGORY_COOKIES,
  CONSENT_COOKIE_DAYS,
  CONSENT_COOKIE_NAME,
  PREFERENCES_COOKIE_NAME,
  mayReadPreferences,
  mayWritePreferences,
  readChoiceFromCookieHeader,
  readConsentFromCookieHeader,
  readPreferencesFromCookieHeader,
  serializeChoiceCookie,
  serializeConsentCookie,
} from '@/lib/consent';
import { CURRENCY_CHECKED_KEY, CURRENCY_COOKIE_NAME } from '@/lib/currency';

// Consentement PAR CATÉGORIE (lot 3) : nécessaires, préférences (devise, langue), mesure d'audience. Aucune dépendance au navigateur réel.

describe('cookies de consentement : deux noms, un seul format', () => {
  it('le cookie de la mesure d’audience garde son nom d’origine (les visiteurs d’avant ne revoient pas la bannière)', () => {
    expect(CONSENT_COOKIE_NAME).toBe('boutique_consent');
    expect(PREFERENCES_COOKIE_NAME).toBe('boutique_consent_prefs');
    expect(CONSENT_CATEGORY_COOKIES).toEqual({ analytics: 'boutique_consent', preferences: 'boutique_consent_prefs' });
  });

  it('chaque catégorie se lit indépendamment dans l’en-tête Cookie', () => {
    const header = 'a=1; boutique_consent=granted; boutique_consent_prefs=denied; b=2';
    expect(readConsentFromCookieHeader(header)).toBe('granted');
    expect(readPreferencesFromCookieHeader(header)).toBe('denied');
    expect(readConsentFromCookieHeader('boutique_consent_prefs=granted')).toBeNull(); // pas de confusion de préfixe
    expect(readPreferencesFromCookieHeader('boutique_consent=granted')).toBeNull();
    expect(readChoiceFromCookieHeader('autre', 'autre=denied')).toBe('denied');
    expect(readPreferencesFromCookieHeader('boutique_consent_prefs=peut-etre')).toBeNull();
    expect(readPreferencesFromCookieHeader(null)).toBeNull();
    expect(readPreferencesFromCookieHeader('')).toBeNull();
  });

  it('même forme et même durée pour les deux cookies (180 jours, Lax, Secure en HTTPS)', () => {
    const attributes = (raw: string) => raw.split('; ').slice(1).sort();
    expect(attributes(serializeChoiceCookie(PREFERENCES_COOKIE_NAME, 'granted', { secure: true }))).toEqual(attributes(serializeConsentCookie('granted', { secure: true })));
    const prefs = serializeChoiceCookie(PREFERENCES_COOKIE_NAME, 'denied', { secure: true });
    expect(prefs.startsWith('boutique_consent_prefs=denied;')).toBe(true);
    expect(prefs).toContain(`Max-Age=${CONSENT_COOKIE_DAYS * 24 * 60 * 60}`);
    expect(prefs).toContain('SameSite=Lax');
    expect(prefs).toContain('Secure');
    expect(serializeChoiceCookie(PREFERENCES_COOKIE_NAME, 'denied', { secure: false })).not.toContain('Secure');
    expect(serializeConsentCookie('granted', { secure: false }).startsWith('boutique_consent=granted;')).toBe(true);
  });
});

describe('règle de lecture et d’écriture des préférences', () => {
  it('« granted » lit ET écrit ; « denied » ne fait ni l’un ni l’autre ; « unset » conserve ce qui existe mais n’écrit rien de nouveau', () => {
    expect([mayReadPreferences('granted'), mayWritePreferences('granted')]).toEqual([true, true]);
    expect([mayReadPreferences('denied'), mayWritePreferences('denied')]).toEqual([false, false]);
    expect([mayReadPreferences('unset'), mayWritePreferences('unset')]).toEqual([true, false]);
    expect([mayReadPreferences('pending'), mayWritePreferences('pending')]).toEqual([true, false]); // « pending » : l'appelant attend avant d'agir
  });
});

// ---------- Navigateur simulé (le projet teste sans jsdom) ----------

function installBrowser(options: { cookiesBlocked?: boolean; cookies?: Record<string, string>; storage?: Record<string, string>; hostname?: string } = {}) {
  const jar = new Map<string, string>(Object.entries(options.cookies ?? {}));
  const storage = new Map<string, string>(Object.entries(options.storage ?? {}));
  const events = new EventTarget();
  const fakeDocument = {
    get cookie() {
      return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
    },
    set cookie(raw: string) {
      if (options.cookiesBlocked) return;
      const [pair = '', ...attributes] = raw.split(';').map((part) => part.trim());
      const separator = pair.indexOf('=');
      const name = pair.slice(0, separator);
      const value = pair.slice(separator + 1);
      const expired = attributes.includes('Max-Age=0') || attributes.some((attribute) => attribute.startsWith('expires=Thu, 01 Jan 1970'));
      if (expired) jar.delete(name);
      else jar.set(name, value);
    },
    getElementById: () => null,
  };
  const fakeStorage = {
    removeItem: (key: string) => void storage.delete(key),
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
  };
  vi.stubGlobal('document', fakeDocument);
  vi.stubGlobal('location', { protocol: 'https:', hostname: options.hostname ?? 'meerakinks.com' });
  vi.stubGlobal('window', {
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
    localStorage: fakeStorage,
    sessionStorage: fakeStorage,
  });
  return { jar, storage, events };
}

async function loadConsent() {
  vi.resetModules();
  return import('@/lib/consent');
}

describe('préférences dans le navigateur', () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it('côté serveur : « pending » pour le rendu, aucun effet sans navigateur', async () => {
    const consent = await loadConsent();
    expect(consent.getServerPreferencesSnapshot()).toBe('pending');
    expect(consent.readPreferencesConsent()).toBeNull();
    expect(consent.getPreferencesSnapshot()).toBe('unset');
    expect(consent.setPreferencesConsent('granted')).toEqual({ translationCleared: false });
    expect(consent.clearPreferencesBrowserData()).toEqual({ translationCleared: false });
  });

  it('visiteur d’AVANT la mise à jour : sa mesure d’audience est conservée, ses préférences sont « unset » (il ne revoit pas la bannière)', async () => {
    installBrowser({ cookies: { [CONSENT_COOKIE_NAME]: 'granted', [CURRENCY_COOKIE_NAME]: 'EUR', googtrans: '/fr/en' } });
    const consent = await loadConsent();
    expect(consent.getConsentSnapshot()).toBe('granted');
    expect(consent.getPreferencesSnapshot()).toBe('unset');
    // sa devise et sa langue déjà choisies ne sont pas effacées : rien n'a été décidé contre elles
    expect(consent.mayReadPreferences(consent.getPreferencesSnapshot())).toBe(true);
  });

  it('« oui » aux préférences : enregistre SON cookie, sans toucher à la mesure d’audience, et prévient les abonnés', async () => {
    const { jar } = installBrowser();
    const consent = await loadConsent();
    const listener = vi.fn();
    consent.subscribeConsent(listener);
    expect(consent.setPreferencesConsent('granted')).toEqual({ translationCleared: false });
    expect(jar.get(PREFERENCES_COOKIE_NAME)).toBe('granted');
    expect(jar.has(CONSENT_COOKIE_NAME)).toBe(false);
    expect(consent.getPreferencesSnapshot()).toBe('granted');
    expect(consent.getConsentSnapshot()).toBe('unset');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('« non » aux préférences : efface la devise, le repère « pays vérifié » et la langue ; le panier et la mesure d’audience ne bougent pas', async () => {
    const { jar, storage } = installBrowser({
      cookies: { [CONSENT_COOKIE_NAME]: 'granted', [CURRENCY_COOKIE_NAME]: 'EUR', googtrans: '/fr/en', boutique_vid: 'abc' },
      storage: { [CURRENCY_CHECKED_KEY]: '1', 'boutique.cart.v1': '{"lines":[]}' },
    });
    const consent = await loadConsent();
    const result = consent.setPreferencesConsent('denied');
    expect(result).toEqual({ translationCleared: true }); // une traduction était active : l'appelant recharge la page
    expect(jar.has(CURRENCY_COOKIE_NAME)).toBe(false);
    expect(jar.has('googtrans')).toBe(false);
    expect(storage.has(CURRENCY_CHECKED_KEY)).toBe(false);
    expect(jar.get(PREFERENCES_COOKIE_NAME)).toBe('denied');
    expect(jar.get(CONSENT_COOKIE_NAME)).toBe('granted');
    expect(jar.get('boutique_vid')).toBe('abc');
    expect(storage.get('boutique.cart.v1')).toBe('{"lines":[]}');
  });

  it('refuser les préférences quand le site est en français : rien à recharger', async () => {
    installBrowser({ cookies: { [CURRENCY_COOKIE_NAME]: 'EUR' } });
    const consent = await loadConsent();
    expect(consent.setPreferencesConsent('denied')).toEqual({ translationCleared: false });
  });

  it('refuser la mesure d’audience NE TOUCHE PAS aux préférences (devise et langue gardées)', async () => {
    const { jar } = installBrowser({ cookies: { [CURRENCY_COOKIE_NAME]: 'EUR', googtrans: '/fr/en', boutique_vid: 'abc' } });
    const consent = await loadConsent();
    consent.setConsent('denied');
    expect(jar.has('boutique_vid')).toBe(false);
    expect(jar.get(CURRENCY_COOKIE_NAME)).toBe('EUR');
    expect(jar.get('googtrans')).toBe('/fr/en');
  });

  it('setConsents : les deux choix d’un coup, chacun indépendant de l’autre', async () => {
    const { jar } = installBrowser();
    const consent = await loadConsent();
    consent.setConsents({ preferences: 'denied', analytics: 'granted' });
    expect(jar.get(CONSENT_COOKIE_NAME)).toBe('granted');
    expect(jar.get(PREFERENCES_COOKIE_NAME)).toBe('denied');
    consent.setConsents({ preferences: 'granted', analytics: 'denied' });
    expect([consent.getConsentSnapshot(), consent.getPreferencesSnapshot()]).toEqual(['denied', 'granted']);
  });

  it('cookies bloqués : le choix sur les préférences vaut pour la page ouverte (repli en mémoire)', async () => {
    installBrowser({ cookiesBlocked: true });
    const consent = await loadConsent();
    consent.setPreferencesConsent('granted');
    expect(consent.getPreferencesSnapshot()).toBe('granted');
  });

  it('effacement sans cookie de langue ni de devise : ne plante pas', async () => {
    installBrowser();
    const consent = await loadConsent();
    expect(consent.clearPreferencesBrowserData()).toEqual({ translationCleared: false });
  });
});
