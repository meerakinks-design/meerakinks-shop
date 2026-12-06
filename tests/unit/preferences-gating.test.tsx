import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CATEGORY_TEXTS, PREFERENCES_PROMPT, PREFERENCES_STATUS, bannerText, cookiesSections } from '@/content/cookies';
import { CONSENT_COOKIE_NAME, PREFERENCES_COOKIE_NAME } from '@/lib/consent';
import { CURRENCY_COOKIE_NAME } from '@/lib/currency';

// La devise et la langue dépendent du choix « Préférences » (lot 3). Pas de jsdom : on vérifie le rendu serveur et, pour la logique
// qui ne s'exécute que dans le navigateur (effets), la source elle-même, comme le fait déjà cookie-ui.test.tsx pour Vercel Analytics.

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const { LanguageSelect } = await import('@/components/shop/LanguageSelect');

describe('sélecteur de langue', () => {
  it('au repos : français, aucune demande d’accord affichée', () => {
    const html = renderToStaticMarkup(<LanguageSelect />);
    expect(html).toContain('translate="no"');
    expect(html).not.toContain(PREFERENCES_PROMPT.languageAccept);
    expect(html).not.toContain(PREFERENCES_PROMPT.language);
  });

  it('une autre langue ne s’installe jamais sans « oui » aux préférences : seul « Activer et traduire » écrit le cookie de langue', () => {
    const code = source('src/components/shop/LanguageSelect.tsx');
    const choose = code.slice(code.indexOf('function choose('), code.indexOf('function acceptAndTranslate'));
    // choose() applique tout de suite le français ou une langue avec accord ; sinon il DEMANDE et n'écrit rien
    expect(choose).toContain("value === SOURCE_LANGUAGE || preferences === 'granted'");
    expect(choose).toContain('setAsking(value)');
    expect(code.match(/setPreferencesConsent\('granted'\)/g)?.length).toBe(1);
    const accept = code.slice(code.indexOf('function acceptAndTranslate'));
    expect(accept.indexOf("setPreferencesConsent('granted')")).toBeLessThan(accept.indexOf('apply(asking)'));
  });

  it('préférences refusées : la langue lue est le français, quel que soit le cookie restant', () => {
    const code = source('src/components/shop/LanguageSelect.tsx');
    expect(code).toContain('mayReadPreferences(preferences) ? parseTranslateCookie(document.cookie) : SOURCE_LANGUAGE');
  });
});

describe('Google Traduction', () => {
  it('ne se charge jamais si les préférences sont refusées, et efface un cookie de langue resté d’avant le refus', () => {
    const code = source('src/components/shop/TranslateRuntime.tsx');
    expect(code).toContain('usePreferencesConsent');
    const guard = code.indexOf('mayReadPreferences(preferences)');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(code.indexOf("document.createElement('script')"));
    expect(code).toContain('clearPreferencesBrowserData()');
    expect(code).toContain("if (preferences === 'pending') return;");
    expect(code).toContain('[preferences]');
  });
});

describe('devise d’affichage', () => {
  const code = source('src/components/shop/CurrencyProvider.tsx');

  it('aucun cookie de devise n’est écrit sans « oui » aux préférences (choisir, refuser la proposition) ; rememberChoice le demande explicitement', () => {
    expect(code.match(/if \(persist\) saveCurrency\(/g)?.length).toBe(2);
    expect(code.match(/const persist = mayWritePreferences\(preferencesRef\.current\);/g)?.length).toBe(2);
    const remember = code.slice(code.indexOf('const rememberChoice'));
    expect(remember.indexOf("setPreferencesConsent('granted')")).toBeLessThan(remember.indexOf('saveCurrency(chosenRef.current)'));
  });

  it('le repère « pays déjà vérifié » du navigateur n’est écrit que via markChecked(persist) : en mémoire sans accord', () => {
    const outsideHelper = code.replace(/function markCheckedThisSession\(\)[\s\S]*?\n}\n/, '').replace(/function markChecked\([\s\S]*?\n}\n/, '');
    expect(outsideHelper).not.toMatch(/markCheckedThisSession\(\)/);
    expect(code).toContain('if (persist) markCheckedThisSession();');
  });

  it('préférences refusées : ni devise gardée appliquée, ni proposition ; en attente d’hydratation : rien', () => {
    expect(code).toContain("if (preferences === 'pending') return;");
    expect(code).toContain('if (!mayReadPreferences(preferences)) return;');
  });
});

describe('textes des catégories', () => {
  it('les quatre blocs existent, les nécessaires et les e-mails sont marqués, aucun nom technique de cookie n’est cité', () => {
    expect(CATEGORY_TEXTS.necessary.badge).toBe('Toujours actifs');
    expect(CATEGORY_TEXTS.email.badge).toBe('Hors cookies');
    const all = [
      bannerText(false),
      bannerText(true),
      CATEGORY_TEXTS.necessary.description,
      CATEGORY_TEXTS.preferences.description,
      CATEGORY_TEXTS.analytics.description(false),
      CATEGORY_TEXTS.analytics.description(true),
      CATEGORY_TEXTS.email.description,
      ...Object.values(PREFERENCES_STATUS),
      ...cookiesSections({ homeAnalytics: true }).flatMap((section) => [section.title, ...section.paragraphs, ...(section.items ?? [])]),
    ].join('\n');
    for (const technical of [CONSENT_COOKIE_NAME, PREFERENCES_COOKIE_NAME, CURRENCY_COOKIE_NAME]) expect(all).not.toContain(technical);
  });

  it('la page décrit la devise et la langue comme des PRÉFÉRENCES, et le repère de langue comme gardé un an (et plus « jusqu’à la fermeture du navigateur »)', () => {
    const stored = cookiesSections({ homeAnalytics: false }).find((section) => section.id === 'navigateur');
    const text = (stored?.items ?? []).join('\n');
    expect(text).toContain('Préférences : votre langue');
    expect(text).toContain('gardé un an');
    expect(text).not.toContain('effacé quand vous fermez le navigateur');
    expect(text).toContain('Préférences : si vous les activez');
  });

  it('refuser les préférences est décrit : devise et langue valent pour la visite, ce qui était gardé est effacé', () => {
    const choices = cookiesSections({ homeAnalytics: false }).find((section) => section.id === 'choix');
    const text = (choices?.paragraphs ?? []).join('\n');
    expect(text).toContain('ne valent que pour la visite en cours');
    expect(text).toContain('effacé');
  });
});
