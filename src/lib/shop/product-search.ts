// Recherche de produits de la boutique : fonctions pures (la route lit la base, ce fichier classe les produits lus).
//
// Ce qui est cherché, du plus au moins important :
//  1. le NOM du produit (début du nom, début d'un mot, puis n'importe où) ;
//  2. la COULEUR du dossier produit : « jaune », « orange », « marron » (et leur besoin : « hydratation », « nutrition », « lavage », « pousse ») ;
//  3. l'identifiant de la fiche (slug), la catégorie, puis les caractéristiques et la description (à partir de 3 lettres seulement).
// Tous les mots tapés doivent se retrouver quelque part (« duo jaune », « mousse kinky »). Accents et majuscules ne comptent pas.
// Une seule lettre ne cherche que dans le nom et l'identifiant : sinon elle ferait remonter tout le catalogue.

import { GAMMES } from '@/content/catalogue';
import { foldText, searchTokens } from '@/lib/search-text';
import { parseSheet } from '@/lib/shop/product-sheet';
import type { ProductSearchHit, ProductSearchResponse } from '@/lib/shop/search-hit';

export const SHOP_SEARCH_LIMIT = 8;

/** Un produit publié tel que la route le lit en base. */
export interface SearchableProduct {
  slug: string;
  name: string;
  description: string;
  characteristics: readonly string[];
  usageAdvice?: string | null;
  categoryName: string | null;
  price: number;
  salePrice: number | null;
  stock: number | null;
  image: { url: string; alt: string } | null;
}

interface IndexedProduct {
  product: SearchableProduct;
  order: number;
  name: string;
  nameWords: string[];
  slug: string;
  category: string;
  gammeLabel: string;
  gammeNeedWords: string[];
  sheet: string;
  description: string;
  hit: ProductSearchHit;
}

/** Couleur du produit : la ligne « Gamme : Jaune · lavage et pousse » de ses caractéristiques, à défaut « jaune/orange/marron » dans son nom ou son identifiant. */
function gammeOf(product: SearchableProduct, fromSheet: ReturnType<typeof parseSheet>['gamme']): ProductSearchHit['gamme'] {
  const key = fromSheet ?? (['jaune', 'orange', 'marron'] as const).find((color) => foldText(`${product.name} ${product.slug}`).split(' ').includes(color)) ?? null;
  return key ? { key, label: GAMMES[key].label, need: GAMMES[key].need } : null;
}

function indexProduct(product: SearchableProduct, order: number): IndexedProduct {
  const sheet = parseSheet(product.characteristics, product.usageAdvice);
  const gamme = gammeOf(product, sheet.gamme);
  const name = foldText(product.name);
  return {
    product,
    order,
    name,
    nameWords: name.split(' '),
    slug: foldText(product.slug),
    category: foldText(product.categoryName ?? ''),
    gammeLabel: gamme ? foldText(gamme.label) : '',
    gammeNeedWords: gamme ? foldText(gamme.need).split(' ') : [],
    sheet: foldText([...product.characteristics, product.usageAdvice ?? ''].join(' ')),
    description: foldText(product.description),
    hit: {
      slug: product.slug,
      name: product.name,
      kind: sheet.kind,
      price: product.price,
      salePrice: product.salePrice,
      image: product.image,
      category: product.categoryName,
      gamme,
      soldOut: product.stock !== null && product.stock <= 0,
    },
  };
}

/** Points gagnés par un mot : 0 = ce mot ne se trouve nulle part dans le produit (le produit est alors écarté). */
function scoreToken(item: IndexedProduct, token: string): number {
  if (item.name.startsWith(token)) return 100;
  if (item.nameWords.some((word) => word.startsWith(token))) return 90;
  if (item.name.includes(token)) return 70;
  if (item.slug.startsWith(token) || item.slug.split(' ').some((word) => word.startsWith(token))) return 60;
  if (token.length < 2) return 0;
  if (item.gammeLabel && item.gammeLabel.startsWith(token)) return 80;
  if (item.category && item.category.split(' ').some((word) => word.startsWith(token))) return 45;
  if (token.length < 3) return 0;
  if (item.gammeNeedWords.some((word) => word.startsWith(token))) return 55;
  if (item.slug.includes(token)) return 40;
  if (item.sheet.includes(token)) return 25;
  if (item.description.includes(token)) return 15;
  return 0;
}

function scoreProduct(item: IndexedProduct, tokens: readonly string[], phrase: string): number {
  let total = 0;
  for (const token of tokens) {
    const score = scoreToken(item, token);
    if (score === 0) return 0;
    total += score;
  }
  // Tout ce qui a été tapé est dans le nom, dans l'ordre : c'est ce que la personne cherchait.
  if (tokens.length > 1 && item.name.includes(phrase)) total += 50;
  return total;
}

/**
 * Les produits qui correspondent au texte tapé, les plus proches d'abord (à égalité : l'ordre de la boutique, choisi par la vendeuse).
 * `total` compte tous les produits trouvés ; `hits` n'en garde que `limit`. Un texte vide ne trouve rien.
 */
export function searchProducts(products: readonly SearchableProduct[], rawQuery: string, limit: number = SHOP_SEARCH_LIMIT): ProductSearchResponse {
  const query = rawQuery.replace(/\s+/g, ' ').trim();
  const tokens = searchTokens(query);
  if (tokens.length === 0) return { query, total: 0, hits: [] };
  const phrase = tokens.join(' ');

  const ranked = products
    .map((product, order) => indexProduct(product, order))
    .map((item) => ({ item, score: scoreProduct(item, tokens, phrase) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.item.order - b.item.order);

  return { query, total: ranked.length, hits: ranked.slice(0, Math.max(0, limit)).map((entry) => entry.item.hit) };
}
