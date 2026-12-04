// Réglages des promotions (lot 1). Une seule source : le calcul, la validation et l'écran du back-office les lisent ici.

/** Pourcentage de réduction : borné pour éviter une faute de frappe (« 200 », « 90 »). */
export const MIN_PROMO_PERCENT = 1;
export const MAX_PROMO_PERCENT = 70;

/** Raccourcis proposés à la vendeuse (saisie libre possible en plus). */
export const QUICK_PERCENTS = [10, 15, 20, 25, 30, 50] as const;

/** Un prix promo est arrondi au multiple de 50 FCFA le plus proche (prix « propres »). */
export const ROUND_STEP = 50;

/** Plancher : une promotion ne fait jamais descendre un produit sous ce prix (FCFA). */
export const MIN_PRICE = 50;

/** Une seule promotion active ou programmée à la fois (le calcul sait déjà en gérer plusieurs). */
export const MAX_ACTIVE_PROMOTIONS = 1;

/** Durée maximale d'une promotion, en jours. */
export const MAX_DURATION_DAYS = 90;

export const PROMO_NAME_MAX = 60;
export const PROMO_BANNER_MAX = 140;

/** Durée de mise en cache des pages publiques (secondes) : une fin de promo se voit au plus tard après ce délai, la facturation est déjà exacte. */
export const PUBLIC_REVALIDATE_SECONDS = 300;

export const PROMOTION_SCOPES = ['ALL', 'CATEGORIES'] as const;
export type PromotionScopeValue = (typeof PROMOTION_SCOPES)[number];

export const PROMOTION_NOTIFY = ['NONE', 'NOW', 'AT_START'] as const;
export type PromotionNotifyValue = (typeof PROMOTION_NOTIFY)[number];
