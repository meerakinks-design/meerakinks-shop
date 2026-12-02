import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('ajustements d’interface du 1er décembre 2026', () => {
  it('fiche produit : une seule colonne qui ne déborde pas de l’écran (minmax(0, 1fr))', () => {
    const css = read('src/styles/shop.css');
    expect(css).toMatch(/\.product-layout \{ display: grid; grid-template-columns: minmax\(0, 1fr\);/);
    expect(css).toMatch(/\.product-info > \* \{[^}]*min-width: 0/);
    expect(css).toMatch(/\.purchase-add \{ flex-wrap: wrap;/);
  });

  it('loader : plus de tache de couleur derrière les produits, et des produits plus grands', () => {
    const css = read('src/styles/ui.css');
    expect(css).not.toContain('intro-disc');
    expect(read('src/components/shop/IntroLoader.tsx')).not.toContain('intro-disc');
    expect(css).toContain('.intro-item { position: absolute; top: 50%; left: 50%; width: clamp(8.5rem, 36vw, 16rem);');
  });

  it('fiche produit : l’accordéon « Infos livraison et expéditions » remplace l’encadré « Paiement et livraison »', () => {
    const page = read('src/app/(boutique)/produit/[slug]/page.tsx');
    expect(page).toContain('<DeliveryInfo depositAmount={settings.depositAmount} />');
    expect(page).not.toContain('product-note');
    expect(page).not.toContain('paymentReminder');
  });

  it('admin : « Paramètres » est dans le tiroir du compte (propriétaire), à côté de « Mot de passe », et plus dans la navigation', () => {
    const account = read('src/app/admin/(protege)/AdminAccount.tsx');
    expect(account).toContain('ADMIN_SETTINGS_PATH');
    expect(account.indexOf('Paramètres')).toBeGreaterThan(0);
    expect(account.indexOf('Paramètres')).toBeLessThan(account.indexOf('Mot de passe'));
    expect(account).toMatch(/isOwner && \(\s*<li>\s*<Link href=\{ADMIN_SETTINGS_PATH\}>Paramètres/);
    expect(read('src/components/admin/AdminNav.tsx')).not.toContain("href: '/admin/parametres'");
  });
});
