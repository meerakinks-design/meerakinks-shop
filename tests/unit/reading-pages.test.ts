import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ABOUT } from '@/content/about';
import { CREDITS } from '@/content/credits';
import { SEO } from '@/content/seo';
import { AKATECH_NAME } from '@/lib/constants/credits';

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');
const textOf = (value: unknown): string => (typeof value === 'string' ? value : Array.isArray(value) ? value.map(textOf).join('\n') : value && typeof value === 'object' ? Object.values(value).map(textOf).join('\n') : '');

describe('page Crédits', () => {
  it('dit ce qu’AKATech Studio a réalisé : le site web, le jeu et les images en 3D', () => {
    expect(CREDITS.teamTitle).toBe(AKATECH_NAME);
    const text = textOf(CREDITS);
    for (const expected of ['site web', 'Cosmetic Smash', 'images en 3D']) expect(text).toContain(expected);
  });

  it('ne reprend pas le paragraphe de citation de l’exemple et ne nomme que ce qui est confirmé', () => {
    const text = textOf(CREDITS);
    expect(text).not.toMatch(/REKOLLECTE|expansion|« AKATech Studio conçoit|registre papier/i);
    expect(CREDITS.items.map((item) => item.id)).toEqual(['site', 'jeu', 'images-3d']);
  });

  it('SEO : la description correspond à la page', () => {
    expect(SEO.credits.description).toContain('3D');
  });
});

describe('page À propos', () => {
  it('reprend le texte du PDF « Biographie » : la fondatrice, puis la biographie de la marque', () => {
    const text = textOf(ABOUT);
    expect(ABOUT.title).toBe('Biographie');
    expect(ABOUT.founder.title).toBe('La fondatrice');
    expect(ABOUT.founder.lead).toContain('Yappi Akouassi');
    expect(ABOUT.founder.text).toHaveLength(2);
    expect(ABOUT.brand.title).toBe('Biographie de la marque');
    expect(ABOUT.brand.lead).toBe('Moins de promesses. Plus de résultats.');
    expect(ABOUT.brand.intro).toHaveLength(2);
    expect(ABOUT.brand.outro).toHaveLength(3);
    expect(ABOUT.brand.outro.at(-1)).toBe('Meëra Kinks, c’est le soin capillaire simple, efficace et fait pour nos kinks.');
    expect(ABOUT.brand.signature).toBe('Embrassez vos kinks !');
    expect(text).not.toMatch(/vendeuse|\[[^\]]*\]|TODO|lorem|🟡|❓/i);
    expect(text).not.toContain("'"); // apostrophes typographiques partout
  });

  it('l’ancien texte (histoire de Merveille, « Notre vision ») a disparu, y compris du SEO', () => {
    expect(textOf(ABOUT)).not.toMatch(/Merveille|Notre vision|acceptation de soi/);
    expect(SEO.about.description).toContain('Yappi Akouassi');
    expect(SEO.about.title + SEO.about.description).not.toMatch(/Merveille|Notre histoire/);
  });

  it('tableau couleur → besoin : orange = hydratation, marron = nutrition, jaune = lavage et pousse', () => {
    expect(ABOUT.brand.colorsHead).toEqual({ color: 'Couleur', need: 'Besoin' });
    expect(ABOUT.brand.colors.map(({ id, name, need }) => [id, name, need])).toEqual([
      ['orange', 'Orange', 'l’hydratation'],
      ['marron', 'Marron', 'la nutrition'],
      ['jaune', 'Jaune', 'le lavage et la pousse'],
    ]);
    const source = read('src/app/(boutique)/a-propos/page.tsx');
    expect(source).toContain('<table className="about-colors">');
    expect(source).toContain('scope="col"');
    const css = read('src/styles/reading.css');
    for (const id of ['orange', 'marron', 'jaune']) expect(css).toContain(`.about-swatch[data-color='${id}']`);
  });

  it('écrit la marque avec le tréma', () => {
    expect(textOf(ABOUT)).not.toMatch(/Meera/);
  });

  it('les deux images (inchangées) existent dans public/about : portrait, et flacon détouré avec fond transparent', () => {
    for (const image of [ABOUT.founder.portrait, ABOUT.brand.image]) {
      expect(image.alt.length).toBeGreaterThan(20);
      const file = readFileSync(path.join(process.cwd(), 'public', image.src));
      expect(file.toString('ascii', 8, 12)).toBe('WEBP');
      expect(file.length).toBeLessThan(400_000);
    }
    const cutout = readFileSync(path.join(process.cwd(), 'public', ABOUT.brand.image.src));
    expect(cutout.toString('ascii', 12, 16)).toBe('VP8X');
    expect((cutout[20] as number) & 0x10).toBe(0x10); // canal alpha présent : pas d'arrière-plan
  });

  it('la page place le flacon juste après le titre « Biographie de la marque », avant ses paragraphes', () => {
    const source = read('src/app/(boutique)/a-propos/page.tsx');
    const title = source.indexOf('copy.brand.title');
    const image = source.indexOf('copy.brand.image.src');
    const paragraphs = source.indexOf('copy.brand.intro.map');
    expect(title).toBeGreaterThan(-1);
    expect(image).toBeGreaterThan(title);
    expect(paragraphs).toBeGreaterThan(image);
    expect(source.indexOf('copy.founder.portrait.src')).toBeGreaterThan(-1);
  });
});

describe('mise en page des pages de lecture', () => {
  const css = read('src/styles/reading.css');

  it('les titres de page utilisent la police et la taille des titres de section de la landing', () => {
    const rule = css.slice(css.indexOf('.reading-page > h1 {'), css.indexOf('}', css.indexOf('.reading-page > h1 {')));
    expect(rule).toContain('font-family: var(--font-logo)');
    expect(rule).toContain('font-size: var(--text-title)');
  });

  it('le texte n’est plus limité à une colonne étroite et aucun fond coloré n’est ajouté', () => {
    expect(css).toContain('.reading-page :is(p, li, dd) { max-width: none;');
    expect(css).not.toMatch(/background(-color)?:\s*(var\(--color-(orange|primary|brown|surface)\)|#)/);
  });

  it('les cinq pages légales, les crédits et l’à propos utilisent cette mise en page (plus de colonne étroite)', () => {
    for (const file of ['src/components/shop/LegalDocument.tsx', 'src/app/(boutique)/credits/page.tsx', 'src/app/(boutique)/a-propos/page.tsx']) {
      const source = read(file);
      expect(source, file).toContain('reading-page');
      expect(source, file).not.toContain('page-narrow');
    }
    expect(read('src/app/(boutique)/layout.tsx')).toContain("import '@/styles/reading.css';");
  });
});

describe('plus de « la vendeuse » dans les textes affichés', () => {
  it('ni dans les textes du site, ni dans les formulaires, ni dans les emails', () => {
    for (const file of ['src/content/livraison.ts', 'src/content/faq.ts', 'src/content/privacy.ts', 'src/content/legal-pages.ts', 'src/components/shop/CheckoutForm.tsx', 'src/components/shop/OrderSummary.tsx', 'src/components/shop/OrderConfirmation.tsx', 'src/server/services/email-templates.ts', 'src/app/admin/login/page.tsx']) {
      const visible = read(file)
        .split('\n')
        .filter((line) => !/^\s*(\/\/|\/\*|\*)/.test(line))
        .join('\n');
      expect(visible, file).not.toMatch(/vendeuse/i);
    }
  });
});
