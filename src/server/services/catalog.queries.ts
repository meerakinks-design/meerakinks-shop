import type { Prisma } from '@prisma/client';
import { STORE_SETTINGS_ID } from '@/lib/constants/store';
import { effectivePrice, hasPromotion, isNewProduct } from '@/lib/shop/product-display';
import { applyPromotionPrices, resolvePrice } from '@/lib/shop/promotion-pricing';
import { whatsappLink } from '@/lib/shop/whatsapp';
import type { FicheCardRow, ShowcaseRow } from '@/lib/shop/catalogue';
import type { ShopCategory, ShopProduct } from '@/lib/shop/sections';
import { SHOP_SEARCH_LIMIT, searchProducts } from '@/lib/shop/product-search';
import { cleanShopQuery, type ShopParams } from '@/lib/shop/search';
import type { ProductSearchResponse } from '@/lib/shop/search-hit';
import { emptyZones, type PublicZones } from '@/lib/shop/zones';
import { DEFAULT_DELAYS, summarizeDelays, type DeliveryNotes, type DelaySummary } from '@/lib/shop/delivery-delay';
import { MAX_HERO_MEDIA, MAX_TESTIMONIALS } from '@/lib/constants/images';
import { pickHeroMedia } from '@/lib/shop/hero-media';
import { prisma } from '@/server/db';
import { getActivePromotions } from '@/server/services/promotions.service';
import { withBundleStock } from '@/server/services/stock.service';

// Lectures PUBLIQUES du catalogue : jamais un brouillon, un produit archivé ou une catégorie archivée.
// Les données renvoyées sont sérialisables (pas de Date) : elles passent aux composants client.

/**
 * Build sans base de données (CI) : `SKIP_DB_AT_BUILD=1` rend des listes vides au lieu d'interroger la base.
 * NE PAS utiliser pour construire la version de production : les pages statiques doivent contenir le catalogue.
 */
const skipDatabase = () => process.env.SKIP_DB_AT_BUILD === '1';

const CARD_SELECT = {
  id: true,
  slug: true,
  name: true,
  price: true,
  salePrice: true,
  stock: true,
  publishedAt: true,
  // Sert à la portée des promotions (tout le site ou certaines catégories) : jamais affiché.
  categoryId: true,
  category: { select: { id: true, name: true, slug: true, isArchived: true } },
  images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true } },
} satisfies Prisma.ProductSelect;

type CardRow = Prisma.ProductGetPayload<{ select: typeof CARD_SELECT }>;

export function toShopProduct(row: CardRow, now: Date = new Date()): ShopProduct {
  const image = row.images[0];
  const category = row.category && !row.category.isArchived ? row.category : null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    price: row.price,
    salePrice: row.salePrice,
    stock: row.stock,
    isNew: isNewProduct(row.publishedAt, now),
    image: image ? { url: image.url, alt: image.alt } : null,
    category: category ? { id: category.id, name: category.name, slug: category.slug } : null,
  };
}

const PUBLISHED = { status: 'PUBLISHED' } as const;

/**
 * Prix de la vitrine à l'instant `now` : les promotions actives sont appliquées (`salePrice` devient le prix promotionnel, `price` reste le
 * prix normal, celui qu'on barre). C'est le MÊME calcul que le devis et la commande (lib/shop/promotion-pricing). Sans produit, aucune lecture.
 */
async function priced<T extends { price: number; salePrice: number | null; categoryId: string | null }>(rows: T[], now: Date): Promise<T[]> {
  if (rows.length === 0) return rows;
  return applyPromotionPrices(rows, await getActivePromotions(now), now);
}

// ---------------------------------------------------------------------------
// Réglages publics (jamais le numéro Wave ni l'email de notification)
// ---------------------------------------------------------------------------

export interface PublicSettings {
  storeName: string;
  whatsappNumber: string | null;
  whatsappLink: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  instagramUrl: string | null;
  tiktokUrl: string | null;
  facebookUrl: string | null;
  focusProductId: string | null;
  depositAmount: number;
}

const DEFAULT_SETTINGS: PublicSettings = {
  storeName: 'MEËRA KINKS',
  whatsappNumber: null,
  whatsappLink: null,
  contactEmail: null,
  contactPhone: null,
  instagramUrl: null,
  tiktokUrl: null,
  facebookUrl: null,
  focusProductId: null,
  depositAmount: 2000,
};

/** Adresse https lue dans l'environnement (INSTAGRAM_URL…), sinon null : une valeur invalide est ignorée, jamais fabriquée. */
function socialUrlFromEnv(name: 'INSTAGRAM_URL' | 'TIKTOK_URL' | 'FACEBOOK_URL'): string | null {
  const value = process.env[name]?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Les liens Instagram, TikTok et Facebook se saisissent dans les réglages (base). Tant qu'aucun écran ne permet de les
 * saisir, INSTAGRAM_URL, TIKTOK_URL et FACEBOOK_URL (Vercel > Environment Variables) prennent le relais pour tout lien resté vide.
 */
function withSocialFallback(settings: PublicSettings): PublicSettings {
  return {
    ...settings,
    instagramUrl: settings.instagramUrl ?? socialUrlFromEnv('INSTAGRAM_URL'),
    tiktokUrl: settings.tiktokUrl ?? socialUrlFromEnv('TIKTOK_URL'),
    facebookUrl: settings.facebookUrl ?? socialUrlFromEnv('FACEBOOK_URL'),
  };
}

export async function getPublicSettings(): Promise<PublicSettings> {
  if (skipDatabase()) return withSocialFallback(DEFAULT_SETTINGS);
  const settings = await prisma.storeSettings.findUnique({
    where: { id: STORE_SETTINGS_ID },
    select: {
      storeName: true,
      sellerWhatsApp: true,
      contactEmail: true,
      contactPhone: true,
      instagramUrl: true,
      tiktokUrl: true,
      facebookUrl: true,
      focusProductId: true,
      depositAmount: true,
    },
  });
  if (!settings) return withSocialFallback(DEFAULT_SETTINGS);
  const link = whatsappLink(settings.sellerWhatsApp);
  return withSocialFallback({
    storeName: settings.storeName,
    whatsappNumber: link ? settings.sellerWhatsApp : null,
    whatsappLink: link,
    contactEmail: settings.contactEmail,
    contactPhone: settings.contactPhone,
    instagramUrl: settings.instagramUrl,
    tiktokUrl: settings.tiktokUrl,
    facebookUrl: settings.facebookUrl,
    focusProductId: settings.focusProductId,
    depositAmount: settings.depositAmount,
  });
}

/**
 * Zones desservies proposées dans le formulaire de commande (actives seulement). Un type sans zone = destination
 * saisie à la main, frais « à confirmer » : on n'invente aucune zone. Jamais le numéro Wave.
 */
export async function getPublicZones(): Promise<PublicZones> {
  const zones = emptyZones();
  if (skipDatabase()) return zones;
  const rows = await prisma.deliveryZone.findMany({
    where: { isActive: true },
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      type: true,
      deliveryMinHours: true,
      deliveryMaxHours: true,
      // Quartiers ACTIFS seulement : une saisie de client non validée par la vendeuse n'est jamais publique.
      neighborhoods: { where: { isActive: true }, orderBy: [{ position: 'asc' }, { name: 'asc' }], select: { id: true, name: true } },
    },
  });
  for (const row of rows) {
    zones[row.type].push({
      id: row.id,
      name: row.name,
      deliveryMinHours: row.deliveryMinHours,
      deliveryMaxHours: row.deliveryMaxHours,
      neighborhoods: row.neighborhoods,
    });
  }
  return zones;
}

/** Délais et textes de livraison affichés partout : une SEULE lecture (RM-41), faite à partir des zones actives. */
export interface PublicDelivery {
  summary: DelaySummary;
  notes: DeliveryNotes;
}

export const DEFAULT_DELIVERY: PublicDelivery = { summary: { ...DEFAULT_DELAYS }, notes: { leadTimeNote: null, rules: null } };

export async function getPublicDelivery(): Promise<PublicDelivery> {
  if (skipDatabase()) return DEFAULT_DELIVERY;
  const [zones, settings] = await Promise.all([
    prisma.deliveryZone.findMany({ where: { isActive: true }, select: { type: true, deliveryMinHours: true, deliveryMaxHours: true } }),
    prisma.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { deliveryLeadTimeNote: true, deliveryRules: true } }),
  ]);
  return {
    summary: summarizeDelays(zones),
    notes: { leadTimeNote: settings?.deliveryLeadTimeNote ?? null, rules: settings?.deliveryRules ?? null },
  };
}

/** Identité légale du vendeur pour les mentions légales et les CGV (colonnes `legalName` et `address`). Absent = non affiché. */
export interface LegalIdentity {
  legalName: string | null;
  address: string | null;
}

export async function getLegalIdentity(): Promise<LegalIdentity> {
  if (skipDatabase()) return { legalName: null, address: null };
  const settings = await prisma.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { legalName: true, address: true } });
  return { legalName: settings?.legalName?.trim() || null, address: settings?.address?.trim() || null };
}

// ---------------------------------------------------------------------------
// Navigation : on n'affiche un lien que si sa section existe (jamais de lien mort)
// ---------------------------------------------------------------------------

/** Y a-t-il au moins une catégorie active avec un produit publié ? Sinon la section Collections n'existe pas. */
export async function hasCollections(): Promise<boolean> {
  if (skipDatabase()) return false;
  const count = await prisma.category.count({ where: { isArchived: false, products: { some: PUBLISHED } } });
  return count > 0;
}

/** Couleurs des catégories actives (avec produits publiés) : les pots du mini-jeu du footer les reprennent (D-19). */
export async function getCategoryAccents(): Promise<string[]> {
  if (skipDatabase()) return [];
  const rows = await prisma.category.findMany({
    where: { isArchived: false, products: { some: PUBLISHED } },
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
    select: { accentColor: true },
  });
  return rows.map((row) => row.accentColor).filter((color): color is string => Boolean(color));
}

// ---------------------------------------------------------------------------
// Landing
// ---------------------------------------------------------------------------

export async function getShopData(now: Date = new Date()): Promise<{ categories: ShopCategory[]; products: ShopProduct[] }> {
  if (skipDatabase()) return { categories: [], products: [] };
  const [categories, products] = await Promise.all([
    prisma.category.findMany({
      where: { isArchived: false },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, slug: true, description: true, accentColor: true, position: true },
    }),
    prisma.product.findMany({
      where: PUBLISHED,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      take: 500,
      select: CARD_SELECT,
    }),
  ]);
  return { categories, products: (await priced(await withBundleStock(prisma, products), now)).map((row) => toShopProduct(row, now)) };
}

const FICHE_CARD_SELECT = {
  id: true,
  slug: true,
  name: true,
  price: true,
  salePrice: true,
  stock: true,
  categoryId: true,
  characteristics: true,
  usageAdvice: true,
  usageVideoUrl: true,
  images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true } },
} satisfies Prisma.ProductSelect;

type FicheCardRecord = Prisma.ProductGetPayload<{ select: typeof FICHE_CARD_SELECT }>;

const toFicheCard = (row: FicheCardRecord): FicheCardRow => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  price: row.price,
  salePrice: row.salePrice,
  stock: row.stock,
  characteristics: row.characteristics,
  usageAdvice: row.usageAdvice,
  usageVideoUrl: row.usageVideoUrl,
  image: row.images[0] ?? null,
});

/**
 * Vitrine photo de la landing (section #boutique) : les produits publiés, leur première photo (Cloudinary) et leur catégorie, dans
 * l'ordre choisi dans le back-office. Le regroupement (nos soins, nos duos, la gamme complète) est fait par `groupShowcase`
 * (lib/shop/catalogue). Une catégorie archivée est masquée. Chaque carte affiche son prix réel et porte un bouton « + » (panier) : d'où l'id et le stock.
 */
export async function getShowcaseRows(now: Date = new Date()): Promise<ShowcaseRow[]> {
  if (skipDatabase()) return [];
  const rows = await prisma.product.findMany({
    where: PUBLISHED,
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    take: 500,
    select: { ...FICHE_CARD_SELECT, category: { select: { id: true, name: true, slug: true, description: true, position: true, isArchived: true } } },
  });
  return (await priced(await withBundleStock(prisma, rows), now)).map((row) => ({
    ...toFicheCard(row),
    category: row.category && !row.category.isArchived ? { id: row.category.id, name: row.category.name, slug: row.category.slug, description: row.category.description, position: row.category.position } : null,
  }));
}

/** Produits publiés choisis par identifiant (slug), dans l'ordre demandé : « Dans ce duo », « Les offres avec ce soin »… Un produit absent ou dépublié est ignoré. */
export async function getProductsBySlugs(slugs: readonly string[], now: Date = new Date()): Promise<FicheCardRow[]> {
  if (skipDatabase() || slugs.length === 0) return [];
  const rows = await priced(await withBundleStock(prisma, await prisma.product.findMany({ where: { ...PUBLISHED, slug: { in: [...slugs] } }, select: FICHE_CARD_SELECT })), now);
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  return slugs.flatMap((slug) => {
    const row = bySlug.get(slug);
    return row ? [toFicheCard(row)] : [];
  });
}

export interface PublicTestimonial {
  id: string;
  url: string;
  alt: string;
}

/** Captures d'écran de retours clients publiées, dans l'ordre choisi par la vendeuse (section Témoignages de la landing, avant la FAQ). */
export async function getPublishedTestimonials(): Promise<PublicTestimonial[]> {
  if (skipDatabase()) return [];
  const rows = await prisma.testimonial.findMany({
    where: { isPublished: true },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    take: MAX_TESTIMONIALS,
    select: { id: true, imageUrl: true, alt: true },
  });
  return rows.map((row) => ({ id: row.id, url: row.imageUrl, alt: row.alt }));
}

/** Best-sellers : produits « mis en avant » (8 au plus) ; à défaut, les plus récemment publiés. */
export async function getFeaturedProducts(limit = 8, now: Date = new Date()): Promise<ShopProduct[]> {
  if (skipDatabase()) return [];
  const featured = await prisma.product.findMany({
    where: { ...PUBLISHED, isFeatured: true },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    take: limit,
    select: CARD_SELECT,
  });
  if (featured.length > 0) return (await priced(await withBundleStock(prisma, featured), now)).map((row) => toShopProduct(row, now));
  const latest = await prisma.product.findMany({
    where: PUBLISHED,
    orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    take: limit,
    select: CARD_SELECT,
  });
  return (await priced(await withBundleStock(prisma, latest), now)).map((row) => toShopProduct(row, now));
}

export interface FocusProduct extends ShopProduct {
  description: string;
  characteristics: string[];
  usageAdvice: string | null;
}

/** Produit du focus : choisi dans les paramètres ; null (section masquée) s'il n'existe pas ou n'est plus publié. */
export async function getFocusProduct(focusProductId: string | null, now: Date = new Date()): Promise<FocusProduct | null> {
  if (skipDatabase() || !focusProductId) return null;
  const found = await prisma.product.findFirst({
    where: { id: focusProductId, ...PUBLISHED },
    select: { ...CARD_SELECT, description: true, characteristics: true, usageAdvice: true },
  });
  if (!found) return null;
  const [stocked = found] = await withBundleStock(prisma, [found]);
  const [row = stocked] = await priced([stocked], now);
  return { ...toShopProduct(row, now), description: row.description, characteristics: row.characteristics, usageAdvice: row.usageAdvice };
}

// ---------------------------------------------------------------------------
// /boutique, catégories, fiches
// ---------------------------------------------------------------------------

export async function listShopProducts(params: ShopParams, now: Date = new Date()): Promise<ShopProduct[]> {
  if (skipDatabase()) return [];
  const found = await prisma.product.findMany({
    where: {
      ...PUBLISHED,
      ...(params.categorySlug ? { category: { slug: params.categorySlug, isArchived: false } } : {}),
      ...(params.query ? { name: { contains: params.query, mode: 'insensitive' as const } } : {}),
    },
    orderBy: params.sort === 'nouveautes' ? [{ publishedAt: 'desc' }, { createdAt: 'desc' }] : [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    take: 500,
    select: CARD_SELECT,
  });
  // « Offres » : un produit dont un prix barré s'affiche (offre permanente OU promotion en cours). Les promotions se calculent en code,
  // pas en base : le filtre se fait donc APRÈS le calcul des prix (le catalogue reste petit).
  const resolved = await priced(await withBundleStock(prisma, found), now);
  const rows = params.offers ? resolved.filter((row) => hasPromotion(row)) : resolved;
  let products = rows.map((row) => ({ ...toShopProduct(row, now), _regular: row.price, _sale: row.salePrice }));
  // Le tri par prix porte sur le prix FACTURÉ (promotion comprise) : Prisma ne sait pas trier sur « salePrice sinon price ».
  if (params.sort === 'prix-croissant' || params.sort === 'prix-decroissant') {
    const sign = params.sort === 'prix-croissant' ? 1 : -1;
    products = [...products].sort((a, b) => sign * (effectivePrice({ price: a._regular, salePrice: a._sale }) - effectivePrice({ price: b._regular, salePrice: b._sale })));
  }
  return products.map(({ _regular: _r, _sale: _s, ...product }) => product);
}

/**
 * Recherche de la loupe de l'en-tête : lit les produits PUBLIÉS en base (nom, identifiant, catégorie, caractéristiques avec la couleur
 * jaune / orange / marron, description) et rend les plus proches du texte tapé. Le classement se fait ici, en mémoire, pour que « meera »
 * trouve « Meëra » et que « jaune » trouve les produits de la gamme jaune : la base, elle, ne sait pas comparer sans les accents.
 * Un brouillon, un produit archivé ou une catégorie archivée n'apparaît jamais.
 */
export async function searchShopProducts(rawQuery: string, limit: number = SHOP_SEARCH_LIMIT): Promise<ProductSearchResponse> {
  const query = cleanShopQuery(rawQuery);
  if (skipDatabase() || !query) return { query, total: 0, hits: [] };
  const rows = await prisma.product.findMany({
    where: PUBLISHED,
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    take: 500,
    select: {
      slug: true,
      name: true,
      description: true,
      characteristics: true,
      usageAdvice: true,
      price: true,
      salePrice: true,
      stock: true,
      categoryId: true,
      category: { select: { name: true, isArchived: true } },
      images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true } },
    },
  });
  // Même calcul de prix que la vitrine : pendant une promotion, la loupe montre le prix promotionnel.
  const withStock = await priced(await withBundleStock(prisma, rows), new Date());
  return searchProducts(
    withStock.map((row) => ({
      slug: row.slug,
      name: row.name,
      description: row.description,
      characteristics: row.characteristics,
      usageAdvice: row.usageAdvice,
      categoryName: row.category && !row.category.isArchived ? row.category.name : null,
      price: row.price,
      salePrice: row.salePrice,
      stock: row.stock,
      image: row.images[0] ?? null,
    })),
    query,
    limit,
  );
}

export async function listActiveCategories() {
  if (skipDatabase()) return [];
  return prisma.category.findMany({
    where: { isArchived: false, products: { some: PUBLISHED } },
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, slug: true, description: true, accentColor: true, position: true, _count: { select: { products: { where: PUBLISHED } } } },
  });
}

export async function getCategoryPage(id: string, now: Date = new Date()) {
  if (skipDatabase()) return null;
  const category = await prisma.category.findFirst({
    where: { id, isArchived: false },
    select: { id: true, name: true, slug: true, description: true, accentColor: true, position: true },
  });
  if (!category) return null;
  const found = await prisma.product.findMany({
    where: { ...PUBLISHED, categoryId: id },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    take: 500,
    select: CARD_SELECT,
  });
  const rows = await priced(await withBundleStock(prisma, found), now);
  return { category, products: rows.map((row) => toShopProduct(row, now)) };
}

export async function getProductPage(id: string, now: Date = new Date()) {
  if (skipDatabase()) return null;
  const found = await prisma.product.findFirst({
    where: { id, ...PUBLISHED },
    select: {
      ...CARD_SELECT,
      images: { orderBy: { position: 'asc' }, select: { url: true, alt: true } },
      description: true,
      characteristics: true,
      usageAdvice: true,
      usageVideoUrl: true,
      weightGrams: true,
      sku: true,
      seoTitle: true,
      metaDescription: true,
      updatedAt: true,
      optionLabel: true,
      variants: { where: { isActive: true }, orderBy: { position: 'asc' }, select: { id: true, label: true, price: true, salePrice: true, stock: true } },
    },
  });
  if (!found) return null;
  const [stocked = found] = await withBundleStock(prisma, [found]);
  // Promotions : le produit ET ses variantes (une variante peut avoir son propre prix) passent par le même calcul.
  const promotions = await getActivePromotions(now);
  const [row = stocked] = applyPromotionPrices([stocked], promotions, now);
  const productPrice = resolvePrice({ price: stocked.price, salePrice: stocked.salePrice }, stocked.categoryId, promotions, now);
  const variants = stocked.variants.map((variant) => {
    const resolvedVariant = resolvePrice({ price: variant.price ?? stocked.price, salePrice: variant.salePrice ?? stocked.salePrice }, stocked.categoryId, promotions, now);
    return resolvedVariant.promotionId === null ? variant : { ...variant, price: resolvedVariant.price, salePrice: resolvedVariant.salePrice };
  });
  const promotionEnd = productPrice.promotionId ? promotions.find((promotion) => promotion.id === productPrice.promotionId)?.endsAt : undefined;
  return {
    ...toShopProduct(row, now),
    /** Fin de la promotion qui fixe le prix de cette fiche (ISO), sinon null : `priceValidUntil` des données structurées. */
    promoEndsAt: promotionEnd ? promotionEnd.toISOString() : null,
    images: row.images,
    description: row.description,
    characteristics: row.characteristics,
    usageAdvice: row.usageAdvice,
    usageVideoUrl: row.usageVideoUrl,
    weightGrams: row.weightGrams,
    sku: row.sku,
    seoTitle: row.seoTitle,
    metaDescription: row.metaDescription,
    updatedAt: row.updatedAt.toISOString(),
    optionLabel: row.optionLabel,
    variants,
  };
}

export async function getRelatedProducts(productId: string, categoryId: string | null, limit = 4, now: Date = new Date()): Promise<ShopProduct[]> {
  if (skipDatabase() || !categoryId) return [];
  const rows = await prisma.product.findMany({
    where: { ...PUBLISHED, categoryId, NOT: { id: productId } },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    take: limit,
    select: CARD_SELECT,
  });
  return (await priced(await withBundleStock(prisma, rows), now)).map((row) => toShopProduct(row, now));
}

export async function listSitemapEntries() {
  if (skipDatabase()) return { products: [], categories: [] };
  const [products, categories] = await Promise.all([
    prisma.product.findMany({ where: PUBLISHED, select: { slug: true, updatedAt: true } }),
    prisma.category.findMany({ where: { isArchived: false, products: { some: PUBLISHED } }, select: { slug: true } }),
  ]);
  return { products, categories };
}

/**
 * Média du héro de la landing choisi dans l'admin (« Héro (accueil) ») : celui qui est en cours aujourd'hui, ou null (l'affiche d'origine).
 * Jamais bloquant : une panne de base laisse l'affiche d'origine.
 */
export async function getHeroMedia(now: Date = new Date()): Promise<{ kind: 'IMAGE' | 'VIDEO'; url: string; alt: string } | null> {
  if (skipDatabase()) return null;
  try {
    const active = await prisma.heroMedia.findMany({ where: { isActive: true }, orderBy: { createdAt: 'desc' }, take: MAX_HERO_MEDIA, select: { kind: true, url: true, alt: true, startsOn: true, endsOn: true, isActive: true, createdAt: true } });
    const current = pickHeroMedia(active, now);
    return current ? { kind: current.kind, url: current.url, alt: current.alt } : null;
  } catch {
    return null;
  }
}
