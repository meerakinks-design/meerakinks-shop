// Stock : niveaux affichés au client, seuil d'alerte de la vendeuse, et calcul pour les offres (duos, gamme complète).
// Fonctions pures : aucune lecture de base ici (voir server/services/stock.service.ts). `null` = stock non suivi (RM-17) : jamais « épuisé ».

import { CATALOGUE } from '@/content/catalogue';
import { findEntry, isBundle } from '@/lib/shop/catalogue';

/** Stock de départ de chaque soin vendu à l'unité (cliente, 30 novembre 2026). */
export const INITIAL_CARE_STOCK = 30;

/** Stock de départ à la création d'un produit du catalogue : 30 pour un soin, null (calculé) pour un duo ou la gamme complète ; null aussi hors catalogue. */
export function initialStockFor(slug: string): number | null {
  const entry = findEntry(slug);
  return entry && !isBundle(entry) ? INITIAL_CARE_STOCK : null;
}

/** À partir de ce stock (inclus) et en dessous, l'admin demande à la vendeuse de recharger. */
export const RESTOCK_ALERT_AT = 2;

/** Côté client, aucun nombre n'est affiché : sous 5 → « Presque épuisé » (rouge) ; 0 → « Produit épuisé » ; sinon « Disponible » (vert). */
export const STOCK_RED_BELOW = 5;

export type StockLevel = 'untracked' | 'out' | 'low' | 'high';

export interface StockNotice {
  level: Exclude<StockLevel, 'untracked'>;
  /** Mot affiché : « Produit épuisé », « Presque épuisé », « Disponible ». Jamais de quantité. */
  label: string;
}

export const STOCK_LABELS: Record<Exclude<StockLevel, 'untracked'>, string> = {
  out: 'Produit épuisé',
  low: 'Presque épuisé',
  high: 'Disponible',
};

export function stockLevel(stock: number | null): StockLevel {
  if (stock === null) return 'untracked';
  if (stock <= 0) return 'out';
  if (stock < STOCK_RED_BELOW) return 'low';
  return 'high';
}

/** Ce que la fiche produit affiche sous le prix ; null quand le stock n'est pas suivi (rien à dire). */
export function stockNotice(stock: number | null): StockNotice | null {
  const level = stockLevel(stock);
  return level === 'untracked' ? null : { level, label: STOCK_LABELS[level] };
}

// ---------------------------------------------------------------------------
// Signalement par la vendeuse (admin) : trois états, sans chiffre à saisir
// ---------------------------------------------------------------------------

export const STOCK_SIGNALS = ['AVAILABLE', 'LOW', 'OUT'] as const;
export type StockSignal = (typeof STOCK_SIGNALS)[number];

/** Stock enregistré pour chaque signalement : « Disponible » = stock de départ (30), « Presque épuisé » = 4 (sous 5), « Épuisé » = 0. */
export const STOCK_SIGNAL_VALUES: Record<StockSignal, number> = { AVAILABLE: INITIAL_CARE_STOCK, LOW: STOCK_RED_BELOW - 1, OUT: 0 };

export const STOCK_SIGNAL_LABELS: Record<StockSignal, string> = { AVAILABLE: 'Disponible', LOW: 'Presque épuisé', OUT: 'Épuisé' };

/** L'état que la vendeuse voit actuellement (null : stock non suivi). */
export function signalFromStock(stock: number | null): StockSignal | null {
  const level = stockLevel(stock);
  return level === 'untracked' ? null : level === 'out' ? 'OUT' : level === 'low' ? 'LOW' : 'AVAILABLE';
}

/** La vendeuse doit recharger : stock suivi à 2 ou moins (épuisé compris). */
export const needsRestock = (stock: number | null): boolean => stock !== null && stock <= RESTOCK_ALERT_AT;

// ---------------------------------------------------------------------------
// Offres : un duo ou la gamme complète n'a pas de stock à lui, il consomme celui des soins qu'il réunit
// ---------------------------------------------------------------------------

/** Identifiants des offres du catalogue (duos, gamme complète) : elles n'ont pas de stock à elles. */
export const BUNDLE_SLUGS: readonly string[] = CATALOGUE.filter(isBundle).map((entry) => entry.slug);

/** Les soins (identifiants du catalogue) que réunit cette offre ; null si ce n'est pas une offre. */
export function bundleComponentSlugs(slug: string): readonly string[] | null {
  const entry = findEntry(slug);
  return entry && isBundle(entry) ? entry.contains : null;
}

/**
 * Disponibilité d'une offre = le soin le plus bas parmi ceux qu'elle réunit (un duo de 2 soins à 3 et 7 : 3 duos possibles).
 * Un soin au stock non suivi (null) ne limite rien ; si aucun n'est suivi, l'offre n'est pas suivie non plus (null).
 */
export function bundleStock(componentStocks: ReadonlyArray<number | null>): number | null {
  const tracked = componentStocks.filter((stock): stock is number => stock !== null);
  return tracked.length === 0 ? null : Math.max(0, Math.min(...tracked));
}

export interface StockClaim {
  productId: string | null;
  variantId: string | null;
  slug: string | null;
  quantity: number;
}

export interface StockLineOut {
  productId: string | null;
  variantId: string | null;
  quantity: number;
}

/**
 * Ce qu'une commande consomme réellement en rayon. Une ligne d'offre (duo, gamme complète) devient une ligne par soin
 * qu'elle contient (×quantité) ; les autres lignes restent telles quelles. `idBySlug` donne l'identifiant en base de chaque soin :
 * un soin absent de la base est ignoré. Sert à réserver le stock à la commande ET à le remettre à l'annulation : mêmes quantités.
 */
export function expandStockClaims(claims: readonly StockClaim[], idBySlug: ReadonlyMap<string, string>): StockLineOut[] {
  const out: StockLineOut[] = [];
  for (const claim of claims) {
    const components = claim.variantId || !claim.slug ? null : bundleComponentSlugs(claim.slug);
    if (!components) {
      out.push({ productId: claim.productId, variantId: claim.variantId, quantity: claim.quantity });
      continue;
    }
    for (const slug of components) {
      const productId = idBySlug.get(slug);
      if (productId) out.push({ productId, variantId: null, quantity: claim.quantity });
    }
  }
  return out;
}

/**
 * Pages à rafraîchir quand le stock de ces produits change : eux-mêmes, les soins des offres touchées et toutes les offres qui
 * contiennent un des soins (un duo affiche le stock de ses soins).
 */
export function affectedSlugs(slugs: readonly string[]): string[] {
  const touched = new Set<string>(slugs);
  for (const slug of slugs) for (const component of bundleComponentSlugs(slug) ?? []) touched.add(component);
  for (const entry of CATALOGUE) if (isBundle(entry) && entry.contains.some((component) => touched.has(component))) touched.add(entry.slug);
  return [...touched];
}
