// Calcul des promotions : fonctions PURES (aucune base, aucune horloge cachée : l'instant `now` est toujours reçu).
// Le serveur s'en sert pour facturer, le site pour afficher, l'écran « Promotions » pour l'aperçu des prix en direct :
// un seul calcul, donc jamais deux prix différents pour le même produit.
//
//   promoPrice = arrondi50( prix normal × (1 − pourcentage / 100) )
//   salePrice' = promotion applicable ? min(prix promotionnel permanent, promoPrice) : salePrice
//   price      = inchangé (c'est le prix normal : c'est lui qui est barré)

import { MAX_PROMO_PERCENT, MIN_PRICE, MIN_PROMO_PERCENT, ROUND_STEP, type PromotionScopeValue } from '@/lib/constants/promotions';
import { effectivePrice, hasPromotion } from '@/lib/shop/product-display';

export interface PromotionRule {
  id: string;
  percent: number;
  scope: PromotionScopeValue;
  /** Catégories concernées (ignorées quand la portée est « tout le site »). */
  categoryIds: readonly string[];
  startsAt: Date;
  endsAt: Date;
  /** Arrêt manuel : posé, la promotion n'est plus jamais active. */
  stoppedAt: Date | null;
}

export interface PricedProduct {
  price: number;
  salePrice: number | null;
}

export interface ResolvedPrice extends PricedProduct {
  /** Promotion qui fixe le prix payé ; null quand aucune ne baisse le prix (ou aucune ne s'applique). */
  promotionId: string | null;
  percent: number | null;
}

export type PromotionState = 'running' | 'scheduled' | 'ended' | 'stopped';

const time = (date: Date): number => date.getTime();

/** Active à l'instant t : non arrêtée, début inclus, fin EXCLUE. Aucun statut stocké : rien à « basculer », donc aucune promo coincée. */
export function isPromotionActive(promotion: Pick<PromotionRule, 'startsAt' | 'endsAt' | 'stoppedAt'>, now: Date): boolean {
  return promotion.stoppedAt === null && time(promotion.startsAt) <= time(now) && time(now) < time(promotion.endsAt);
}

export function promotionState(promotion: Pick<PromotionRule, 'startsAt' | 'endsAt' | 'stoppedAt'>, now: Date): PromotionState {
  if (promotion.stoppedAt !== null) return 'stopped';
  if (time(now) >= time(promotion.endsAt)) return 'ended';
  if (time(now) < time(promotion.startsAt)) return 'scheduled';
  return 'running';
}

/** Portée : « tout le site » couvre aussi un produit sans catégorie ; sinon la catégorie du produit doit être cochée. */
export function promotionCovers(promotion: Pick<PromotionRule, 'scope' | 'categoryIds'>, categoryId: string | null | undefined): boolean {
  if (promotion.scope === 'ALL') return true;
  return Boolean(categoryId) && promotion.categoryIds.includes(categoryId as string);
}

/**
 * Prix promotionnel d'un prix normal, arrondi au multiple de 50 FCFA le plus proche (0,5 vers le haut), en entiers : pas d'erreur de
 * virgule flottante. Null quand la promotion ne donne rien de valable : pourcentage hors bornes, prix sous le plancher, ou arrondi qui
 * redonne le prix normal.
 */
export function promoPrice(regularPrice: number, percent: number): number | null {
  if (!Number.isInteger(regularPrice) || regularPrice <= 0) return null;
  if (!Number.isInteger(percent) || percent < MIN_PROMO_PERCENT || percent > MAX_PROMO_PERCENT) return null;
  const steps = Math.floor((regularPrice * (100 - percent) + 50 * ROUND_STEP) / (100 * ROUND_STEP)); // arrondi « demi vers le haut »
  const result = steps * ROUND_STEP;
  if (result < MIN_PRICE || result >= regularPrice) return null;
  return result;
}

/**
 * Prix d'un produit (ou d'une variante) à l'instant `now`. S'il y a plusieurs promotions applicables, la plus forte l'emporte
 * (le prix le plus bas) ; une promotion ne se cumule jamais avec le prix promotionnel permanent d'un duo : on garde le plus bas des deux.
 */
export function resolvePrice(priced: PricedProduct, categoryId: string | null | undefined, promotions: readonly PromotionRule[], now: Date): ResolvedPrice {
  const current = effectivePrice(priced);
  let best: { price: number; promotion: PromotionRule } | null = null;
  for (const promotion of promotions) {
    if (!isPromotionActive(promotion, now) || !promotionCovers(promotion, categoryId)) continue;
    const candidate = promoPrice(priced.price, promotion.percent);
    if (candidate === null || candidate >= current) continue;
    if (best === null || candidate < best.price || (candidate === best.price && promotion.percent > best.promotion.percent)) best = { price: candidate, promotion };
  }
  if (best === null) return { price: priced.price, salePrice: priced.salePrice, promotionId: null, percent: null };
  return { price: priced.price, salePrice: best.price, promotionId: best.promotion.id, percent: best.promotion.percent };
}

/** Un produit est « en offre » dès qu'un prix barré s'affiche (offre permanente ou promotion). */
export const isOnOffer = (priced: PricedProduct): boolean => hasPromotion(priced);

/** Deux périodes [début, fin[ se chevauchent. */
export function periodsOverlap(a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }): boolean {
  return time(a.startsAt) < time(b.endsAt) && time(b.startsAt) < time(a.endsAt);
}

/** Promotion la plus visible pour le bandeau : parmi les actives, la plus forte, puis la plus proche de sa fin. */
export function pickBannerPromotion<T extends PromotionRule>(promotions: readonly T[], now: Date): T | null {
  const active = promotions.filter((promotion) => isPromotionActive(promotion, now));
  if (active.length === 0) return null;
  return [...active].sort((a, b) => b.percent - a.percent || time(a.endsAt) - time(b.endsAt))[0] ?? null;
}

/**
 * Applique les promotions à une liste de produits (cartes, fiches, catalogue) : `salePrice` devient le prix promotionnel quand une
 * promotion baisse le prix ; `price` (le prix normal, barré) ne change jamais. Un produit sans promotion est rendu tel quel (même objet).
 */
export function applyPromotionPrices<T extends PricedProduct & { categoryId: string | null }>(rows: readonly T[], promotions: readonly PromotionRule[], now: Date): T[] {
  if (promotions.length === 0) return [...rows];
  return rows.map((row) => {
    const resolved = resolvePrice(row, row.categoryId, promotions, now);
    return resolved.promotionId === null ? row : { ...row, salePrice: resolved.salePrice };
  });
}
