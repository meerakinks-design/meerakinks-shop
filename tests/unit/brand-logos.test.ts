import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf-8');

describe('logos de la marque (public/brand)', () => {
  it('rideau « Mon compte » de l’administration : le logo de l’en-tête de la boutique remplace le titre', () => {
    const sheet = read('src/components/admin/AdminMobileMenu.tsx');
    const header = read('src/components/shop/Header.tsx');
    expect(sheet).toContain('cld(BRAND_LOGO_SRC, { width: 400 })');
    expect(sheet).toContain('className="admin-sheet-logo"');
    expect(sheet).not.toContain('admin-sheet-title');
    expect(sheet).not.toMatch(/<p[^>]*>Mon compte<\/p>/);
    expect(read('src/lib/constants/brand.ts')).toContain("BRAND_LOGO_SRC = '/brand/logo-meera-kinks.png'");
    expect(header).toContain('/brand/logo-meera-kinks.png'); // même fichier que l'en-tête
    expect(read('src/styles/admin.css')).toMatch(/\.admin-root \.admin-sheet-logo \{[^}]*height: 3rem/);
  });

  it('page Crédits : le logo AKATech (fichier sans fond) est en grand à droite du bloc AKATech Studio, sans fond ni cadre', () => {
    const page = read('src/app/(boutique)/credits/page.tsx');
    expect(page).toContain('className="credits-team-logo" src={AKATECH_LOGO_SRC}');
    expect(read('src/lib/constants/credits.ts')).toContain('/brand/akatech-studio-logo.webp');
    const css = read('src/styles/reading.css');
    const rule = css.split('\n').find((line) => line.startsWith('.credits-team-logo {')) ?? '';
    expect(rule).toContain('width: clamp(11rem');
    expect(rule).not.toMatch(/background|box-shadow|border|filter/);
    expect(css).toMatch(/@media \(min-width: 700px\) \{\s*\.credits-team \{ grid-template-columns: minmax\(0, 1fr\) auto; \}/);
  });
});
