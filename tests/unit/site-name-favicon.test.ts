import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';
import { metadata } from '@/app/layout';
import { SITE_ALTERNATE_NAMES, SITE_NAME } from '@/content/seo';
import { serializeJsonLd } from '@/lib/shop/json-ld';
import { websiteJsonLd } from '@/lib/shop/seo';
import cloudinary from '../../config/cloudinary-media.json';

const PUBLIC = path.resolve(__dirname, '../../public');
const read = (file: string) => readFileSync(path.join(PUBLIC, file));

/** Largeur et hauteur d'un PNG (en-tête IHDR). */
const pngSize = (file: string) => {
  const bytes = read(file);
  expect(bytes.subarray(1, 4).toString('latin1'), file).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colorType: bytes[25] };
};

describe('nom du site dans Google : « Meëra Kinks » au-dessus du domaine', () => {
  it('le bloc WebSite porte le nom en casse normale, ses variantes sans accent et l’adresse exacte de l’accueil', () => {
    const data = websiteJsonLd(SITE_NAME, SITE_ALTERNATE_NAMES, 'https://www.meerakinks.com/');
    expect(data).toMatchObject({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Meëra Kinks', url: 'https://www.meerakinks.com/', inLanguage: 'fr' });
    expect(data.alternateName).toEqual(['Meera Kinks', 'MeeraKinks']);
    // Aucune variante ne répète le nom principal, et aucune n'est le domaine (c'est ce que Google affiche déjà dessous).
    expect(SITE_ALTERNATE_NAMES).not.toContain(SITE_NAME);
    for (const name of SITE_ALTERNATE_NAMES) expect(name).not.toMatch(/\.(com|ci)/i);
  });

  it('sans adresse de site configurée, aucune adresse n’est inventée', () => {
    const data = websiteJsonLd(SITE_NAME, SITE_ALTERNATE_NAMES, null);
    expect(data).not.toHaveProperty('url');
    expect(JSON.parse(serializeJsonLd(data)).name).toBe('Meëra Kinks');
  });

  it('sans variante, la clé alternateName est absente (pas de liste vide)', () => {
    expect(websiteJsonLd('Meëra Kinks', [], 'https://www.meerakinks.com/')).not.toHaveProperty('alternateName');
  });
});

describe('favicon : lisible dans Google et dans l’onglet', () => {
  it('favicon.ico contient 16, 32 et 48 px (PNG dans l’ICO) ; 48 px est celui que Google retient', () => {
    const ico = read('favicon.ico');
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]);
    const count = ico.readUInt16LE(4);
    const sizes = Array.from({ length: count }, (_, index) => ico[6 + index * 16] as number).sort((a, b) => a - b);
    expect(sizes).toEqual([16, 32, 48]);
    for (let index = 0; index < count; index += 1) {
      const entry = 6 + index * 16;
      const offset = ico.readUInt32LE(entry + 12);
      const length = ico.readUInt32LE(entry + 8);
      expect(ico.subarray(offset + 1, offset + 4).toString('latin1')).toBe('PNG');
      expect(offset + length).toBeLessThanOrEqual(ico.length);
    }
  });

  it('les PNG déclarés sont carrés, d’un côté multiple de 48 px, avec transparence (RGBA)', () => {
    for (const [file, side] of [['brand/favicon-48.png', 48], ['brand/favicon-192.png', 192]] as const) {
      const { width, height, colorType } = pngSize(file);
      expect({ file, width, height }).toEqual({ file, width: side, height: side });
      expect(width % 48).toBe(0);
      expect(colorType).toBe(6);
    }
  });

  it('le layout racine déclare les mêmes fichiers, ICO et PNG (jamais de WebP pour un favicon)', () => {
    const icons = (metadata.icons as { icon: Array<{ url: string; sizes?: string }> }).icon;
    expect(icons.map((icon) => icon.url)).toEqual(['/favicon.ico', '/brand/favicon-48.png', '/brand/favicon-192.png']);
    expect(icons.map((icon) => icon.sizes)).toEqual(['48x48', '48x48', '192x192']);
    for (const icon of icons) expect(icon.url).toMatch(/\.(ico|png)$/);
  });

  it('le manifeste n’annonce que des icônes qui existent, à la taille annoncée', () => {
    for (const icon of manifest().icons ?? []) {
      const [declared] = String(icon.sizes).split('x').map(Number);
      expect(pngSize(String(icon.src).replace(/^\//, '')).width, String(icon.src)).toBe(declared);
    }
  });

  it('les icônes restent servies par le site lui-même, jamais par Cloudinary', () => {
    for (const file of ['favicon.ico', 'brand/favicon-48.png', 'brand/favicon-192.png', 'brand/favicon-icon.png']) expect(cloudinary.localOnly).toContain(file);
  });
});
