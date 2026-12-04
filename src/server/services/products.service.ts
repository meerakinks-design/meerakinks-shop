import { Prisma } from '@prisma/client';
import type { ProductStatusValue } from '@/lib/constants/product';
import { findFreeSlug, slugify } from '@/lib/slug';
import type { ProductData } from '@/lib/validation/product.schema';
import { prisma } from '@/server/db';
import { HttpError } from '@/server/http';
import { CLOUDINARY_VIDEO_FOLDER } from '@/lib/constants/images';
import { deleteCloudinaryAssets, getCloudinaryConfig, isOwnCloudinaryImage, isOwnCloudinaryVideo } from '@/server/integrations/cloudinary';
import { BUNDLE_SLUGS, RESTOCK_ALERT_AT, STOCK_SIGNAL_VALUES, affectedSlugs, signalFromStock, type StockSignal } from '@/lib/shop/stock';
import { refreshStockPages, withBundleStock } from '@/server/services/stock.service';
import { revalidateCatalog } from '@/server/services/catalog-cache';

export interface AdminProductFilter {
  /** Sans statut : tous les produits SAUF les archivés (ils ont leur propre onglet). */
  status?: ProductStatusValue | undefined;
  query?: string | undefined;
}

// ---------------------------------------------------------------------------
// Lectures (back-office)
// ---------------------------------------------------------------------------

export async function listAdminProducts(filter: AdminProductFilter = {}) {
  const query = filter.query?.trim();
  const rows = await prisma.product.findMany({
    where: {
      status: filter.status ? filter.status : { not: 'ARCHIVED' },
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: 'insensitive' as const } },
              { sku: { contains: query, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    take: 200,
    select: {
      id: true,
      name: true,
      slug: true,
      price: true,
      salePrice: true,
      stock: true,
      status: true,
      isFeatured: true,
      usageVideoUrl: true,
      category: { select: { name: true } },
      images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true } },
    },
  });
  // Un duo ou la gamme complète affiche le stock calculé à partir de ses soins.
  return withBundleStock(prisma, rows);
}

export interface LowStockItem {
  productId: string;
  name: string;
  /** Libellé de l'option quand c'est une variante qui est basse. */
  variantLabel: string | null;
  stock: number;
}

/**
 * Ce que la vendeuse doit recharger : produits publiés (et options actives) dont le stock suivi est à {@link RESTOCK_ALERT_AT} ou moins,
 * les plus bas d'abord. Les duos et la gamme complète n'y figurent pas : leur stock vient de leurs soins, qui eux y figurent.
 */
export async function listLowStock(): Promise<LowStockItem[]> {
  const [products, variants] = await Promise.all([
    prisma.product.findMany({
      where: { status: 'PUBLISHED', stock: { lte: RESTOCK_ALERT_AT }, slug: { notIn: [...BUNDLE_SLUGS] } },
      orderBy: [{ stock: 'asc' }, { name: 'asc' }],
      take: 50,
      select: { id: true, name: true, stock: true },
    }),
    prisma.productVariant.findMany({
      where: { isActive: true, stock: { lte: RESTOCK_ALERT_AT }, product: { status: 'PUBLISHED' } },
      orderBy: [{ stock: 'asc' }, { label: 'asc' }],
      take: 50,
      select: { label: true, stock: true, product: { select: { id: true, name: true } } },
    }),
  ]);
  const items: LowStockItem[] = [
    ...products.flatMap((row) => (row.stock === null ? [] : [{ productId: row.id, name: row.name, variantLabel: null, stock: row.stock }])),
    ...variants.flatMap((row) => (row.stock === null ? [] : [{ productId: row.product.id, name: row.product.name, variantLabel: row.label, stock: row.stock }])),
  ];
  return items.sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name, 'fr'));
}

export async function getAdminProduct(id: string) {
  return prisma.product.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      characteristics: true,
      usageAdvice: true,
      usageVideoUrl: true,
      usageVideoPublicId: true,
      price: true,
      salePrice: true,
      weightGrams: true,
      sku: true,
      stock: true,
      status: true,
      isFeatured: true,
      seoTitle: true,
      metaDescription: true,
      sortOrder: true,
      optionLabel: true,
      categoryId: true,
      images: { orderBy: { position: 'asc' }, select: { url: true, publicId: true, alt: true } },
      variants: { orderBy: { position: 'asc' } },
    },
  });
}

// ---------------------------------------------------------------------------
// Écritures
// ---------------------------------------------------------------------------

function assertImagesAreOurs(images: ProductData['images']): void {
  if (images.length === 0) return; // pas de photo : pas besoin que Cloudinary soit configuré
  const { cloudName } = getCloudinaryConfig();
  if (!images.every((image) => isOwnCloudinaryImage(image, cloudName))) {
    throw new HttpError(422, 'VALIDATION_ERROR', 'Une des photos n’est pas valide. Renvoie-la depuis le formulaire.', {
      fields: { images: ['Une des photos n’est pas valide. Renvoie-la depuis le formulaire.'] },
    });
  }
}

/** Un fichier vidéo n'est accepté que s'il vient de NOTRE compte Cloudinary, dossier des vidéos. Un lien (YouTube, TikTok…), sans identifiant, a déjà été vérifié par le schéma. */
function assertVideoIsOurs(video: ProductData['usageVideo']): void {
  if (!video || !video.publicId) return;
  const { cloudName } = getCloudinaryConfig();
  if (!isOwnCloudinaryVideo({ url: video.url, publicId: video.publicId }, cloudName, CLOUDINARY_VIDEO_FOLDER)) {
    throw new HttpError(422, 'VALIDATION_ERROR', 'Cette vidéo n’est pas valide. Renvoie-la depuis le formulaire.', {
      fields: { usageVideo: ['Cette vidéo n’est pas valide. Renvoie-la depuis le formulaire.'] },
    });
  }
}

const slugTakenError = () =>
  new HttpError(409, 'CONFLICT', 'Ce lien est déjà utilisé.', { fields: { slug: ['Ce lien est déjà utilisé par un autre produit.'] } });

const skuTakenError = () =>
  new HttpError(409, 'CONFLICT', 'Cette référence est déjà utilisée.', { fields: { sku: ['Cette référence est déjà utilisée par un autre produit.'] } });

/**
 * Un slug est indisponible s'il est celui d'un AUTRE produit, ou l'ancien slug (redirection) d'un autre
 * produit : le réutiliser casserait les liens déjà partagés de celui-là. Le sien (redirection comprise)
 * reste libre : on peut revenir à un ancien lien.
 */
async function isProductSlugTaken(slug: string, excludeId?: string): Promise<boolean> {
  const [product, redirect] = await Promise.all([
    prisma.product.findFirst({ where: { slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) }, select: { id: true } }),
    prisma.slugRedirect.findFirst({
      where: { entity: 'PRODUCT', fromSlug: slug, ...(excludeId ? { NOT: { productId: excludeId } } : {}) },
      select: { id: true },
    }),
  ]);
  return product !== null || redirect !== null;
}

/** Deux requêtes simultanées peuvent passer les vérifications : les contraintes uniques de la base tranchent. */
function rethrowKnownErrors(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      const target = error.meta?.target;
      const fields = Array.isArray(target) ? target.map(String) : typeof target === 'string' ? [target] : [];
      throw fields.some((field) => field.includes('sku')) ? skuTakenError() : slugTakenError();
    }
    if (error.code === 'P2003') {
      throw new HttpError(422, 'VALIDATION_ERROR', 'La catégorie choisie n’existe plus.', { fields: { categoryId: ['La catégorie choisie n’existe plus.'] } });
    }
    if (error.code === 'P2025') throw new HttpError(404, 'NOT_FOUND', 'Produit introuvable.');
  }
  throw error;
}

function scalarFields(data: ProductData) {
  return {
    name: data.name,
    description: data.description,
    characteristics: data.characteristics,
    usageAdvice: data.usageAdvice,
    usageVideoUrl: data.usageVideo?.url ?? null,
    usageVideoPublicId: data.usageVideo?.publicId ?? null,
    price: data.price,
    salePrice: data.salePrice,
    weightGrams: data.weightGrams,
    sku: data.sku,
    stock: data.stock,
    status: data.status,
    isFeatured: data.isFeatured,
    seoTitle: data.seoTitle,
    metaDescription: data.metaDescription,
    sortOrder: data.sortOrder,
    categoryId: data.categoryId,
    optionLabel: data.optionLabel,
  };
}

/** Supprime chez Cloudinary les images qui ne sont plus référencées nulle part en base. */
async function deleteUnreferencedImages(publicIds: string[]): Promise<void> {
  if (publicIds.length === 0) return;
  const stillUsed = await prisma.productImage.findMany({ where: { publicId: { in: publicIds } }, select: { publicId: true } });
  const used = new Set(stillUsed.map((image) => image.publicId));
  await deleteCloudinaryAssets(publicIds.filter((publicId) => !used.has(publicId)));
}

export async function createProduct(data: ProductData): Promise<{ id: string; slug: string }> {
  assertImagesAreOurs(data.images);
  assertVideoIsOurs(data.usageVideo);

  let slug: string;
  if (data.slug) {
    if (await isProductSlugTaken(data.slug)) throw slugTakenError();
    slug = data.slug;
  } else {
    slug = await findFreeSlug(slugify(data.name), 'produit', (candidate) => isProductSlugTaken(candidate));
  }

  try {
    const product = await prisma.product.create({
      data: {
        ...scalarFields(data),
        slug,
        // Première publication : la date est posée ici, et jamais modifiée ensuite.
        publishedAt: data.status === 'PUBLISHED' ? new Date() : null,
        images: { create: data.images.map((image, position) => ({ ...image, position })) },
        variants: { create: data.variants.map((variant) => ({ ...variant })) },
      },
      select: { id: true, slug: true },
    });
    revalidateCatalog({ products: [product.slug] });
    return product;
  } catch (error) {
    return rethrowKnownErrors(error);
  }
}

export async function updateProduct(id: string, data: ProductData): Promise<{ id: string; slug: string }> {
  assertImagesAreOurs(data.images);
  assertVideoIsOurs(data.usageVideo);

  const existing = await prisma.product.findUnique({
    where: { id },
    select: { slug: true, status: true, publishedAt: true, usageVideoPublicId: true, images: { select: { publicId: true } } },
  });
  if (!existing) throw new HttpError(404, 'NOT_FOUND', 'Produit introuvable.');

  let slug = existing.slug;
  const slugChanged = Boolean(data.slug) && data.slug !== existing.slug;
  if (slugChanged && data.slug) {
    if (await isProductSlugTaken(data.slug, id)) throw slugTakenError();
    slug = data.slug;
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          ...scalarFields(data),
          slug,
          // On garde la date de première publication ; elle n'est posée que la première fois.
          publishedAt: existing.publishedAt ?? (data.status === 'PUBLISHED' ? new Date() : null),
        },
      });
      if (tx.productVariant) {
        await tx.productVariant.deleteMany({ where: { productId: id, orderItems: { none: {} } } });
        for (const variant of data.variants) {
          await tx.productVariant.upsert({
            where: { productId_label: { productId: id, label: variant.label } },
            update: { ...variant },
            create: { productId: id, ...variant },
          });
        }
      }
      await tx.productImage.deleteMany({ where: { productId: id } });
      if (data.images.length > 0) {
        await tx.productImage.createMany({ data: data.images.map((image, position) => ({ ...image, productId: id, position })) });
      }
      if (slugChanged) {
        // Retour à un ancien lien : il n'a plus à rediriger.
        await tx.slugRedirect.deleteMany({ where: { entity: 'PRODUCT', fromSlug: slug } });
        // Un produit déjà publié (ou archivé) a pu être partagé ou référencé : son ancien lien redirige.
        if (existing.status !== 'DRAFT') {
          await tx.slugRedirect.upsert({
            where: { entity_fromSlug: { entity: 'PRODUCT', fromSlug: existing.slug } },
            update: { productId: id },
            create: { entity: 'PRODUCT', fromSlug: existing.slug, productId: id },
          });
        }
      }
    });
  } catch (error) {
    return rethrowKnownErrors(error);
  }

  // Après la transaction : une panne de Cloudinary ne doit pas annuler l'enregistrement.
  const kept = new Set(data.images.map((image) => image.publicId));
  await deleteUnreferencedImages(existing.images.map((image) => image.publicId).filter((publicId) => !kept.has(publicId)));
  // Vidéo remplacée ou retirée : l'ancienne est supprimée chez Cloudinary (au mieux).
  if (existing.usageVideoPublicId && existing.usageVideoPublicId !== data.usageVideo?.publicId) await deleteCloudinaryAssets([existing.usageVideoPublicId], 'video');

  // Un soin dont le stock change modifie aussi la disponibilité des duos et de la gamme complète qui le contiennent.
  revalidateCatalog({ products: affectedSlugs([slug, existing.slug]) });
  return { id, slug };
}

export async function deleteProduct(id: string): Promise<void> {
  const product = await prisma.product.findUnique({
    where: { id },
    select: { slug: true, usageVideoPublicId: true, images: { select: { publicId: true } }, _count: { select: { orderItems: true } } },
  });
  if (!product) throw new HttpError(404, 'NOT_FOUND', 'Produit introuvable.');
  if (product._count.orderItems > 0) {
    throw new HttpError(409, 'CONFLICT', 'Ce produit figure dans des commandes : archive-le plutôt que de le supprimer.');
  }

  try {
    await prisma.product.delete({ where: { id } });
  } catch (error) {
    return rethrowKnownErrors(error);
  }
  await deleteUnreferencedImages(product.images.map((image) => image.publicId));
  if (product.usageVideoPublicId) await deleteCloudinaryAssets([product.usageVideoPublicId], 'video');
  revalidateCatalog({ products: [product.slug] });
}

/**
 * La vendeuse signale elle-même l'état d'un soin : « Disponible » (stock de départ), « Presque épuisé » (4, sous le seuil de 5) ou « Épuisé » (0).
 * Une offre (duo, gamme complète) n'a pas de stock à elle : elle suit ses soins, il n'y a rien à signaler dessus. Les pages concernées
 * (le soin, et les offres qui le contiennent) sont rafraîchies aussitôt.
 */
export async function setProductStockSignal(id: string, signal: StockSignal): Promise<{ id: string; signal: StockSignal; stock: number }> {
  const product = await prisma.product.findUnique({ where: { id }, select: { slug: true } });
  if (!product) throw new HttpError(404, 'NOT_FOUND', 'Produit introuvable.');
  if (BUNDLE_SLUGS.includes(product.slug)) {
    throw new HttpError(409, 'CONFLICT', 'Un duo ou la gamme complète suit le stock de ses soins : signale l’état du soin concerné.');
  }
  const stock = STOCK_SIGNAL_VALUES[signal];
  await prisma.product.update({ where: { id }, data: { stock } });
  refreshStockPages([product.slug]);
  return { id, signal: signalFromStock(stock) ?? signal, stock };
}
