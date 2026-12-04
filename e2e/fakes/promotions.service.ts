import type { BannerPromotion } from '@/server/services/promotions.service';

export type { BannerPromotion };

/** Aucune promotion dans les données de démonstration : la page s'affiche sans bandeau. */
export async function getBannerPromotion(): Promise<BannerPromotion | null> {
  return null;
}
