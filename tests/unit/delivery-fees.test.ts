import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DELIVERY_FEES,
  DELIVERY_FEES_NOTE,
  DELIVERY_FEE_MAX,
  DELIVERY_FEE_MIN,
  deliveryFeeDisplay,
  deliveryFeeLine,
  deliveryFeeRange,
  deliveryFeeTag,
  deliveryFeeText,
} from '@/content/livraison';

// Livraison à Abidjan (5 déc. 2026) : « de 1 000 à 2 500 FCFA » selon la commune. Un essai à « à partir de 1 500 FCFA » était une erreur.
const flat = (text: string) => text.replace(/[\u202f\u00a0]/g, ' ');
const root = path.resolve(__dirname, '../..');

describe('frais de livraison : Abidjan de 1 000 à 2 500 FCFA, le reste fixe', () => {
  it('la table : 1 000 (minimum, celui du total estimé) et 2 500 (maximum) à Abidjan ; 2 500 à l’intérieur ; 6 000 à l’international', () => {
    expect(DELIVERY_FEES).toEqual({ ABIDJAN: 1000, INTERIOR: 2500, INTERNATIONAL: 6000 });
    expect(DELIVERY_FEE_MAX).toEqual({ ABIDJAN: 2500 });
    expect(DELIVERY_FEE_MIN).toBe(1000);
  });

  it('seule la zone d’Abidjan a une fourchette ; les autres ont un tarif fixe', () => {
    expect(deliveryFeeRange('ABIDJAN')).toEqual({ min: 1000, max: 2500 });
    expect(deliveryFeeRange('INTERIOR')).toBeNull();
    expect(deliveryFeeRange('INTERNATIONAL')).toBeNull();
  });

  it('les textes annoncés au client : « de 1 000 à 2 500 FCFA » à Abidjan, jamais « à partir de »', () => {
    expect(flat(deliveryFeeDisplay('ABIDJAN'))).toBe('de 1 000 à 2 500 FCFA');
    expect(flat(deliveryFeeTag('ABIDJAN'))).toBe('de 1 000 à 2 500 FCFA');
    expect(flat(deliveryFeeLine('ABIDJAN'))).toBe('Livraison à Abidjan : de 1 000 à 2 500 FCFA, selon la commune.');
    expect(flat(DELIVERY_FEES_NOTE)).toContain('la livraison est de 1 000 à 2 500 FCFA selon la commune');
    expect(flat(deliveryFeeDisplay('INTERIOR'))).toBe('2 500 FCFA');
    expect(flat(deliveryFeeTag('INTERIOR'))).toBe('2 500 FCFA + commande');
    expect(flat(deliveryFeeTag('INTERNATIONAL'))).toBe('6 000 FCFA + commande');
    for (const text of [deliveryFeeDisplay('ABIDJAN'), deliveryFeeTag('ABIDJAN'), deliveryFeeLine('ABIDJAN'), DELIVERY_FEES_NOTE]) {
      expect(text).not.toContain('à partir de');
      expect(flat(text)).not.toContain('1 500');
    }
  });

  it('sur une commande : la fourchette tant que le minimum est inscrit, le montant exact si l’équipe l’a fixé autrement', () => {
    expect(deliveryFeeText('ABIDJAN', null)).toBe('à confirmer');
    expect(deliveryFeeText('ABIDJAN', null, 'À confirmer')).toBe('À confirmer');
    expect(flat(deliveryFeeText('ABIDJAN', 1000))).toBe('de 1 000 à 2 500 FCFA');
    expect(flat(deliveryFeeText('ABIDJAN', 1800))).toBe('1 800 FCFA');
    expect(flat(deliveryFeeText('INTERIOR', 2500))).toBe('2 500 FCFA');
    expect(flat(deliveryFeeText('INTERNATIONAL', 6000))).toBe('6 000 FCFA');
  });

  it('les montants ne sont écrits qu’à UN endroit : aucun tarif de livraison à la main dans la FAQ, l’Aide et les pages légales', () => {
    for (const file of ['src/content/faq.ts', 'src/content/aide.ts', 'src/content/legal-pages.ts']) {
      const code = readFileSync(path.resolve(root, file), 'utf-8')
        .split('\n')
        .filter((line) => !/^\s*(\/\/|\/\*|\*)/.test(line))
        .join('\n');
      expect(code, file).not.toMatch(/\b1[ .\u202f\u00a0]?000\b|\b2[ .\u202f\u00a0]?500\b|\b1[ .\u202f\u00a0]?500\b/);
    }
  });
});
