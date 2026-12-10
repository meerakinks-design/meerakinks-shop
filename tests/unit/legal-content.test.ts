import { describe, expect, it } from 'vitest';
import { bannerText, cookiesSections, CHOICE_STATUS, type LegalSection } from '@/content/cookies';
import { PRIVACY_TEXTS_VALIDATED } from '@/content/legal-status';
import { privacyIntro, privacySections } from '@/content/privacy';
import { CONSENT_COOKIE_DAYS, CONSENT_COOKIE_NAME } from '@/lib/consent';
import { ANALYTICS_DETAIL_RETENTION_DAYS, CUSTOMER_RETENTION_MONTHS } from '@/lib/constants/retention';
import { FEEDBACK_RETENTION } from '@/lib/constants/feedback';
import { SMASH_COOKIE, SMASH_PSEUDO, SMASH_RETENTION, SMASH_STORAGE_KEY } from '@/lib/constants/smash-board';
import { CART_STORAGE_KEY } from '@/lib/shop/cart';

const flatten = (sections: LegalSection[]) =>
  sections.flatMap((section) => [section.title, ...section.paragraphs, ...(section.items ?? [])]).join('\n');

describe('politique de confidentialité — retours clients', () => {
  it('annonce les avis, l’accord d’affichage et les vraies durées de conservation des coordonnées (lues dans le code)', () => {
    const text = flatten(privacySections({ homeAnalytics: false }));
    expect(text).toContain('bouton « Avis »');
    expect(text).toContain('seulement si vous avez coché la case d’accord');
    expect(text).toContain(`${FEEDBACK_RETENTION.afterTreatedDays} jours après que nous avons traité votre avis`);
    expect(text).toContain(`${FEEDBACK_RETENTION.maxMonths} mois après sa réception`);
  });
});

describe('textes de confidentialité', () => {
  const variants = [false, true].map((homeAnalytics) => ({ homeAnalytics, cookies: flatten(cookiesSections({ homeAnalytics })), privacy: flatten(privacySections({ homeAnalytics })) }));

  it('sont publiés sans mention « provisoire » (30 novembre 2026)', () => {
    expect(PRIVACY_TEXTS_VALIDATED).toBe(true);
  });

  it('ne contiennent aucun crochet ni marqueur à compléter (jamais de contenu inventé)', () => {
    for (const { cookies, privacy } of variants) {
      for (const text of [cookies, privacy, privacyIntro('Awa Beauty'), ...Object.values(CHOICE_STATUS), bannerText(false), bannerText(true)]) {
        expect(text).not.toMatch(/\[[^\]]*\]|TODO|À COMPLÉTER|XXX|🟡|❓|lorem/i);
      }
    }
  });

  it('ne décrivent que ce qui est mesuré : tant que l’analytique maison n’existe pas, seul Vercel est cité', () => {
    const [without, withHome] = variants as [(typeof variants)[number], (typeof variants)[number]];
    for (const text of [without.cookies, without.privacy, bannerText(false)]) {
      expect(text).not.toMatch(/boutons touchés|durée de visite|numéro de visiteur choisi au hasard|nouveau visiteur/);
    }
    expect(without.cookies).toContain('Vercel Web Analytics');
    expect(withHome.cookies).toMatch(/boutons touchés/);
    expect(withHome.cookies).toContain('numéro de visiteur choisi au hasard');
    expect(withHome.cookies).toContain('déduits de votre connexion par l’hébergeur');
    expect(withHome.cookies).not.toMatch(/seuls des compteurs/);
    expect(without.cookies).not.toContain('choisi au hasard');
    expect(withHome.cookies).toContain(`${ANALYTICS_DETAIL_RETENTION_DAYS} jours`);
    expect(without.cookies).not.toContain(`${ANALYTICS_DETAIL_RETENTION_DAYS} jours`);
  });

  it('listent ce que le site enregistre réellement dans le navigateur, avec les vraies durées et sans nom technique', () => {
    for (const { cookies } of variants) {
      expect(cookies).toContain(`${CONSENT_COOKIE_DAYS} jours`);
      expect(cookies).toContain('30 jours'); // durée du panier (CART_TTL_MS)
      expect(cookies).not.toContain(CONSENT_COOKIE_NAME);
      expect(cookies).not.toContain(CART_STORAGE_KEY);
      expect(cookies).not.toMatch(/boutique_vid|boutique_arrival/);
    }
  });

  it('lisent la durée de conservation dans la constante du code, pas dans un texte figé', () => {
    for (const { privacy } of variants) {
      expect(privacy).toContain(`${CUSTOMER_RETENTION_MONTHS} mois après votre dernière commande`);
    }
  });

  it('nomment les prestataires qui reçoivent des données, sans en inventer', () => {
    const { privacy } = variants[0]!;
    for (const provider of ['Vercel', 'Neon', 'Resend', 'Cloudinary', 'WhatsApp']) expect(privacy).toContain(provider);
    expect(privacy).not.toMatch(/Stripe|Google Analytics|Meta Pixel|Facebook Pixel|Mailchimp|Sentry/);
  });

  it('promettent la suppression des données d’identification et le respect des commandes en cours (comme la procédure réelle)', () => {
    const { privacy } = variants[0]!;
    expect(privacy).toContain('Une commande encore en cours (ni livrée ni annulée) doit d’abord être terminée');
    expect(privacy).toContain('sans rien qui permette de vous identifier');
  });

  it('chaque section a un identifiant unique et un titre', () => {
    for (const sections of [cookiesSections({ homeAnalytics: false }), privacySections({ homeAnalytics: true })]) {
      const ids = sections.map((section) => section.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const section of sections) expect(section.title.length).toBeGreaterThan(3);
    }
  });
  describe('classement du mini-jeu', () => {
    it('la politique de confidentialité annonce le pseudo, les parties, les durées de conservation et la suppression depuis le jeu, avec les vraies valeurs du code', () => {
      for (const { privacy } of variants) {
        expect(privacy).toContain('classement');
        expect(privacy).toContain(`${SMASH_PSEUDO.minLength} à ${SMASH_PSEUDO.maxLength} caractères`);
        expect(privacy).toContain(`${SMASH_RETENTION.playerInactiveMonths} mois après votre dernière partie`);
        expect(privacy).toContain(`${SMASH_RETENTION.historyDays} jours`);
        expect(privacy).toContain(`${SMASH_RETENTION.abandonedSessionHours} heures`);
        expect(privacy).toMatch(/changer ou le supprimer à tout moment depuis le classement du jeu/);
        expect(privacy).toMatch(/Ne mettez pas votre vrai nom ni votre téléphone dans un pseudo/);
        expect(privacy).toMatch(/visible par tous/);
      }
    });

    it('la page cookies annonce le repère de jeu (durée réelle, nécessaire, indépendant du choix de mesure d’audience) sans nom technique', () => {
      for (const { cookies } of variants) {
        expect(cookies).toContain(`gardé ${SMASH_COOKIE.days} jours`);
        expect(cookies).toMatch(/nécessaire au classement que vous avez demandé et ne dépend pas de votre choix sur la mesure d’audience/);
        expect(cookies).not.toContain(SMASH_COOKIE.name);
        expect(cookies).not.toContain(SMASH_STORAGE_KEY);
      }
    });
  });
});
