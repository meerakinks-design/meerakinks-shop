import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DELIVERY_FEES,
  DELIVERY_FEES_NOTE,
  DELIVERY_FEE_DEPENDS_ON,
  DELIVERY_FEE_IS_MINIMUM,
  DELIVERY_FEE_MAX,
  DELIVERY_FEE_MIN,
  deliveryFeeDisplay,
  deliveryFeeLine,
  deliveryFeeRange,
  deliveryFeeTag,
  deliveryFeeText,
  totalText,
} from '@/content/livraison';

// Livraison à Abidjan (5 déc. 2026) : « de 1 000 à 2 500 FCFA » selon la commune. Un essai à « à partir de 1 500 FCFA » était une erreur.
// International (8-9 déc. 2026) : fourchette INDICATIVE « de 6 500 à 12 000 FCFA » jusqu'à 1 kg de colis, « à partir de 12 000 FCFA » au-delà ; le vrai montant est confirmé sur WhatsApp.
const flat = (text: string) => text.replace(/[\u202f\u00a0]/g, ' ');
const root = path.resolve(__dirname, '../..');

describe('frais de livraison : Abidjan de 1 000 à 2 500 FCFA, international de 6 500 à 12 000 FCFA (indicatif), intérieur fixe', () => {
  it('la table : 1 000 (minimum, celui du total estimé) et 2 500 (maximum) à Abidjan ; 2 500 à l’intérieur ; 6 500 à 12 000 à l’international', () => {
    expect(DELIVERY_FEES).toEqual({ ABIDJAN: 1000, INTERIOR: 2500, INTERNATIONAL: 6500 });
    expect(DELIVERY_FEE_MAX).toEqual({ ABIDJAN: 2500, INTERNATIONAL: 12000 });
    expect(DELIVERY_FEE_MIN).toBe(1000);
  });

  it('Abidjan et l’international ont une fourchette ; l’intérieur est fixe', () => {
    expect(deliveryFeeRange('ABIDJAN')).toEqual({ min: 1000, max: 2500 });
    expect(deliveryFeeRange('INTERIOR')).toBeNull();
    expect(deliveryFeeRange('INTERNATIONAL')).toEqual({ min: 6500, max: 12000 });
    expect(DELIVERY_FEE_IS_MINIMUM).toEqual({ ABIDJAN: true, INTERIOR: false, INTERNATIONAL: true });
    expect(DELIVERY_FEE_DEPENDS_ON).toEqual({ ABIDJAN: 'la commune', INTERNATIONAL: 'le poids' });
  });

  it('les textes annoncés au client : « de 1 000 à 2 500 FCFA » à Abidjan, jamais « à partir de »', () => {
    expect(flat(deliveryFeeDisplay('ABIDJAN'))).toBe('de 1 000 à 2 500 FCFA');
    expect(flat(deliveryFeeTag('ABIDJAN'))).toBe('de 1 000 à 2 500 FCFA');
    expect(flat(deliveryFeeLine('ABIDJAN'))).toBe('Livraison à Abidjan : de 1 000 à 2 500 FCFA, selon la commune.');
    expect(flat(DELIVERY_FEES_NOTE)).toContain('la livraison est de 1 000 à 2 500 FCFA selon la commune');
    expect(flat(deliveryFeeDisplay('INTERIOR'))).toBe('2 500 FCFA');
    expect(flat(deliveryFeeTag('INTERIOR'))).toBe('2 500 FCFA + commande');
    expect(flat(deliveryFeeDisplay('INTERNATIONAL'))).toBe('de 6 500 à 12 000 FCFA');
    expect(flat(deliveryFeeTag('INTERNATIONAL'))).toBe('de 6 500 à 12 000 FCFA + commande');
    expect(flat(deliveryFeeLine('INTERNATIONAL'))).toBe('Expédition internationale (Afrique et Europe) : de 6 500 à 12 000 FCFA, selon le poids (à partir de 12 000 FCFA au-delà de 1 kg).');
    expect(flat(DELIVERY_FEES_NOTE)).toContain('À l’international, ils sont de 6 500 à 12 000 FCFA selon le poids de la commande (à partir de 12 000 FCFA au-delà de 1 kg)');
    expect(flat(DELIVERY_FEES_NOTE)).toContain('Cette fourchette est indicative');
    expect(flat(DELIVERY_FEES_NOTE)).toContain('à l’international, le total vous est confirmé avec les frais');
    expect(flat(DELIVERY_FEES_NOTE)).not.toContain('6 000');
    for (const text of [deliveryFeeDisplay('ABIDJAN'), deliveryFeeTag('ABIDJAN'), deliveryFeeLine('ABIDJAN')]) {
      expect(text).not.toContain('à partir de'); // Abidjan : une fourchette, jamais « à partir de »
    }
    for (const text of [deliveryFeeDisplay('ABIDJAN'), deliveryFeeTag('ABIDJAN'), deliveryFeeLine('ABIDJAN'), DELIVERY_FEES_NOTE]) {
      expect(flat(text)).not.toContain('1 500');
    }
  });

  it('sur une commande : la fourchette tant que le minimum est inscrit, le montant exact si l’équipe l’a fixé autrement', () => {
    expect(deliveryFeeText('ABIDJAN', null)).toBe('à confirmer');
    expect(deliveryFeeText('ABIDJAN', null, 'À confirmer')).toBe('À confirmer');
    expect(flat(deliveryFeeText('ABIDJAN', 1000))).toBe('de 1 000 à 2 500 FCFA');
    expect(flat(deliveryFeeText('ABIDJAN', 1800))).toBe('1 800 FCFA');
    expect(flat(deliveryFeeText('INTERIOR', 2500))).toBe('2 500 FCFA');
    expect(flat(deliveryFeeText('INTERNATIONAL', 6000))).toBe('à partir de 6 000 FCFA'); // ancienne commande, enregistrée avec l'ancien minimum
    expect(flat(deliveryFeeText('INTERNATIONAL', 6500))).toBe('6 500 FCFA'); // montant confirmé par la vendeuse : écrit tel quel, même s'il vaut le bas de la fourchette
    expect(flat(deliveryFeeText('INTERNATIONAL', 8500))).toBe('8 500 FCFA');
  });

  it('à l’international sans frais confirmés : la fourchette du poids du colis, suivie de « à confirmer »', () => {
    expect(flat(deliveryFeeText('INTERNATIONAL', null))).toBe('de 6 500 à 12 000 FCFA, à confirmer');
    expect(flat(deliveryFeeText('INTERNATIONAL', null, 'À confirmer', 800))).toBe('de 6 500 à 12 000 FCFA, à confirmer');
    expect(flat(deliveryFeeText('INTERNATIONAL', null, 'à confirmer', 1300))).toBe('à partir de 12 000 FCFA, à confirmer');
    expect(totalText('INTERNATIONAL', null, null)).toBe('à confirmer');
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
