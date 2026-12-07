import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CATALOGUE } from '@/content/catalogue';
import { UNBOXING } from '@/content/unboxing';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...(rest as object)}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const { ScrollUnboxing } = await import('@/components/shop/ScrollUnboxing');

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const framesDir = (kind: 'portrait' | 'landscape') => path.join(root, 'public', UNBOXING.basePath, kind);

// Cette section avait disparu de la landing parce que le composant et la feuille de style manquaient dans l'archive :
// ces tests vérifient que tout ce qui la fait fonctionner existe ET est branché.
describe('coffret piloté par le scroll : fichiers et branchement', () => {
  it('le composant et sa feuille de style existent', () => {
    expect(existsSync(path.join(root, 'src/components/shop/ScrollUnboxing.tsx'))).toBe(true);
    expect(existsSync(path.join(root, 'src/styles/unboxing.css'))).toBe(true);
  });

  it('la landing affiche <ScrollUnboxing /> juste après le guide (<Why />)', () => {
    const page = read('src/app/(boutique)/page.tsx');
    expect(page).toContain("import { ScrollUnboxing } from '@/components/shop/ScrollUnboxing';");
    const why = page.indexOf('<Why ');
    const unboxing = page.indexOf('<ScrollUnboxing />');
    expect(why).toBeGreaterThan(-1);
    expect(unboxing).toBeGreaterThan(why);
    // Rien d'autre entre les deux que le commentaire : la section vient bien « juste après » le guide.
    expect(page.slice(why, unboxing).match(/<[A-Z][A-Za-z]*/g)).toEqual(['<Why']);
  });

  it('le layout de la vitrine importe la feuille de style', () => {
    expect(read('src/app/(boutique)/layout.tsx')).toContain("import '@/styles/unboxing.css';");
  });

  it('le manifest correspond aux images présentes (portrait et paysage)', () => {
    const manifest = JSON.parse(readFileSync(path.join(root, 'public', UNBOXING.basePath, 'manifest.json'), 'utf8')) as Record<string, { count: number; width: number; height: number }>;
    for (const kind of ['portrait', 'landscape'] as const) {
      const files = readdirSync(framesDir(kind)).filter((name) => name.endsWith('.webp')).sort();
      expect(manifest[kind]?.count, kind).toBe(files.length);
      expect(files[0], kind).toBe('0001.webp');
      expect(files.at(-1), kind).toBe(`${String(files.length).padStart(4, '0')}.webp`);
      expect(manifest[kind]!.width / manifest[kind]!.height > 1, kind).toBe(kind === 'landscape');
    }
  });

  it('les URL de la séquence passent par Cloudinary', () => {
    const component = read('src/components/shop/ScrollUnboxing.tsx');
    expect(component).toContain("import { cld } from '@/lib/cloudinary-static';");
    expect(component).toContain('cld(`${UNBOXING.basePath}/${kind}/${String(index + 1).padStart(4, \'0\')}.webp`)');
  });

  it('les seuils des cartes sont croissants et chaque carte pointe vers un produit du catalogue', () => {
    const froms = UNBOXING.products.map((product) => product.from);
    expect([...froms].sort((a, b) => a - b)).toEqual(froms);
    expect(froms.every((value) => value > 0 && value < 1)).toBe(true);
    for (const product of UNBOXING.products) expect(CATALOGUE.some((entry) => entry.slug === product.slug), product.slug).toBe(true);
  });
});

describe('<ScrollUnboxing /> : rendu serveur', () => {
  const html = renderToStaticMarkup(<ScrollUnboxing />);

  it('le titre, la consigne et le nom accessible de l’image sont dans le HTML', () => {
    expect(html).toContain('id="unboxing-title"');
    expect(html).toContain(UNBOXING.title);
    expect(html).toContain(UNBOXING.hint);
    expect(html).toContain('role="img"');
    expect(html).toContain(UNBOXING.alt.replace(/’/g, '’'));
  });

  it('les trois soins sont des liens vers leur fiche, sans JavaScript', () => {
    for (const product of UNBOXING.products) {
      expect(html).toContain(`href="/produit/${product.slug}"`);
      expect(html).toContain(product.name);
      expect(html).toContain(product.size);
    }
  });

  it('la section a une ancre et commence en mode « chargement » (le décor de secours ne s’affiche pas à tort côté serveur)', () => {
    expect(html).toContain('id="coffret"');
    expect(html).toContain('data-mode="loading"');
    expect(html).not.toContain('data-still');
  });

  it('la feuille de style épingle la scène avec position: sticky et ne pose aucun overflow sur la piste', () => {
    const css = read('src/styles/unboxing.css');
    expect(css).toMatch(/\.unboxing-stage\s*\{[^}]*position:\s*sticky/);
    expect(css).toMatch(/\.unboxing-track\s*\{[^}]*height:\s*calc\(/);
    expect(css).not.toMatch(/\.unboxing-track\s*\{[^}]*overflow/);
  });
});
