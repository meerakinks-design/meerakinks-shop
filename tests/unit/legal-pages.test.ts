import { describe, expect, it } from 'vitest';
import type { LegalSection } from '@/content/cookies';
import { HOST, LEGAL_DETAILS } from '@/content/legal-details';
import { LEGAL_LAST_UPDATED, PRIVACY_TEXTS_VALIDATED } from '@/content/legal-status';
import { PAYMENT_METHODS_TEXT, PAYMENT_OUTSIDE, paymentAbidjan } from '@/content/livraison';
import { cgvIntro, cgvSections, cguIntro, cguSections, legalNoticeIntro, legalNoticeSections } from '@/content/legal-pages';
import { privacySections } from '@/content/privacy';
import { DEFAULT_DELAYS, faqDelayAnswer } from '@/lib/shop/delivery-delay';

const flatten = (sections: LegalSection[]) =>
  sections.flatMap((section) => [section.title, ...section.paragraphs, ...(section.items ?? [])]).join('\n');

const STORE = 'Meëra Kinks';
const cgv = cgvSections({ storeName: STORE, depositAmount: 2000 });
const cgu = cguSections({ storeName: STORE });
const notice = legalNoticeSections({ storeName: STORE });

describe('CGV, CGU et mentions légales', () => {
  it('sont publiés sans mention « provisoire », avec la date de mise à jour du 1er décembre 2026', () => {
    expect(PRIVACY_TEXTS_VALIDATED).toBe(true);
    expect(LEGAL_LAST_UPDATED).toMatch(/^\d{1,2}(er)? \p{L}+ \d{4}$/u);
    expect(LEGAL_LAST_UPDATED).toBe('5 décembre 2026');
  });

  it('reflètent le site actuel : stock, frais par zone (de 1 000 à 2 500 FCFA à Abidjan, de 6 500 à 12 000 FCFA à l’international selon le poids), services de livraison, devise, langue, assistance, retours de clientes', () => {
    const sale = flatten(cgv);
    for (const expected of ['Produit épuisé', 'chacun de ses soins', 'reviennent en stock', 'Livraison à Abidjan : de 1 000 à 2 500 FCFA, selon la commune', 'Expédition à l’intérieur du pays : 2 500 FCFA', 'Expédition internationale (Afrique et Europe) : de 6 500 à 12 000 FCFA, selon le poids (à partir de 12 000 FCFA au-delà de 1 kg)', 'Cette fourchette est indicative', 'la livraison est de 1 000 à 2 500 FCFA selon la commune', 'les frais sont fixes (2 500 FCFA)', 'selon le poids de la commande', 'Afrique et Europe', 'toujours en FCFA', 'prise en charge']) {
      expect(sale.replace(/[\u202f\u00a0]/g, ' '), expected).toContain(expected);
    }
    expect(cgv.find((section) => section.id === 'livraison')?.link?.href).toBe('/aide#organisation-des-livraisons');
    const use = flatten(cgu);
    for (const expected of ['Assistance', 'Google Traduction', 'Le texte français fait foi', 'devise', 'retours de clientes', 'retirons']) expect(use).toContain(expected);
    expect(flatten(notice)).toMatch(/Neon.*Cloudinary.*Resend/s);
  });

  it('les sections des CGV et des CGU sont numérotées sans trou', () => {
    for (const sections of [cgv, cgu]) {
      const numbers = sections.map((section) => Number.parseInt(section.title, 10));
      expect(numbers).toEqual(numbers.map((_, index) => index + 1));
    }
  });

  it('ne contiennent aucun crochet ni marqueur à compléter, et vouvoient', () => {
    const texts = [flatten(cgv), flatten(cgu), flatten(notice), cgvIntro(STORE), cguIntro(STORE), legalNoticeIntro(STORE)];
    for (const text of texts) {
      expect(text).not.toMatch(/\[[^\]]*\]|TODO|À COMPLÉTER|XXX|🟡|❓|lorem/i);
      expect(text).not.toMatch(/\b(tu|ton|ta|tes|toi)\b/i);
    }
    expect(cgvIntro(STORE)).toContain(STORE);
  });

  it('chaque page a des sections à identifiant unique, avec titre', () => {
    for (const sections of [cgv, cgu, notice]) {
      const ids = sections.map((section) => section.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const section of sections) expect(section.title.length).toBeGreaterThan(3);
    }
  });

  it('reprennent les règles de paiement de la source unique (jamais un texte différent de la FAQ ni du formulaire)', () => {
    const text = flatten(cgv);
    expect(text).toContain(paymentAbidjan(2000));
    expect(text).toContain(PAYMENT_OUTSIDE);
    expect(text).toContain(PAYMENT_METHODS_TEXT);
    expect(text).toContain('SasPay');
    expect(text).toContain('TapTap Send');
    expect(text).not.toContain('TapTapSend depuis l’étranger'); // l'ancien texte « Wave ou TapTapSend » est remplacé : TapTap Send = hors Afrique
    expect(flatten(cgvSections({ storeName: STORE, depositAmount: 3500 }))).toContain(paymentAbidjan(3500));
  });

  it('présentent les délais comme indicatifs et les lisent dans les zones, sans les transformer en garantie', () => {
    const text = flatten(cgv);
    expect(text).toContain(faqDelayAnswer(DEFAULT_DELAYS));
    expect(text).toContain('Un délai indicatif n’est pas une date garantie');
    expect(text).not.toMatch(/garantie[ds]? (de )?livraison|livré sous|livraison garantie/i);
    const custom = flatten(cgvSections({ storeName: STORE, depositAmount: 2000, delays: { ...DEFAULT_DELAYS, ABIDJAN: { minHours: 24, maxHours: 48 } }, notes: { leadTimeNote: 'Le délai court dès la confirmation.', rules: null } }));
    expect(custom).toContain('24 à 48 h à Abidjan');
    expect(custom).toContain('Le délai court dès la confirmation.');
  });

  it('n’inventent ni retour, ni remboursement, ni tribunal : ce que notre équipe n’a pas confirmé est dit comme tel', () => {
    const text = flatten(cgv);
    expect(text).toContain('sont confirmés par notre équipe');
    expect(text).toContain('tribunaux compétents');
    expect(text).not.toMatch(/\b\d+ jours? pour (retourner|vous rétracter|être remboursé)|droit de rétractation|tribunal de commerce d’/i);
  });

  it('la commande décrit les étapes réelles (formulaire, référence, reçu, e-mail de confirmation, WhatsApp en cas de souci, paiement)', () => {
    const text = flatten(cgv).replace(/[\u202f\u00a0]/g, ' ');
    for (const expected of ['référence', 'reçu', 'WhatsApp', 'vérifie ensuite les informations', 'disponibilité', 'modifier votre panier']) expect(text).toContain(expected);
    // Les deux coordonnées sont obligatoires : l'e-mail porte la confirmation et le suivi, WhatsApp ne sert qu'en cas de souci.
    expect(text).toContain('message de confirmation à l’adresse e-mail que vous avez donnée (elle est obligatoire), puis un e-mail à chaque étape');
    expect(text).toContain('qu’en cas de souci avec votre commande');
    expect(text).not.toContain('Notre équipe vous écrit ensuite sur WhatsApp');
    expect(text).not.toContain('Si vous avez donné votre adresse email');
  });

  it('la politique de confidentialité nomme SasPay (paiement en ligne) et TapTap Send (paiement depuis l’étranger)', () => {
    const text = flatten(privacySections({ homeAnalytics: true }));
    expect(text).toContain('SasPay : si vous payez en ligne');
    expect(text).toContain('TapTap Send : si vous payez depuis l’étranger avec TapTap Send');
    expect(text).not.toContain('TapTapSend');
  });

  it('la politique de confidentialité dit que le numéro WhatsApp ET l’e-mail sont demandés à la commande, et pourquoi', () => {
    const text = flatten(privacySections({ homeAnalytics: true }));
    expect(text).toContain('votre numéro WhatsApp et votre adresse email (tous deux obligatoires)');
    expect(text).not.toContain('adresse email (facultative)');
    expect(text).toContain('Vous envoyer par email la confirmation et le suivi de votre commande, vous contacter sur WhatsApp en cas de souci');
    expect(text).toContain('confirmation et suivi de votre commande, à l’adresse email que vous avez donnée');
  });

  it('la section « Produits et informations affichées » ne parle plus de disponibilité et garde la mention sur l’avis médical', () => {
    const section = cgv.find((item) => item.id === 'produits');
    const text = [section?.title, ...(section?.paragraphs ?? [])].join('\n');
    expect(text).toContain('Les descriptions ne constituent ni un avis médical ni la garantie d’un résultat.');
    expect(text).not.toMatch(/disponibilit|caractéristiques des produits/);
  });

  it('parlent de « notre équipe » et plus de « la vendeuse » ni du « vendeur »', () => {
    for (const text of [flatten(cgv), flatten(cgu), flatten(notice), flatten(privacySections({ homeAnalytics: true }))]) {
      expect(text).not.toMatch(/vendeuse|\bvendeur\b/i);
    }
    expect(flatten(cgv)).toContain('notre équipe');
  });

  it('sont écrites en langage simple : aucun mot technique ni juridique inutile', () => {
    const all = [flatten(cgv), flatten(cgu), flatten(notice), flatten(privacySections({ homeAnalytics: true })), flatten(privacySections({ homeAnalytics: false }))].join('\n');
    expect(all).not.toMatch(/\bHTTPS\b|empreinte|juridictions|à titre|susmentionn|nonobstant|\bIP\b/i);
  });

  it('les mentions légales disent qui a conçu le site et renvoient vers les crédits', () => {
    const design = notice.find((section) => section.id === 'conception');
    expect(design?.paragraphs.join(' ')).toContain('AKATech Studio');
    expect(design?.link?.href).toBe('/credits');
  });

  it('les mentions légales n’inventent aucune identité : tout ce qui n’est pas confirmé reste absent', () => {
    expect(Object.values(LEGAL_DETAILS).every((value) => value === null)).toBe(true);
    expect(notice.some((section) => section.id === 'publication')).toBe(false);
    expect(notice.find((section) => section.id === 'editeur')?.showIdentity).toBe(true);
  });

  it('nomment l’hébergeur réel du site', () => {
    expect(HOST.name).toBe('Vercel Inc.');
    expect(flatten(notice)).toContain(HOST.address);
    expect(flatten(notice)).toContain('vercel.com');
  });

  it('les CGU décrivent le jeu sans rien promettre de ce que le code ne fait pas', () => {
    const text = flatten(cgu);
    expect(text).toContain('Cosmetic Smash');
    expect(text).toContain('classement du jeu');
    expect(text).not.toContain('scores ne sont pas enregistrés'); // faux depuis le classement : un pseudo enregistre la meilleure partie
    expect(text).not.toMatch(/exclu(t|ons) toute responsabilité|aucune responsabilité/i);
  });

  it('chaque page renvoie vers la politique de confidentialité ou les contacts quand elle parle de données', () => {
    expect(cgv.some((section) => section.link?.href === '/politique-de-confidentialite')).toBe(true);
    expect(cgu.some((section) => section.link?.href === '/politique-de-confidentialite')).toBe(true);
    expect(cgv.some((section) => section.showContact)).toBe(true);
  });
});

describe('politique de confidentialité mise à jour', () => {
  const home = flatten(privacySections({ homeAnalytics: true }));
  const base = flatten(privacySections({ homeAnalytics: false }));

  it('indique l’autorité ivoirienne et l’identité du responsable', () => {
    expect(base).toContain('infos-apdp@artci.ci');
    expect(privacySections({ homeAnalytics: false }).find((section) => section.id === 'responsable')?.showIdentity).toBe(true);
  });

  it('décrit le formulaire de contact, l’assistance WhatsApp, les services de livraison et les retours publiés', () => {
    for (const text of [home, base]) {
      for (const expected of ['formulaire de contact', 'pas enregistré dans la base du site', 'Assistance', 'retours de clientes']) expect(text, expected).toContain(expected);
      for (const brand of ['Licy', 'Yango', 'Zoliv']) expect(text, brand).not.toContain(brand);
    }
  });

  it('couvre les rubriques exigées : fondement, destinataires, transferts, durées, sécurité, droits, mises à jour', () => {
    const ids = privacySections({ homeAnalytics: false }).map((section) => section.id);
    for (const id of ['responsable', 'donnees', 'finalites', 'fondement', 'destinataires', 'transferts', 'durees', 'securite', 'droits', 'mises-a-jour']) expect(ids).toContain(id);
  });

  it('ne parle de la mesure de la boutique (région, appareil, détail supprimé) que si elle existe', () => {
    expect(home).toMatch(/type d’appareil et navigateur/);
    expect(home).toContain('Le détail des visites que nous mesurons est supprimé');
    expect(base).not.toContain('Le détail des visites que nous mesurons');
    expect(base).not.toMatch(/type d’appareil/);
  });

  it('ne promet pas ce que le site ne fait pas : pas d’autorisation de transfert affirmée, pas de vente de données', () => {
    expect(base).not.toMatch(/autoris(é|ation) (par|de) l’ARTCI|déclaré auprès|certifié/i);
    expect(base).toContain('Nous ne vendons pas vos informations');
  });
});
