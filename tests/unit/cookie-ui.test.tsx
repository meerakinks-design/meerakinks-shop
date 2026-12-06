import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConsentState } from '@/lib/consent';
import type { PublicSettings } from '@/server/services/catalog.queries';

let consentState: ConsentState = 'unset';
let preferencesState: ConsentState = 'unset';
let pathname: string | null = '/';

vi.mock('@/components/shop/useConsent', () => ({ useConsent: () => consentState, usePreferencesConsent: () => preferencesState }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...(rest as object)}>
      {children}
    </a>
  ),
}));
const settingsMock = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/server/services/catalog.queries', () => ({ getPublicSettings: async () => settingsMock.value }));

const { CookieBanner } = await import('@/components/shop/CookieBanner');
const { CookieChoice } = await import('@/components/shop/CookieChoice');
const { ConsentGatedAnalytics } = await import('@/components/shop/ConsentGatedAnalytics');
const cookiesPage = await import('@/app/(boutique)/cookies/page');
const privacyPage = await import('@/app/(boutique)/politique-de-confidentialite/page');

const settings = (overrides: Partial<PublicSettings> = {}): PublicSettings => ({
  storeName: 'Awa Beauty', whatsappNumber: null, whatsappLink: null, contactEmail: null, contactPhone: null,
  instagramUrl: null, tiktokUrl: null, facebookUrl: null, focusProductId: null, depositAmount: 2000, ...overrides,
});

beforeEach(() => {
  consentState = 'unset';
  preferencesState = 'unset';
  pathname = '/';
  settingsMock.value = settings();
});

describe('bannière de consentement', () => {
  it('s’affiche tant qu’aucun choix n’est enregistré, avec Tout accepter, Tout refuser et Personnaliser de même poids', () => {
    const html = renderToStaticMarkup(<CookieBanner homeAnalytics={false} />);
    expect(html).toContain('class="cookie-banner"');
    expect(html).toContain('Aucune adresse IP n’est conservée');
    expect(html).toContain('Vous pouvez tout refuser, cela ne change rien à votre commande');
    expect(html).toContain('devise et votre langue');
    expect(html).toContain('href="/cookies"');
    const buttons = [...html.matchAll(/<button type="button" class="([^"]*)"[^>]*>([^<]*)<\/button>/g)];
    expect(buttons.map((match) => match[2])).toEqual(['Tout accepter', 'Tout refuser', 'Personnaliser']);
    expect(new Set(buttons.map((match) => match[1])).size).toBe(1); // exactement le même style pour les trois
  });

  it('« Personnaliser » annonce un panneau replié (aria-expanded) ; aucun interrupteur n’est visible ni précoché avant de l’ouvrir', () => {
    const html = renderToStaticMarkup(<CookieBanner homeAnalytics={false} />);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="cookie-banner-panel"');
    expect(html).not.toContain('role="switch"');
    expect(html).not.toContain('checked');
  });

  it('un visiteur qui avait déjà choisi AVANT la mise à jour (mesure d’audience enregistrée, préférences jamais interrogées) ne revoit pas la bannière', () => {
    for (const state of ['granted', 'denied'] as const) {
      consentState = state;
      preferencesState = 'unset';
      expect(renderToStaticMarkup(<CookieBanner homeAnalytics={false} />)).toBe('');
    }
  });

  it('ne s’affiche pas pendant le rendu serveur (« pending »), après un choix, ni sur /cookies', () => {
    for (const state of ['pending', 'granted', 'denied'] as const) {
      consentState = state;
      expect(renderToStaticMarkup(<CookieBanner homeAnalytics={false} />)).toBe('');
    }
    consentState = 'unset';
    pathname = '/cookies';
    expect(renderToStaticMarkup(<CookieBanner homeAnalytics={false} />)).toBe('');
  });

  it('annonce l’analytique maison seulement quand elle existe', () => {
    expect(renderToStaticMarkup(<CookieBanner homeAnalytics={false} />)).not.toContain('boutons touchés');
    expect(renderToStaticMarkup(<CookieBanner homeAnalytics />)).toContain('boutons touchés et durée de visite');
  });
});

describe('page /cookies — « Vos choix » par catégorie', () => {
  // Le premier « disabled » est toujours celui des cookies nécessaires (toujours actifs) ; « pending » désactive en plus les deux interrupteurs et les deux boutons.
  const disabledCount = (html: string) => (html.match(/disabled=""/g) ?? []).length;

  it.each([
    ['pending', 'Vérification de votre choix…', 5],
    ['unset', 'pas encore fait de choix', 1],
    ['granted', 'accepté la mesure', 1],
    ['denied', 'refusé la mesure', 1],
  ] as const)('mesure d’audience, état %s', (state, text, disabled) => {
    consentState = state;
    preferencesState = state;
    const html = renderToStaticMarkup(<CookieChoice />);
    expect(html).toContain(text);
    expect(html).toContain('role="status"');
    expect(disabledCount(html)).toBe(disabled);
  });

  it.each([
    ['unset', 'votre devise et votre langue ne sont pas gardées'],
    ['granted', 'préférences : votre devise et votre langue sont gardées'],
    ['denied', 'refusé les préférences'],
  ] as const)('préférences, état %s', (state, text) => {
    preferencesState = state;
    expect(renderToStaticMarkup(<CookieChoice />)).toContain(text);
  });

  it('un interrupteur par catégorie : nécessaires (verrouillés, toujours actifs), préférences, mesure d’audience ; jamais précochés', () => {
    const html = renderToStaticMarkup(<CookieChoice />);
    expect((html.match(/role="switch"/g) ?? []).length).toBe(3);
    expect(html).toContain('Nécessaires');
    expect(html).toContain('Toujours actifs');
    expect(html).toContain('Préférences');
    expect(html).toContain('Mesure d’audience');
    expect((html.match(/checked=""/g) ?? []).length).toBe(1); // seuls les nécessaires sont « activés » d'office
    expect(html).toContain('Désactivé');
  });

  it('chaque catégorie active affiche « Activé » (texte, jamais la couleur seule)', () => {
    consentState = 'granted';
    preferencesState = 'granted';
    const html = renderToStaticMarkup(<CookieChoice />);
    expect((html.match(/>Activé</g) ?? []).length).toBe(3);
    expect((html.match(/checked=""/g) ?? []).length).toBe(3);
  });

  it('inclut le bloc « Offres par e-mail » (hors cookies) avec le formulaire d’inscription', () => {
    const html = renderToStaticMarkup(<CookieChoice />);
    expect(html).toContain('Offres par e-mail');
    expect(html).toContain('Hors cookies');
    expect(html).toContain('Ce n’est pas un cookie');
    expect(html).toContain('type="email"');
    expect(html).toContain('Je m’inscris');
  });

  it('propose Tout accepter et Tout refuser', () => {
    const html = renderToStaticMarkup(<CookieChoice />);
    expect(html).toContain('Tout accepter');
    expect(html).toContain('Tout refuser');
  });
});

describe('Vercel Web Analytics — jamais avant « Accepter »', () => {
  it('ne rend rien tant que le choix n’est pas « granted »', () => {
    for (const state of ['pending', 'unset', 'denied'] as const) {
      consentState = state;
      expect(renderToStaticMarkup(<ConsentGatedAnalytics />)).toBe('');
    }
  });

  it('@vercel/analytics n’est importé nulle part ailleurs que dans la barrière, et seulement en import dynamique', () => {
    const files: string[] = [];
    const walk = (directory: string) => {
      for (const name of readdirSync(directory)) {
        const path = join(directory, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name)) files.push(path);
      }
    };
    walk(join(process.cwd(), 'src'));
    const importsPackage = /(?:from\s+|import\(\s*|require\(\s*)['"]@vercel\/analytics/;
    const importing = files.filter((file) => importsPackage.test(readFileSync(file, 'utf8')));
    expect(importing.map((file) => file.slice(process.cwd().length + 1))).toEqual(['src/components/shop/ConsentGatedAnalytics.tsx']);
    const source = readFileSync(importing[0]!, 'utf8');
    expect(source).not.toMatch(/^import .*@vercel\/analytics/m);
    expect(source).toContain("import('@vercel/analytics/next')");
    expect(source).toContain('ssr: false');
    expect(source).toContain('beforeSend={beforeSendWithConsent}');
  });

  it('la bannière et la barrière sont montées dans la vitrine, et pas dans le back-office', () => {
    const shop = readFileSync(join(process.cwd(), 'src/app/(boutique)/layout.tsx'), 'utf8');
    expect(shop).toContain('<CookieBanner');
    expect(shop).toContain('<ConsentGatedAnalytics');
    const admin = readFileSync(join(process.cwd(), 'src/app/admin/(protege)/layout.tsx'), 'utf8');
    expect(admin).not.toContain('ConsentGatedAnalytics');
  });
});

describe('pages /cookies et politique de confidentialité', () => {
  it('/cookies : non indexée, avec le choix actuel et les sections attendues', async () => {
    expect(cookiesPage.metadata.robots).toEqual({ index: false, follow: true });
    const html = renderToStaticMarkup(await cookiesPage.default());
    expect(html).toContain('Gérer mes cookies');
    expect(html).toContain('Vos choix');
    for (const title of ['Ce que nous mesurons', 'Ce que fait chaque choix', 'Ce qui est gardé dans votre navigateur', 'Combien de temps ?', 'Offres par e-mail', 'Vos droits']) {
      expect(html).toContain(title);
    }
  });

  it('politique de confidentialité : texte réel, sans bandeau « provisoire », indexable', async () => {
    expect(privacyPage.metadata.robots).toEqual({ index: true, follow: true });
    const html = renderToStaticMarkup(await privacyPage.default());
    expect(html).not.toMatch(/Version provisoire|legal-notice/);
    expect(html).toContain('Awa Beauty');
    expect(html).not.toContain('en cours de rédaction');
    for (const title of ['Qui est responsable de vos informations ?', 'Quelles informations collectons-nous ?', 'Pourquoi ces informations ?', 'Qui peut voir vos informations ?', 'Combien de temps gardons-nous vos informations ?', 'Vos droits']) {
      expect(html).toContain(title);
    }
    expect(html).toContain('href="/cookies"');
  });

  it('n’affiche que les moyens de contact réellement configurés', async () => {
    settingsMock.value = settings();
    expect(renderToStaticMarkup(await privacyPage.default())).toContain('seront indiqués ici dès leur confirmation');

    settingsMock.value = settings({ whatsappLink: 'https://wa.me/2250700000000', contactEmail: 'contact@awa.example' });
    const html = renderToStaticMarkup(await privacyPage.default());
    expect(html).toContain('href="https://wa.me/2250700000000"');
    expect(html).toContain('href="mailto:contact@awa.example"');
    expect(html).not.toContain('seront indiqués ici');
  });
});
