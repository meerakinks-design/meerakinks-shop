import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf-8');

// Tous les <select> du site sont habillés en CSS (plus de flèche ni de liste native). Les fichiers qui en contiennent sont listés ici :
// un nouveau <select> dans un composant ci-dessous doit rester dans l'un des conteneurs couverts par la règle.
describe('listes déroulantes <select>', () => {
  const ui = read('src/styles/ui.css');
  const admin = read('src/styles/admin.css');

  it('boutique : une règle commune retire l’apparence native et pose la flèche, avec une spécificité qui bat les champs existants', () => {
    const block = ui.slice(ui.indexOf('Listes déroulantes (<select>) de la boutique'));
    expect(block).toContain('appearance: none');
    expect(block).toContain('-webkit-appearance: none');
    expect(block).toContain('background-image: var(--select-chevron)');
    expect(block).toContain('padding-inline-end');
    expect(block).toContain('select:not([multiple]):not([size]):not([hidden])');
  });

  it('boutique : tous les conteneurs de select de la vitrine sont couverts', () => {
    const rule = ui.slice(ui.indexOf(':is(.field, .contact-form'), ui.indexOf('select:not([multiple])'));
    for (const container of ['.field', '.contact-form', '.checkout-form', '.contact-input', '.menu-lang', '.menu-currency', '.currency-select-page', '.purchase-row']) {
      expect(rule).toContain(container);
    }
  });

  it('boutique : le choix d’option de la fiche produit (.purchase-row select) est enfin stylé', () => {
    expect(ui).toMatch(/\.purchase-row select \{[^}]*border-radius: 12px/);
  });

  it('boutique : la liste ouverte reprend les couleurs de la marque', () => {
    expect(ui).toMatch(/select option \{[^}]*background: var\(--color-beige\)/);
  });

  it('back-office : flèche personnalisée et pas d’apparence native', () => {
    expect(admin).toMatch(/\.admin-root \.field select, \.admin-root \.inline-fields select \{ appearance: none/);
    expect(admin).toContain('.admin-root select option');
  });

  it('chaque <select> de la vitrine est dans un conteneur couvert par la règle', () => {
    const covered = /className="(?:[^"]*\b)?(?:field|contact-form|checkout-form|contact-input|menu-lang|menu-currency|currency-select-page|purchase-row|inline-fields)\b/;
    const files = ['src/components/shop/ProductPurchase.tsx', 'src/components/shop/CurrencySelect.tsx', 'src/components/shop/LanguageSelect.tsx', 'src/components/shop/CheckoutForm.tsx', 'src/components/shop/ContactForm.tsx'];
    for (const file of files) {
      const source = read(file);
      expect(source, file).toContain('<select');
      expect(covered.test(source), file).toBe(true);
    }
  });
});

describe('badges de commande', () => {
  it('l’emoji remplace le petit point et utilise la police emoji de l’appareil', () => {
    const admin = read('src/styles/admin.css');
    expect(admin).toContain('.admin-root .badge:has(> .status-emoji)::before { display: none; }');
    expect(admin).toContain("'Apple Color Emoji'");
    expect(admin).toContain('.admin-root .next-move');
  });
});
