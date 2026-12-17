// Fonctions pures autour du catalogue Meëra Kinks (src/content/catalogue.ts) : prix des offres, composition, lignes à enregistrer en
// base (seed), cartes de la vitrine. Le catalogue (fichier) est la SOURCE DU SEED ; une fois en base, ce sont les champs du back-office
// (onglet Produits) qui font foi. Aucune lecture de base ni de fichier ici : tout se teste sans serveur.

import {
  BUNDLES,
  CATALOGUE,
  CATALOGUE_CATEGORIES,
  CATALOGUE_IMAGE_DIR,
  COMMON,
  GAMMES,
  PRODUCTS,
  type CatalogueBundle,
  type CatalogueCategorySlug,
  type CatalogueEntry,
  type CatalogueImage,
  type CatalogueProduct,
  type Gamme,
  type GammeKey,
} from '@/content/catalogue';
import { parseSheet } from '@/lib/shop/product-sheet';

// ---------------------------------------------------------------------------
// Recherche
// ---------------------------------------------------------------------------

/** Identifiant (slug) de la gamme complète : l'offre qui réunit les six produits. */
export const COMPLETE_RANGE_SLUG = 'gamme-kinks-complete';

const BY_SLUG: ReadonlyMap<string, CatalogueEntry> = new Map(CATALOGUE.map((entry) => [entry.slug, entry]));

export const findEntry = (slug: string): CatalogueEntry | undefined => BY_SLUG.get(slug);
export const isBundle = (entry: CatalogueEntry): entry is CatalogueBundle => entry.type !== 'produit';
export const isProduct = (entry: CatalogueEntry): entry is CatalogueProduct => entry.type === 'produit';

/** Les produits réunis par une offre, dans l'ordre du dossier. */
export function componentsOf(bundle: CatalogueBundle): CatalogueProduct[] {
  return bundle.contains.map((slug) => {
    const entry = BY_SLUG.get(slug);
    if (!entry || !isProduct(entry)) throw new Error(`Offre « ${bundle.slug} » : « ${slug} » n'est pas un produit du catalogue.`);
    return entry;
  });
}

/** Le duo de la couleur d'un produit (jaune → duo jaune…). */
export function duoOf(product: CatalogueProduct): CatalogueBundle {
  const duo = BY_SLUG.get(GAMMES[product.gamme].duoSlug);
  if (!duo || !isBundle(duo)) throw new Error(`Aucun duo pour la couleur « ${product.gamme} ».`);
  return duo;
}

export function completeRange(): CatalogueBundle {
  const range = BY_SLUG.get(COMPLETE_RANGE_SLUG);
  if (!range || !isBundle(range)) throw new Error('La gamme complète est absente du catalogue.');
  return range;
}

// ---------------------------------------------------------------------------
// Prix des offres (règle du dossier : ancien prix = somme des prix séparés ; économie = différence avec le prix réel)
// ---------------------------------------------------------------------------

export interface BundlePricing {
  /** Ancien prix : somme des prix des produits achetés séparément. */
  regular: number;
  /** Prix réel de l'offre. */
  price: number;
  /** Économie : ancien prix moins prix réel. */
  saving: number;
}

export function bundlePricing(bundle: CatalogueBundle): BundlePricing {
  const regular = componentsOf(bundle).reduce((sum, product) => sum + product.price, 0);
  return { regular, price: bundle.price, saving: regular - bundle.price };
}

// ---------------------------------------------------------------------------
// Libellés
// ---------------------------------------------------------------------------

/** « Gamme jaune · lavage et pousse » (étiquette de page du dossier). */
export const gammeLabel = (gamme: Gamme): string => `Gamme ${gamme.label.toLowerCase()} · ${gamme.need}`;

/** Chemin public d'une photo du catalogue (public/products). */
export const imagePath = (image: CatalogueImage): string => `${CATALOGUE_IMAGE_DIR}/${image.file}`;

/** Identifiant Cloudinary d'une photo du catalogue, dans le dossier réservé aux photos de produits du back-office. */
export const imagePublicId = (image: CatalogueImage): string => `boutique/products/${image.file.replace(/\.[a-z0-9]+$/i, '')}`;

const sizeOf = (product: CatalogueProduct): string => `${product.name} (${product.size})`;

// ---------------------------------------------------------------------------
// Ce qui part en base (npm run db:seed:catalogue)
// ---------------------------------------------------------------------------

/** Une ligne de la base : respecte les limites du formulaire du back-office (voir productInputSchema). */
export interface CatalogueSeedRow {
  slug: string;
  name: string;
  description: string;
  characteristics: string[];
  usageAdvice: string | null;
  /** Prix normal : pour une offre, l'ancien prix (somme des prix séparés). */
  price: number;
  /** Prix promotionnel : pour une offre, le prix réel ; null pour un produit seul. */
  salePrice: number | null;
  seoTitle: string;
  metaDescription: string;
  sortOrder: number;
  categorySlug: CatalogueCategorySlug;
  images: Array<{ file: string; alt: string; path: string; publicId: string }>;
}

/**
 * Les « Caractéristiques » enregistrées en base, une par ligne, sous la forme « Libellé : valeur » : c'est ce que la vendeuse
 * voit et modifie dans l'onglet Produits, et ce que la fiche lit (src/lib/shop/product-sheet.ts). Une ligne tient dans 600 caractères.
 */
export function buildCharacteristics(entry: CatalogueEntry): string[] {
  const fabrication = `Fabrication : ${COMMON.madeIn} · ${COMMON.contactEmail}`;
  const conservation = `Conservation : PAO : ${COMMON.shelfLife}.`;
  if (isProduct(entry)) {
    return [
      `Sous-titre : ${entry.kind}`,
      `Contenance : ${entry.size}`,
      `Type : ${entry.productType}`,
      `Bienfaits : ${entry.benefits}`,
      `Gamme : ${GAMMES[entry.gamme].label} · ${GAMMES[entry.gamme].need}`,
      `Précautions : ${entry.precautions.join(' ')}`,
      `Ingrédients (INCI) : ${entry.inci.join(', ')}.`,
      conservation,
      fabrication,
    ];
  }
  return [
    `Sous-titre : ${entry.kind}`,
    `Besoin : ${entry.need}`,
    `Contenu : ${componentsOf(entry).map(sizeOf).join(' + ')}`,
    entry.gamme ? `Gamme : ${GAMMES[entry.gamme].label} · ${GAMMES[entry.gamme].need}` : 'Couleurs : jaune, orange et marron',
    conservation,
    fabrication,
  ];
}

/** Mode d'emploi pour le champ « Mode d'utilisation » : une étape par ligne (la fiche les numérote). Une offre n'en a pas : chaque soin a le sien. */
export function buildUsageAdvice(entry: CatalogueEntry): string | null {
  if (!isProduct(entry)) return null;
  return entry.usage.join('\n');
}

export function toSeedRow(entry: CatalogueEntry): CatalogueSeedRow {
  const pricing = isBundle(entry) ? bundlePricing(entry) : null;
  return {
    slug: entry.slug,
    name: entry.name,
    description: entry.description,
    characteristics: buildCharacteristics(entry),
    usageAdvice: buildUsageAdvice(entry),
    price: pricing ? pricing.regular : entry.price,
    salePrice: pricing ? pricing.price : null,
    seoTitle: entry.seoTitle,
    metaDescription: entry.metaDescription,
    sortOrder: entry.sortOrder,
    categorySlug: entry.category,
    images: entry.images.map((image) => ({ file: image.file, alt: image.alt, path: imagePath(image), publicId: imagePublicId(image) })),
  };
}

export const SEED_ROWS: readonly CatalogueSeedRow[] = CATALOGUE.map(toSeedRow);
export { CATALOGUE_CATEGORIES };

export interface SeedPlan {
  /** Produits absents de la base : à créer. */
  create: CatalogueSeedRow[];
  /** Produits présents, réalignés sur le dossier (mode --sync seulement). */
  update: CatalogueSeedRow[];
  /** Produits présents, laissés tels quels (comportement par défaut : on n'écrase jamais ce que la vendeuse a modifié). */
  keep: CatalogueSeedRow[];
}

/** Décide, produit par produit, ce que le seed fait. Fonction pure : le seed ne fait ensuite qu'exécuter ce plan. */
export function planSeed(existingSlugs: Iterable<string>, sync: boolean, rows: readonly CatalogueSeedRow[] = SEED_ROWS, syncSlugs: readonly string[] = []): SeedPlan {
  const existing = new Set(existingSlugs);
  const selectedForSync = new Set(syncSlugs);
  const plan: SeedPlan = { create: [], update: [], keep: [] };
  for (const row of rows) {
    if (!existing.has(row.slug)) plan.create.push(row);
    else if (sync || selectedForSync.has(row.slug)) plan.update.push(row);
    else plan.keep.push(row);
  }
  return plan;
}

/**
 * Le seed remplace les photos d'un produit existant seulement si elles viennent du seed (ou s'il n'en a aucune) :
 * des photos envoyées depuis le back-office par la vendeuse ne sont jamais écrasées.
 */
export function canReplaceImages(existingPublicIds: readonly string[], row: CatalogueSeedRow): boolean {
  const owned = new Set(row.images.map((image) => image.publicId));
  return existingPublicIds.every((publicId) => owned.has(publicId));
}

// ---------------------------------------------------------------------------
// Vitrine : les cartes de la boutique, groupées (chaque soin, puis les duos, puis la gamme complète)
// ---------------------------------------------------------------------------

/** Ordre d'affichage voulu à l'installation (champ `sortOrder` du seed) : les soins jaunes, orange puis marron, puis les duos, puis la gamme complète. */
export const SHOP_ORDER: readonly CatalogueEntry[] = [...CATALOGUE].sort((a, b) => a.sortOrder - b.sortOrder);

/** Ce que la vitrine lit en base pour un produit publié : pas de stock, pas de variantes, pas d'ingrédients. */
export interface FicheCardRow {
  id: string;
  slug: string;
  name: string;
  price: number;
  salePrice: number | null;
  /** Les « Caractéristiques » du back-office, une par ligne (voir product-sheet.ts). */
  characteristics: readonly string[];
  /** Mode d'emploi du soin, une étape par ligne (sert au mode d'emploi d'une offre) ; absent = on retombe sur celui du dossier produit. */
  usageAdvice?: string | null;
  /** Vidéo d'utilisation du soin (Cloudinary), s'il y en a une. */
  usageVideoUrl?: string | null;
  /** Première photo (Cloudinary), s'il y en a une. */
  image: { url: string; alt: string } | null;
  /** Stock suivi (null = non suivi, jamais épuisé). Absent = non suivi : sert au bouton « + » des cartes. */
  stock?: number | null;
}

export interface ShowcaseRow extends FicheCardRow {
  category: { id: string; name: string; slug: string; description: string | null; position: number } | null;
}

export interface ShowcaseCardData {
  /** Identifiant en base : c'est lui que le panier, le devis et la commande utilisent (bouton « + » de la carte). */
  id: string;
  slug: string;
  name: string;
  /** Prix et prix promotionnel de la base : la carte affiche le prix réel (promotion comprise), à la place de la contenance. */
  price: number;
  salePrice: number | null;
  /** Stock suivi (null = non suivi) : une carte épuisée n'a pas de bouton « + ». */
  stock: number | null;
  /** Sous-titre de l'étiquette ; null pour un produit ajouté sans ligne « Sous-titre ». */
  kind: string | null;
  /** Ligne discrète : la contenance d'un soin, « Offre duo · Lavage & pousse » pour une offre ; null si rien à dire. */
  meta: string | null;
  /** Couleur du soin ou du duo (pastille) ; null pour la gamme complète et les produits sans ligne « Gamme ». */
  gamme: GammeKey | null;
  isOffer: boolean;
  image: { url: string; alt: string } | null;
}

export interface ShowcaseGroup {
  key: string;
  name: string;
  description: string | null;
  cards: ShowcaseCardData[];
}

export function toShowcaseCard(row: ShowcaseRow | FicheCardRow): ShowcaseCardData {
  const sheet = parseSheet(row.characteristics, null);
  const entry = findEntry(row.slug);
  const isOffer = entry ? isBundle(entry) : row.salePrice !== null && row.salePrice < row.price;
  let meta: string | null = sheet.size;
  if (entry && isBundle(entry)) meta = entry.type === 'duo' ? `Offre duo · ${sheet.need ?? entry.need}` : `Offre · ${entry.contains.length} soins`;
  else if (isOffer && sheet.need) meta = `Offre · ${sheet.need}`;
  return { id: row.id, slug: row.slug, name: row.name, price: row.price, salePrice: row.salePrice, stock: row.stock ?? null, kind: sheet.kind ?? sheet.type, meta, gamme: sheet.gamme, isOffer, image: row.image };
}

/**
 * Regroupe les produits par catégorie, dans l'ordre des catégories (nos soins, nos duos, la gamme complète), puis dans l'ordre reçu
 * (déjà trié par la base). Une catégorie sans produit n'a pas de groupe ; les produits sans catégorie forment un dernier groupe.
 */
export function groupShowcase(rows: readonly ShowcaseRow[], othersName = 'Autres soins'): ShowcaseGroup[] {
  const groups = new Map<string, { position: number; group: ShowcaseGroup }>();
  const others: ShowcaseCardData[] = [];
  for (const row of rows) {
    const card = toShowcaseCard(row);
    if (!row.category) {
      others.push(card);
      continue;
    }
    const existing = groups.get(row.category.id);
    if (existing) existing.group.cards.push(card);
    else groups.set(row.category.id, { position: row.category.position, group: { key: row.category.slug, name: row.category.name, description: row.category.description, cards: [card] } });
  }
  const ordered = [...groups.values()].sort((a, b) => a.position - b.position).map((item) => item.group);
  return others.length > 0 ? [...ordered, { key: 'autres', name: othersName, description: null, cards: others }] : ordered;
}

/** Les offres à proposer sur la fiche d'un produit du catalogue : le duo de sa couleur et la gamme complète (soin) ; la gamme complète (duo) ; rien (gamme). */
export function relatedOfferSlugs(entry: CatalogueEntry): string[] {
  if (isProduct(entry)) return [duoOf(entry).slug, COMPLETE_RANGE_SLUG];
  return entry.type === 'duo' ? [COMPLETE_RANGE_SLUG] : [];
}

export { BUNDLES, PRODUCTS };
