import { describe, expect, it } from 'vitest';
import { MAX_PROMO_PERCENT } from '@/lib/constants/promotions';
import {
  applyPromotionPrices,
  isPromotionActive,
  periodsOverlap,
  pickBannerPromotion,
  promoPrice,
  promotionCovers,
  promotionState,
  resolvePrice,
  type PromotionRule,
} from '@/lib/shop/promotion-pricing';

const at = (iso: string) => new Date(iso);
const START = at('2026-12-01T00:00:00Z');
const END = at('2026-12-15T23:59:00Z');
const NOW = at('2026-12-05T12:00:00Z');

const rule = (overrides: Partial<PromotionRule> = {}): PromotionRule => ({
  id: 'promo1',
  percent: 20,
  scope: 'ALL',
  categoryIds: [],
  startsAt: START,
  endsAt: END,
  stoppedAt: null,
  ...overrides,
});

describe('promoPrice — arrondi au multiple de 50 FCFA', () => {
  it.each([
    [6000, 20, 4800], // Mousse Kinky
    [4500, 20, 3600], // Elixir Wunter
    [8000, 20, 6400], // Velvet
    [10500, 20, 8400], // Duo jaune (prix normal)
    [12000, 20, 9600], // Duo orange
    [34500, 20, 27600], // Gamme complète
  ])('%i FCFA à −%i %% donne %i FCFA', (regular, percent, expected) => {
    expect(promoPrice(regular, percent)).toBe(expected);
  });

  it('−15 % sur 4 500 donne 3 825, arrondi à 3 850 (la moitié monte)', () => {
    expect(promoPrice(4500, 15)).toBe(3850);
  });

  it('reste un multiple de 50 et reste inférieur au prix normal', () => {
    for (const price of [1000, 2550, 4700, 9990, 15250, 34500]) {
      for (const percent of [1, 7, 10, 15, 25, 33, 50, 70]) {
        const result = promoPrice(price, percent);
        if (result === null) continue;
        expect(result % 50).toBe(0);
        expect(result).toBeLessThan(price);
        expect(result).toBeGreaterThanOrEqual(50);
      }
    }
  });

  it('refuse un pourcentage hors bornes ou non entier', () => {
    for (const percent of [0, -5, MAX_PROMO_PERCENT + 1, 200, 20.5, Number.NaN]) expect(promoPrice(5000, percent)).toBeNull();
  });

  it('pas de promotion quand l’arrondi redonne le prix normal ou passe sous le plancher de 50 FCFA', () => {
    expect(promoPrice(100, 1)).toBeNull(); // 99 → arrondi 100 = prix normal
    expect(promoPrice(60, 70)).toBeNull(); // 18 → 0 : sous le plancher
    expect(promoPrice(0, 20)).toBeNull();
    expect(promoPrice(-500, 20)).toBeNull();
    expect(promoPrice(5000.5, 20)).toBeNull();
  });
});

describe('promotion active — début inclus, fin exclue', () => {
  it('bornes exactes', () => {
    expect(isPromotionActive(rule(), at('2026-11-30T23:59:59.999Z'))).toBe(false);
    expect(isPromotionActive(rule(), START)).toBe(true);
    expect(isPromotionActive(rule(), at('2026-12-15T23:58:59.999Z'))).toBe(true);
    expect(isPromotionActive(rule(), END)).toBe(false);
  });

  it('un arrêt manuel la rend inactive pour toujours', () => {
    expect(isPromotionActive(rule({ stoppedAt: at('2026-12-03T10:00:00Z') }), NOW)).toBe(false);
  });

  it('état : programmée, en cours, terminée, arrêtée', () => {
    expect(promotionState(rule(), at('2026-11-20T00:00:00Z'))).toBe('scheduled');
    expect(promotionState(rule(), NOW)).toBe('running');
    expect(promotionState(rule(), END)).toBe('ended');
    expect(promotionState(rule({ stoppedAt: at('2026-12-03T10:00:00Z') }), NOW)).toBe('stopped');
  });
});

describe('portée', () => {
  it('« tout le site » couvre aussi un produit sans catégorie', () => {
    expect(promotionCovers(rule(), null)).toBe(true);
    expect(promotionCovers(rule(), 'soins')).toBe(true);
  });
  it('« catégories » : la catégorie du produit doit être cochée', () => {
    const scoped = rule({ scope: 'CATEGORIES', categoryIds: ['soins', 'duos'] });
    expect(promotionCovers(scoped, 'soins')).toBe(true);
    expect(promotionCovers(scoped, 'gamme')).toBe(false);
    expect(promotionCovers(scoped, null)).toBe(false);
    expect(promotionCovers(scoped, undefined)).toBe(false);
  });
});

describe('resolvePrice', () => {
  it('applique la promotion sur le PRIX NORMAL ; price ne bouge pas', () => {
    expect(resolvePrice({ price: 6000, salePrice: null }, 'soins', [rule()], NOW)).toEqual({ price: 6000, salePrice: 4800, promotionId: 'promo1', percent: 20 });
  });

  it('duo : on garde le prix le plus bas, sans cumul', () => {
    // Duo jaune : 10 500 normal, 10 000 permanent. −20 % → 8 400 (plus bas) : la promotion fixe le prix.
    expect(resolvePrice({ price: 10500, salePrice: 10000 }, 'duos', [rule()], NOW)).toMatchObject({ salePrice: 8400, promotionId: 'promo1' });
    // −5 % → 10 000 : pas plus bas que le prix permanent, donc inchangé et AUCUNE promotion attribuée.
    expect(resolvePrice({ price: 10500, salePrice: 10000 }, 'duos', [rule({ percent: 5 })], NOW)).toEqual({ price: 10500, salePrice: 10000, promotionId: null, percent: null });
    // −2 % : 10 290 → arrondi 10 300, au-dessus du prix permanent : inchangé.
    expect(resolvePrice({ price: 10500, salePrice: 10000 }, 'duos', [rule({ percent: 2 })], NOW)).toMatchObject({ salePrice: 10000, promotionId: null });
  });

  it('ne s’applique ni hors période, ni arrêtée, ni hors portée', () => {
    const priced = { price: 6000, salePrice: null };
    expect(resolvePrice(priced, 'soins', [rule()], at('2026-11-30T00:00:00Z')).promotionId).toBeNull();
    expect(resolvePrice(priced, 'soins', [rule()], END).promotionId).toBeNull();
    expect(resolvePrice(priced, 'soins', [rule({ stoppedAt: at('2026-12-02T00:00:00Z') })], NOW).promotionId).toBeNull();
    expect(resolvePrice(priced, 'gamme', [rule({ scope: 'CATEGORIES', categoryIds: ['soins'] })], NOW)).toEqual({ ...priced, promotionId: null, percent: null });
  });

  it('plusieurs promotions : la plus forte l’emporte', () => {
    const rules = [rule({ id: 'petite', percent: 10 }), rule({ id: 'grande', percent: 30 }), rule({ id: 'moyenne', percent: 20 })];
    expect(resolvePrice({ price: 10000, salePrice: null }, 'soins', rules, NOW)).toMatchObject({ salePrice: 7000, promotionId: 'grande', percent: 30 });
  });

  it('jamais ≥ au prix normal, jamais sous 50 FCFA', () => {
    for (const price of [100, 150, 500, 4500, 34500]) {
      for (const percent of [1, 20, 70]) {
        const resolved = resolvePrice({ price, salePrice: null }, null, [rule({ percent })], NOW);
        if (resolved.salePrice !== null) {
          expect(resolved.salePrice).toBeLessThan(price);
          expect(resolved.salePrice).toBeGreaterThanOrEqual(50);
        }
      }
    }
  });

  it('une variante avec son propre prix se calcule comme un produit', () => {
    expect(resolvePrice({ price: 9000, salePrice: null }, 'soins', [rule()], NOW)).toMatchObject({ price: 9000, salePrice: 7200 });
  });

  it('un prix promotionnel permanent invalide (≥ prix) est ignoré : la promotion part du prix normal', () => {
    expect(resolvePrice({ price: 5000, salePrice: 5000 }, 'soins', [rule()], NOW)).toMatchObject({ salePrice: 4000, promotionId: 'promo1' });
  });
});

describe('applyPromotionPrices', () => {
  const rows = [
    { id: 'a', price: 6000, salePrice: null, categoryId: 'soins' },
    { id: 'b', price: 6000, salePrice: null, categoryId: 'duos' },
  ];
  it('modifie salePrice des seuls produits concernés ; price reste le prix normal', () => {
    const result = applyPromotionPrices(rows, [rule({ scope: 'CATEGORIES', categoryIds: ['soins'] })], NOW);
    expect(result).toEqual([
      { id: 'a', price: 6000, salePrice: 4800, categoryId: 'soins' },
      { id: 'b', price: 6000, salePrice: null, categoryId: 'duos' },
    ]);
    expect(result[1]).toBe(rows[1]); // un produit non concerné est rendu tel quel
  });
  it('ne modifie jamais la liste reçue et rend une copie sans promotion', () => {
    const copy = applyPromotionPrices(rows, [], NOW);
    expect(copy).toEqual(rows);
    expect(copy).not.toBe(rows);
    applyPromotionPrices(rows, [rule()], NOW);
    expect(rows[0]!.salePrice).toBeNull();
  });
});

describe('chevauchement et bandeau', () => {
  it('[début, fin[ : deux périodes qui se touchent ne se chevauchent pas', () => {
    expect(periodsOverlap({ startsAt: START, endsAt: END }, { startsAt: END, endsAt: at('2026-12-31T00:00:00Z') })).toBe(false);
    expect(periodsOverlap({ startsAt: START, endsAt: END }, { startsAt: at('2026-12-10T00:00:00Z'), endsAt: at('2026-12-31T00:00:00Z') })).toBe(true);
    expect(periodsOverlap({ startsAt: START, endsAt: END }, { startsAt: at('2026-12-02T00:00:00Z'), endsAt: at('2026-12-03T00:00:00Z') })).toBe(true);
  });

  it('le bandeau annonce la promotion active la plus forte, sinon rien', () => {
    expect(pickBannerPromotion([], NOW)).toBeNull();
    expect(pickBannerPromotion([rule({ endsAt: at('2026-12-04T00:00:00Z') })], NOW)).toBeNull();
    expect(pickBannerPromotion([rule({ id: 'a', percent: 10 }), rule({ id: 'b', percent: 25 })], NOW)?.id).toBe('b');
  });
});
