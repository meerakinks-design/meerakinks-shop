import { describe, expect, it } from 'vitest';
import { LIGHT_PARCEL_LIMIT_GRAMS, PACKED_WEIGHT_GRAMS, PARCEL_PACKAGING_GRAMS, defaultPackedWeight } from '@/content/poids';
import { formatKilograms, parcelWeightGrams, unitWeightGrams } from '@/lib/shop/shipping-weight';
import { internationalFeeBounds } from '@/content/livraison';

describe('poids estimé des soins et des offres', () => {
  it('un soin a son poids, emballé (contenu + flacon ou pot)', () => {
    expect(defaultPackedWeight('mousse-kinky')).toBe(PACKED_WEIGHT_GRAMS['mousse-kinky']);
    // La Mousse Kinky est passée à 300 ml (9 déc. 2026) : plus lourde que les 330 g estimés pour 250 ml.
    expect(PACKED_WEIGHT_GRAMS['mousse-kinky']).toBeGreaterThan(330);
    expect(defaultPackedWeight('elixir-wunter')).toBe(110);
  });

  it('un duo ou la gamme complète pèse la somme de ses soins', () => {
    expect(defaultPackedWeight('duo-jaune')).toBe(PACKED_WEIGHT_GRAMS['mousse-kinky']! + PACKED_WEIGHT_GRAMS['elixir-wunter']!);
    const all = Object.values(PACKED_WEIGHT_GRAMS).reduce((sum, grams) => sum + grams, 0);
    expect(defaultPackedWeight('gamme-kinks-complete')).toBe(all);
  });

  it('un produit inconnu, ou sans slug, n’a pas de poids : on n’invente rien', () => {
    expect(defaultPackedWeight('produit-ajoute-plus-tard')).toBeNull();
    expect(defaultPackedWeight(null)).toBeNull();
    expect(defaultPackedWeight(undefined)).toBeNull();
  });
});

describe('poids saisi dans la fiche produit', () => {
  it('l’emporte toujours sur l’estimation, arrondi au gramme', () => {
    expect(unitWeightGrams({ slug: 'mousse-kinky', weightGrams: 412.4 })).toBe(412);
  });

  it('absent, nul ou négatif : retour à l’estimation du catalogue', () => {
    const estimate = PACKED_WEIGHT_GRAMS['slik'];
    expect(unitWeightGrams({ slug: 'slik', weightGrams: null })).toBe(estimate);
    expect(unitWeightGrams({ slug: 'slik', weightGrams: 0 })).toBe(estimate);
    expect(unitWeightGrams({ slug: 'slik', weightGrams: -5 })).toBe(estimate);
  });

  it('aucun poids connu nulle part : null', () => {
    expect(unitWeightGrams({ slug: 'inconnu', weightGrams: null })).toBeNull();
  });
});

describe('poids du colis', () => {
  it('somme des articles × quantités, plus le carton UNE seule fois', () => {
    const lines = [
      { slug: 'elixir-wunter', quantity: 2, weightGrams: null },
      { slug: 'brume', quantity: 1, weightGrams: null },
    ];
    expect(parcelWeightGrams(lines)).toBe(2 * 110 + 250 + PARCEL_PACKAGING_GRAMS);
  });

  it('prend le poids de la fiche quand il est saisi', () => {
    expect(parcelWeightGrams([{ slug: 'brume', quantity: 2, weightGrams: 300 }])).toBe(600 + PARCEL_PACKAGING_GRAMS);
  });

  it('un seul article sans poids connu rend le colis « à peser » (null), jamais un poids inventé', () => {
    expect(parcelWeightGrams([{ slug: 'brume', quantity: 1, weightGrams: null }, { slug: 'nouveau', quantity: 1, weightGrams: null }])).toBeNull();
  });

  it('aucune ligne (ou quantité nulle) : null', () => {
    expect(parcelWeightGrams([])).toBeNull();
    expect(parcelWeightGrams([{ slug: 'brume', quantity: 0, weightGrams: null }])).toBeNull();
  });

  it('un colis de deux soins reste sous 1 kg ; la gamme complète le dépasse', () => {
    const light = parcelWeightGrams([{ slug: 'duo-jaune', quantity: 1, weightGrams: null }])!;
    const heavy = parcelWeightGrams([{ slug: 'gamme-kinks-complete', quantity: 1, weightGrams: null }])!;
    expect(light).toBeLessThanOrEqual(LIGHT_PARCEL_LIMIT_GRAMS);
    expect(heavy).toBeGreaterThan(LIGHT_PARCEL_LIMIT_GRAMS);
  });
});

describe('fourchette indicative selon le poids', () => {
  it('jusqu’à 1 kg : de 6 500 à 12 000 FCFA ; au-delà : à partir de 12 000 FCFA, sans plafond', () => {
    expect(internationalFeeBounds(LIGHT_PARCEL_LIMIT_GRAMS)).toEqual({ min: 6500, max: 12000 });
    expect(internationalFeeBounds(LIGHT_PARCEL_LIMIT_GRAMS + 1)).toEqual({ min: 12000, max: null });
  });

  it('poids inconnu : la fourchette générale, la vendeuse pèse', () => {
    expect(internationalFeeBounds(null)).toEqual({ min: 6500, max: 12000 });
  });
});

describe('affichage du poids', () => {
  it('toujours en kilogrammes, deux décimales, virgule française', () => {
    expect(formatKilograms(480)).toMatch(/^0,48\s*kg$/);
    expect(formatKilograms(1710)).toMatch(/^1,71\s*kg$/);
  });
});
