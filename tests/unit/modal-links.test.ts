import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

// Bug du 6 déc. 2026 : dans le menu, Boutique / Contact / Notre histoire ne naviguaient qu'un clic sur deux. Le lien appelait `close`
// (`history.back()`, asynchrone) pendant que le routeur lançait sa propre navigation : les deux s'annulaient selon le timing.
// Règle : un lien d'un modal qui mène ailleurs utilise `leave` (retire l'ancre sur place + `replace`), jamais `close`.
describe('liens des modals (menu, panier, commande)', () => {
  const MODALS = ['MenuModal', 'CartModal', 'CheckoutModal'].map((name) => `src/components/shop/${name}.tsx`);

  it.each(MODALS)('%s : aucun <Link> ne ferme son modal avec `close`', (file) => {
    const source = read(file);
    expect(source).not.toMatch(/<Link[^>]*onClick=\{close\}/);
    expect(source).not.toMatch(/linkProps\s*=\s*\{\s*onClick:\s*close/);
  });

  it('useModal expose `leave` : retire l’ancre sur place (dismiss) et remplace l’entrée d’historique (replace)', () => {
    const source = read('src/components/shop/useModal.ts');
    expect(source).toMatch(/leave\s*=\s*useMemo\(\(\)\s*=>\s*\(\{\s*replace:\s*true as const,\s*onClick:\s*dismiss\s*\}\)/);
    expect(source).toMatch(/dismiss\s*=\s*useCallback\(\(\)\s*=>\s*dismissModal\(hash\)/);
  });

  it('le menu et le panier branchent `leave` sur leurs liens', () => {
    expect(read('src/components/shop/MenuModal.tsx')).toMatch(/leave:\s*linkProps/);
    const cart = read('src/components/shop/CartModal.tsx');
    expect((cart.match(/\{\.\.\.leave\}/g) ?? []).length).toBe(3);
    expect(cart).toContain('onNavigate={dismiss}');
    expect(read('src/components/shop/CheckoutModal.tsx')).toContain('{...leave}');
    expect(read('src/components/shop/DeliveryInfo.tsx')).toMatch(/onClick:\s*onNavigate,\s*replace:\s*true/);
  });

  it('dismissModal ne recule pas dans l’historique (replaceState) ; closeModal, lui, recule', () => {
    const source = read('src/lib/shop/modal-state.ts');
    const dismiss = source.slice(source.indexOf('export function dismissModal'));
    expect(dismiss).toContain('replaceState');
    expect(dismiss).not.toContain('history.back()');
    expect(source.slice(source.indexOf('export function closeModal'), source.indexOf('export function replaceModal'))).toContain('history.back()');
  });

  it('la transition de page remplace l’entrée du menu au lieu d’en ajouter une (Retour ne rouvre pas le menu)', () => {
    const source = read('src/components/shop/PageTransition.tsx');
    expect(source).toMatch(/window\.location\.hash === MODAL_HASHES\.menu\)\s*router\.replace\(target\)/);
    expect(source).toContain('router.push(target)');
  });
});
