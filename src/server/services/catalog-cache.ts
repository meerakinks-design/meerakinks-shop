import { revalidatePath } from 'next/cache';
import { PUBLIC_ROUTES, categoryPath, productPath } from '@/lib/constants/routes';

type MaybeSlug = string | null | undefined;

/**
 * Rafraîchit les pages publiques après une modification dans le back-office.
 * On passe aussi l'ANCIEN slug quand il change : sa redirection doit rester à jour.
 */
export function revalidateCatalog(options: { products?: MaybeSlug[]; categories?: MaybeSlug[] } = {}): void {
  revalidatePath(PUBLIC_ROUTES.home);
  revalidatePath(PUBLIC_ROUTES.categories);
  for (const slug of new Set(options.products ?? [])) if (slug) revalidatePath(productPath(slug));
  for (const slug of new Set(options.categories ?? [])) if (slug) revalidatePath(categoryPath(slug));
}

/**
 * Rafraîchit TOUTES les pages publiques après une modification des zones, des frais ou des délais : la liste des
 * zones est embarquée dans le formulaire de commande (layout) et les délais dans la FAQ de la landing.
 */
export function revalidateDelivery(): void {
  revalidatePath('/', 'layout');
}

/** Rafraîchit la landing (section Témoignages, avant la FAQ) après un ajout, une modification, un rangement ou une suppression. */
export function revalidateTestimonials(): void {
  revalidatePath(PUBLIC_ROUTES.home);
}

/**
 * Rafraîchit TOUTES les pages publiques quand une promotion est lancée, arrêtée ou prolongée : le bandeau est sur la landing, les prix
 * barrés sont sur les cartes, les fiches et les catégories. En plus, ces pages se régénèrent d'elles-mêmes toutes les 5 minutes
 * (PUBLIC_REVALIDATE_SECONDS) : la fin d'une promotion se voit sans dépendre de la tâche planifiée. La facturation, elle, est toujours exacte.
 * Ne lève jamais : hors requête Next (tests, scripts), il n'y a rien à rafraîchir.
 */
export function revalidatePromotions(): void {
  try {
    revalidatePath('/', 'layout');
  } catch {
    /* hors requête Next : rien à rafraîchir */
  }
}
