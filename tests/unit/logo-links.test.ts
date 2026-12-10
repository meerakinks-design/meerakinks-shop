import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(file, 'utf8');

describe('logos cliquables', () => {
  it('tiroirs de la boutique (menu, panier, commande, confirmation) : le logo ramène à l’accueil et referme le tiroir', () => {
    const curtain = read('src/components/shop/CurtainModal.tsx');
    expect(curtain).toMatch(/<Link className="curtain-logo" href=\{PUBLIC_ROUTES\.home\}/);
    expect(curtain).toContain('{...modal.leave}');
    expect(curtain).toContain("querySelector<HTMLElement>('.curtain-close')?.focus"); // le focus reste sur ✕ à l’ouverture
  });

  it('en-tête de la boutique et pied de page : le logo mène à l’accueil', () => {
    expect(read('src/components/shop/Header.tsx')).toMatch(/<Link href=\{PUBLIC_ROUTES\.home\} className="brand"/);
    expect(read('src/components/shop/Footer.tsx')).toMatch(/<Link href=\{PUBLIC_ROUTES\.home\} className="footer-logo"/);
  });

  it('administration : tous les logos restent dans l’admin (tableau de bord), jamais la landing', () => {
    const shell = read('src/components/admin/AdminShell.tsx');
    expect(shell.match(/<Link href=\{ADMIN_HOME_PATH\} className="admin-(header-)?brand"/g)).toHaveLength(2);
    const sheet = read('src/components/admin/AdminMobileMenu.tsx');
    expect(sheet).toMatch(/<Link href=\{ADMIN_HOME_PATH\} className="admin-sheet-brand"/);
    for (const file of ['src/components/admin/AdminShell.tsx', 'src/components/admin/AdminMobileMenu.tsx']) {
      expect(read(file)).not.toContain('PUBLIC_ROUTES.home');
    }
  });
});
