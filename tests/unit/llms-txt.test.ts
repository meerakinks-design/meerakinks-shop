import { describe, expect, it } from 'vitest';
import { ABOUT, BRAND_FACTS } from '@/content/about';
import { BUNDLES, COMMON, GAMMES, PRODUCTS } from '@/content/catalogue';
import { buildLlmsTxt } from '@/lib/shop/llms-txt';

const SITE = 'https://shop.example';
const norm = (text: string) => text.replace(/[\s\u202f\u00a0]+/g, ' ');
const build = (overrides: Partial<Parameters<typeof buildLlmsTxt>[0]> = {}) =>
  buildLlmsTxt({ siteUrl: SITE, depositAmount: 2000, contacts: [{ label: 'Instagram', href: 'https://instagram.com/exemple' }], ...overrides });

describe('/llms.txt', () => {
  const text = build();

  it('renvoie vers la version détaillée pour les assistants IA', () => {
    expect(text).toContain(`(${SITE}/llms-full.txt)`);
  });

  it('suit le format llmstxt.org : titre, résumé en citation, puis des sections', () => {
    const [title, blank, summary] = text.split('\n');
    expect(title).toBe('# Meëra Kinks');
    expect(blank).toBe('');
    expect(summary).toMatch(/^> .{80,}/);
    for (const heading of ['## À propos', '## Le système par couleur', '## Les soins (prix en FCFA)', '## Duos et gamme complète', '## Commander, payer, être livré', '## Pages principales', '## Réseaux sociaux', '## Contact', '## Optional', '## Notes pour les assistants IA']) {
      expect(text, heading).toContain(`\n${heading}\n`);
    }
    expect(text.endsWith('\n')).toBe(true);
    expect(text).not.toContain('\r');
  });

  it('reprend chaque produit, duo et la gamme complète avec le prix du catalogue et un lien vers sa fiche', () => {
    const flat = norm(text);
    for (const entry of [...PRODUCTS, ...BUNDLES]) {
      expect(text, entry.name).toContain(`[${entry.name}](${SITE}/produit/${entry.slug})`);
      expect(flat, entry.name).toMatch(new RegExp(`${entry.price.toLocaleString('fr-FR').replace(/[\s\u202f\u00a0]/g, '[ ]?')}[ ]?FCFA`));
    }
    expect(PRODUCTS).toHaveLength(6);
    expect(BUNDLES).toHaveLength(4);
  });

  it('le prix réel et l’économie des duos sont calculés, pas écrits à la main', () => {
    const flat = norm(text);
    const jaune = BUNDLES.find((bundle) => bundle.slug === 'duo-jaune');
    expect(jaune).toBeDefined();
    const separate = (jaune?.contains ?? []).reduce((sum, slug) => sum + (PRODUCTS.find((p) => p.slug === slug)?.price ?? 0), 0);
    expect(separate).toBeGreaterThan(jaune?.price ?? 0);
    expect(flat).toContain(`au lieu de ${separate.toLocaleString('fr-FR').replace(/[\s\u202f\u00a0]/g, ' ')} FCFA`);
  });

  it('le système par couleur donne orange = hydratation, marron = nutrition, jaune = lavage et pousse', () => {
    expect(text).toContain(`- **Orange** : ${GAMMES.orange.need}`);
    expect(text).toContain(`- **Marron** : ${GAMMES.marron.need}`);
    expect(text).toContain(`- **Jaune** : ${GAMMES.jaune.need}`);
    expect(ABOUT.brand.colors.map((color) => color.id)).toEqual(['orange', 'marron', 'jaune']);
  });

  it('les faits de la marque viennent de la page À propos (même source)', () => {
    expect(ABOUT.founder.lead).toContain(BRAND_FACTS.founderName);
    expect(ABOUT.founder.text.join(' ')).toContain(String(BRAND_FACTS.founded));
    expect(text).toContain(BRAND_FACTS.founderName);
    expect(text).toContain(String(BRAND_FACTS.founded));
    expect(text).toContain(ABOUT.brand.lead);
  });

  it('les règles de paiement sont celles du site, avec l’acompte des paramètres', () => {
    expect(norm(build({ depositAmount: 3500 }))).toContain('acompte de 3 500 FCFA');
    expect(norm(text)).toContain('acompte de 2 000 FCFA');
    expect(text).toContain('paiement intégral');
    // Intérieur du pays : SasPay. International (Afrique comprise, 8 déc. 2026) : pas de paiement en ligne, la vendeuse confirme les frais sur WhatsApp puis propose un moyen.
    expect(text).toContain('en ligne via SasPay ; à l’international (Afrique comprise), notre équipe vous confirme les frais d’expédition sur WhatsApp');
    expect(text).toContain('TapTap Send');
    expect(text).not.toContain('Wave (ou par TapTapSend');
    expect(text).toContain('WhatsApp s’ouvre vers l’équipe avec le message de commande déjà rédigé');
    expect(text).not.toMatch(/\+?\d[\d ]{7,}\d/); // aucun numéro de téléphone ou de paiement
  });

  it('les liens sont absolus avec l’adresse du site, relatifs sans elle, sans double barre', () => {
    // La boutique est la section #boutique de l'accueil (l'ancienne page /boutique y renvoie).
    expect(text).toContain(`(${SITE}/#boutique)`);
    expect(build({ siteUrl: `${SITE}/` })).toContain(`(${SITE}/#boutique)`);
    expect(build({ siteUrl: `${SITE}/` })).not.toContain(`${SITE}//`);
    const relative = build({ siteUrl: undefined });
    expect(relative).toContain('(/#boutique)');
    expect(relative).toContain('(/produit/mousse-kinky)');
    expect(relative).not.toMatch(/undefined|null/);
  });

  it('contact : seulement les liens du site, et l’e-mail de la marque s’il n’y est pas déjà', () => {
    expect(text).toContain('- **Instagram** : https://instagram.com/exemple');
    expect(text).toContain(`- **E-mail** : ${COMMON.contactEmail}`);
    const withMail = build({ contacts: [{ label: 'E-mail', href: 'mailto:contact@exemple.org' }] });
    expect(withMail).toContain('- **E-mail** : contact@exemple.org');
    expect(withMail).not.toContain(COMMON.contactEmail);
  });

  it('réseaux sociaux et contact sont deux sections : Instagram, TikTok, Facebook d’un côté, WhatsApp et e-mail de l’autre', () => {
    const full = build({
      contacts: [
        { name: 'whatsapp', label: 'WhatsApp', href: 'https://wa.me/message/exemple' },
        { name: 'instagram', label: 'Instagram', href: 'https://instagram.com/exemple' },
        { name: 'tiktok', label: 'TikTok', href: 'https://tiktok.com/@exemple' },
        { name: 'facebook', label: 'Facebook', href: 'https://www.facebook.com/profile.php?id=61573797842925' },
        { name: 'mail', label: 'E-mail', href: 'mailto:contact@exemple.org' },
      ],
    });
    const social = full.slice(full.indexOf('## Réseaux sociaux'), full.indexOf('## Contact'));
    const contact = full.slice(full.indexOf('## Contact'), full.indexOf('## Optional'));
    for (const label of ['Instagram', 'TikTok', 'Facebook']) {
      expect(social, label).toContain(`- **${label}** :`);
      expect(contact, label).not.toContain(`- **${label}** :`);
    }
    expect(social).toContain('facebook.com/profile.php?id=61573797842925');
    expect(contact).toContain('- **WhatsApp** : https://wa.me/message/exemple');
    expect(contact).toContain('- **E-mail** : contact@exemple.org');
    expect(social).not.toContain('WhatsApp');
  });

  it('sans réseau configuré, la section le dit au lieu d’inventer un lien', () => {
    const none = build({ contacts: [] });
    expect(none).toContain('## Réseaux sociaux');
    expect(none).toContain('Aucun réseau social n’est renseigné');
    expect(none).not.toMatch(/instagram\.com|tiktok\.com|facebook\.com/);
  });

  it('frais par zone (de 1 000 à 2 500 FCFA à Abidjan), services de livraison, disponibilité et monnaie reflètent l’état réel du site', () => {
    const flat = norm(text);
    expect(flat).toContain('Livraison à Abidjan : de 1 000 à 2 500 FCFA');
    expect(flat).not.toMatch(/(?<!\d)1 500 FCFA/); // une erreur d'un instant : ce n'est ni un minimum ni un maximum (« 11 500 FCFA » d'un produit reste permis)
    expect(flat).not.toContain('à partir de 1 000 FCFA');
    expect(flat).not.toContain('fixes selon la zone —');
    expect(flat).toContain('Expédition à l’intérieur du pays : 2 500 FCFA');
    expect(flat).toContain('Expédition internationale (Afrique et Europe) : de 6 500 à 12 000 FCFA');
    expect(flat).not.toContain('à partir de 6 000 FCFA');
    for (const brand of ['licy', 'yango', 'zoliv']) expect(text.toLowerCase()).not.toContain(brand); // aucune publicité pour une société de livraison
    expect(text).toContain(`(${SITE}/aide#organisation-des-livraisons)`);
    expect(text).toContain(`[Aide](${SITE}/aide)`);
    for (const label of ['Disponible', 'Presque épuisé', 'Produit épuisé']) expect(text).toContain(`« ${label} »`);
    expect(text).toContain('chacun de ses soins');
    expect(text).toContain('le paiement se fait toujours en FCFA');
  });

  it('texte propre : apostrophes typographiques, tréma, aucun champ à compléter', () => {
    expect(text).not.toContain("'");
    expect(text).not.toMatch(/Meera Kinks est|TODO|lorem|🟡|❓|vendeuse/i);
    expect(text).toContain('Écrire la marque « Meëra Kinks », avec le tréma.');
  });
});
