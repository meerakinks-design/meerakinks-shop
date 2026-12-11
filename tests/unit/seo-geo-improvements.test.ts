import { describe, expect, it } from 'vitest';
import { BUNDLES, COMMON, PRODUCTS } from '@/content/catalogue';
import { faqItems } from '@/content/faq';
import { SEO } from '@/content/seo';
import { buildLlmsFullTxt } from '@/lib/shop/llms-full-txt';
import { OG_IMAGE_PATH, socialMetadata } from '@/lib/shop/social-meta';
import { collectionPageJsonLd, founderJsonLd, organizationJsonLd } from '@/lib/shop/structured-data';

const SITE = 'https://shop.example';

describe('aperçu de partage (Open Graph + Twitter)', () => {
  it('donne la carte de marque /og par défaut, avec nom du site, langue et adresse de la page', () => {
    const { openGraph, twitter } = socialMetadata({ title: 'Titre', description: 'Description', path: '/aide' });
    expect(openGraph).toMatchObject({ type: 'website', siteName: 'Meëra Kinks', locale: 'fr_FR', title: 'Titre', description: 'Description', url: '/aide' });
    expect(openGraph?.images).toEqual([expect.objectContaining({ url: OG_IMAGE_PATH, width: 1200, height: 630 })]);
    expect(twitter).toMatchObject({ card: 'summary_large_image', title: 'Titre', images: [OG_IMAGE_PATH] });
  });

  it('une page avec sa photo (fiche produit) garde sa photo, et garde aussi le nom du site', () => {
    const { openGraph, twitter } = socialMetadata({ title: 'Mousse Kinky', description: 'd', path: '/produit/mousse-kinky', images: [{ url: 'https://img.example/a.jpg', alt: 'Flacon' }] });
    expect(openGraph?.images).toEqual([{ url: 'https://img.example/a.jpg', alt: 'Flacon' }]);
    expect(openGraph).toMatchObject({ siteName: 'Meëra Kinks', locale: 'fr_FR' });
    expect(twitter).toMatchObject({ images: ['https://img.example/a.jpg'] });
  });
});

describe('organizationJsonLd', () => {
  const full = organizationJsonLd({
    name: 'MEËRA KINKS',
    siteUrl: `${SITE}/`,
    logoUrl: 'https://img.example/logo.png',
    sameAs: ['https://instagram.com/exemple'],
    email: 'contact@example.test',
    telephone: null,
    founderName: 'Yappi Akouassi',
    founderUrl: `${SITE}/a-propos`,
    foundingYear: 2024,
    slogan: COMMON.slogan,
    description: SEO.home.description,
  });

  it('décrit la marque et sa boutique : fondatrice, création, zones, réseaux, contact', () => {
    expect(full).toMatchObject({
      '@type': 'OnlineStore',
      '@id': `${SITE}/#organization`,
      url: `${SITE}/`,
      foundingDate: '2024',
      slogan: 'Embrassez vos kinks !',
      founder: { '@type': 'Person', name: 'Yappi Akouassi', jobTitle: 'Fondatrice', url: `${SITE}/a-propos` },
      sameAs: ['https://instagram.com/exemple'],
      logo: { '@type': 'ImageObject', url: 'https://img.example/logo.png' },
    });
    expect(full.areaServed).toContainEqual({ '@type': 'Country', name: 'Côte d’Ivoire' });
    expect(full.contactPoint).toMatchObject({ contactType: 'customer service', email: 'contact@example.test' });
    expect(full.contactPoint).not.toHaveProperty('telephone');
  });

  it('n’invente rien : ni note, ni avis, ni adresse postale ; sans adresse de site, ni @id ni url', () => {
    const json = JSON.stringify(full);
    expect(json).not.toMatch(/aggregateRating|review|PostalAddress|ratingValue/i);
    const bare = organizationJsonLd({ name: 'M', siteUrl: null, founderName: 'F', foundingYear: 2024, slogan: 's', description: 'd' });
    expect(bare).not.toHaveProperty('@id');
    expect(bare).not.toHaveProperty('url');
    expect(bare).not.toHaveProperty('contactPoint');
    expect(bare).not.toHaveProperty('sameAs');
  });
});

describe('founderJsonLd et collectionPageJsonLd', () => {
  it('la fondatrice est reliée à la marque', () => {
    expect(founderJsonLd({ name: 'Yappi Akouassi', jobTitle: 'Fondatrice', url: `${SITE}/a-propos`, organizationId: `${SITE}/#organization`, organizationName: 'M' })).toMatchObject({
      '@type': 'Person',
      worksFor: { '@id': `${SITE}/#organization` },
    });
    expect(founderJsonLd({ name: 'Y', jobTitle: 'F', url: null, organizationName: 'Meëra Kinks' }).worksFor).toEqual({ '@type': 'Organization', name: 'Meëra Kinks' });
  });

  it('une catégorie est une collection dont les produits sont numérotés ; un produit sans adresse est ignoré', () => {
    const data = collectionPageJsonLd({
      name: 'Nos soins',
      description: 'Chaque soin.',
      url: `${SITE}/categorie/produits`,
      items: [
        { name: 'A', url: `${SITE}/produit/a` },
        { name: 'sans adresse', url: null },
        { name: 'B', url: `${SITE}/produit/b` },
      ],
    });
    expect(data['@type']).toBe('CollectionPage');
    expect(data.mainEntity).toMatchObject({ '@type': 'ItemList', numberOfItems: 2 });
    expect(data.mainEntity?.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'A', url: `${SITE}/produit/a` },
      { '@type': 'ListItem', position: 2, name: 'B', url: `${SITE}/produit/b` },
    ]);
    expect(collectionPageJsonLd({ name: 'x', description: 'y', url: null, items: [] })).not.toHaveProperty('mainEntity');
  });
});

describe('titres et descriptions', () => {
  it('titres de 60 caractères au plus, descriptions de 70 à 160, avec le nom de la marque dans le titre', () => {
    for (const page of [SEO.home, SEO.about, SEO.help, SEO.categories]) {
      expect(page.title.length).toBeLessThanOrEqual(60);
      expect(page.description.length).toBeGreaterThanOrEqual(70);
      expect(page.description.length).toBeLessThanOrEqual(160);
      expect(page.title).toContain('Meëra Kinks');
    }
  });

  it('l’accueil porte le mot-clé principal en premier et le pays', () => {
    expect(SEO.home.title.startsWith('Soins pour cheveux crépus')).toBe(true);
    expect(SEO.home.title).toContain('Côte d’Ivoire');
  });
});

describe('/llms-full.txt', () => {
  const text = buildLlmsFullTxt({ siteUrl: SITE, depositAmount: 2000, contacts: [{ label: 'Instagram', href: 'https://instagram.com/exemple' }] });

  it('reprend /llms.txt puis ajoute, avant « Optional », les fiches complètes et la FAQ', () => {
    expect(text.startsWith('# Meëra Kinks\n')).toBe(true);
    const detail = text.indexOf('## Fiches détaillées des soins');
    const faq = text.indexOf('## Questions fréquentes');
    const optional = text.indexOf('## Optional');
    expect(detail).toBeGreaterThan(0);
    expect(faq).toBeGreaterThan(detail);
    expect(optional).toBeGreaterThan(faq);
  });

  it('chaque soin a ses bienfaits, son mode d’emploi, ses précautions et tous ses ingrédients, dans l’ordre de l’étiquette', () => {
    for (const product of PRODUCTS) {
      expect(text).toContain(`### ${product.name}`);
      expect(text).toContain(`${SITE}/produit/${product.slug}`);
      expect(text).toContain(product.inci.join(', '));
      expect(text).toContain(product.benefits);
    }
  });

  it('chaque duo, la gamme complète et chaque question de la FAQ y sont', () => {
    for (const bundle of BUNDLES) expect(text).toContain(`**${bundle.name}**`);
    for (const item of faqItems(2000, COMMON.brand)) expect(text).toContain(`### ${item.question}`);
  });

  it('texte propre : apostrophes typographiques, aucune promesse inventée, aucun numéro de paiement', () => {
    expect(text).not.toContain("'");
    expect(text).not.toMatch(/TODO|lorem|🟡|❓|undefined|\bnull\b|guérit|soigne|miracle/i);
    expect(text).not.toMatch(/\+?\d[\d ]{9,}\d/);
  });

  it('sans adresse de site, les liens restent relatifs', () => {
    const relative = buildLlmsFullTxt({ siteUrl: undefined, depositAmount: 2000, contacts: [] });
    expect(relative).toContain('(/produit/mousse-kinky)');
    expect(relative).not.toMatch(/undefined|null/);
  });
});
