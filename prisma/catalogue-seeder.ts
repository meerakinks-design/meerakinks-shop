/**
 * Semeur du catalogue Meëra Kinks : 3 catégories (nos soins, nos duos, la gamme complète) et 10 produits (6 soins, 3 duos, la gamme
 * complète) d'après le « Dossier produit » v1.1 (src/content/catalogue.ts), avec leurs prix, leurs textes et leurs photos.
 *
 * Appelé par `npx prisma db seed` (prisma/seed.ts : à la première installation) et par `npm run db:seed:catalogue` (prisma/seed-catalogue.ts :
 * options --sync et --dry-run). Relançable sans danger : par défaut il crée ce qui manque et ne modifie AUCUN produit déjà présent.
 *
 * Ce que la vendeuse pourra ensuite modifier dans l'onglet Produits du back-office : tout (nom, prix, catégorie, ordre, photos, description,
 * « Caractéristiques » et « Mode d'utilisation » que la fiche lit : voir src/lib/shop/product-sheet.ts).
 *
 * Les prix : un soin garde son prix ; une offre (duo, gamme complète) enregistre l'ancien prix (somme des prix séparés) comme prix normal et
 * le prix réel comme prix promotionnel. Le client paie donc toujours le prix réel, calculé par le serveur.
 *
 * Les photos (public/products/*.webp) sont envoyées chez Cloudinary dans le dossier des photos de produits (boutique/products, identifiants
 * fixes, jamais de doublon) : la base garde seulement leur adresse et leur identifiant. C'est ce que le back-office exige pour pouvoir ensuite
 * modifier le produit. Variables lues : CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET (jamais écrites dans les journaux).
 * Sans Cloudinary, les photos locales sont enregistrées (affichage correct) mais le back-office refusera d'enregistrer ces produits tant que
 * leurs photos ne sont pas renvoyées : relancer avec --sync une fois Cloudinary configuré.
 */
import type { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CATALOGUE_CATEGORIES } from '../src/content/catalogue';
import { initialStockFor } from '../src/lib/shop/stock';
import { SEED_ROWS, canReplaceImages, planSeed, type CatalogueSeedRow } from '../src/lib/shop/catalogue';
import { CATALOGUE_PATCHES, patchIdOf, patchListProblems, pendingPatches } from '../src/lib/shop/catalogue-patches';
import { signCloudinaryParams } from '../src/server/integrations/cloudinary';

const root = path.join(__dirname, '..');

interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

function readCloudinaryConfig(): CloudinaryConfig | null {
  const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = process.env;
  return cloudName && apiKey && apiSecret ? { cloudName, apiKey, apiSecret } : null;
}

/** Envoi signé d'une photo ; identifiant fixe + overwrite : relançable sans doublon. Rend l'adresse https de la photo. */
async function uploadToCloudinary(config: CloudinaryConfig, image: CatalogueSeedRow['images'][number]): Promise<string> {
  const file = readFileSync(path.join(root, 'public', image.path));
  const timestamp = Math.floor(Date.now() / 1000);
  const signed = { overwrite: 'true', public_id: image.publicId, timestamp };
  const form = new FormData();
  form.set('file', new Blob([file], { type: 'image/webp' }), image.file);
  form.set('api_key', config.apiKey);
  form.set('timestamp', String(timestamp));
  form.set('public_id', image.publicId);
  form.set('overwrite', 'true');
  form.set('signature', signCloudinaryParams(signed, config.apiSecret));

  const response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`, { method: 'POST', body: form });
  const body = (await response.json().catch(() => null)) as { secure_url?: string; error?: { message?: string } } | null;
  if (!response.ok || !body?.secure_url) throw new Error(`Cloudinary a refusé ${image.file} (${response.status}) : ${body?.error?.message ?? 'réponse inattendue'}`);
  return body.secure_url;
}

type ResolvedImage = { url: string; publicId: string; alt: string };

/** Adresse de chaque photo : Cloudinary si configuré, sinon le fichier local du site (affichage correct, mais non modifiable en back-office). */
async function resolveImages(row: CatalogueSeedRow, cloudinary: CloudinaryConfig | null): Promise<ResolvedImage[]> {
  const images: ResolvedImage[] = [];
  for (const image of row.images) {
    const url = cloudinary ? await uploadToCloudinary(cloudinary, image) : image.path;
    images.push({ url, publicId: image.publicId, alt: image.alt });
  }
  return images;
}

export interface SeedCatalogueOptions {
  /** Réaligne aussi les produits déjà présents (jamais le stock, le statut, ni les photos de la vendeuse). */
  sync: boolean;
  /** Réaligne ces produits existants en plus du mode global ; les autres restent intacts. */
  syncSlugs?: readonly string[];
  /** Affiche le plan sans rien écrire ni envoyer. */
  dryRun: boolean;
  /**
   * Une photo qui ne part pas chez Cloudinary (fichier absent, réseau, clé refusée) n'empêche plus le réalignement des textes : les anciennes
   * photos restent, l'échec est affiché et rendu dans `failed`. Sans cette option (commande manuelle), l'erreur est levée.
   */
  keepOnPhotoFailure?: boolean;
}

export interface SeedCatalogueResult {
  created: number;
  updated: number;
  kept: number;
  /** Produits dont la photo n'a pas pu être envoyée (voir `keepOnPhotoFailure`). */
  failed: string[];
}

async function seedCategories(prisma: PrismaClient, { sync, dryRun }: SeedCatalogueOptions): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const category of CATALOGUE_CATEGORIES) {
    const data = { name: category.name, description: category.description, accentColor: category.accentColor, position: category.position };
    const existing = await prisma.category.findUnique({ where: { slug: category.slug }, select: { id: true } });
    if (existing) {
      if (sync && !dryRun) await prisma.category.update({ where: { id: existing.id }, data });
      ids.set(category.slug, existing.id);
      console.info(`Catégorie « ${category.name} » : ${sync ? 'réalignée' : 'déjà présente, laissée telle quelle'}.`);
    } else if (dryRun) {
      ids.set(category.slug, `(à créer : ${category.slug})`);
      console.info(`Catégorie « ${category.name} » : à créer.`);
    } else {
      const created = await prisma.category.create({ data: { slug: category.slug, ...data }, select: { id: true } });
      ids.set(category.slug, created.id);
      console.info(`Catégorie « ${category.name} » : créée.`);
    }
  }
  return ids;
}

const scalarData = (row: CatalogueSeedRow, categoryId: string) => ({
  name: row.name,
  description: row.description,
  characteristics: row.characteristics,
  usageAdvice: row.usageAdvice,
  price: row.price,
  salePrice: row.salePrice,
  seoTitle: row.seoTitle,
  metaDescription: row.metaDescription,
  sortOrder: row.sortOrder,
  categoryId,
});

export async function seedCatalogue(prisma: PrismaClient, options: SeedCatalogueOptions): Promise<SeedCatalogueResult> {
  const { sync, dryRun } = options;
  const failed: string[] = [];
  const cloudinary = readCloudinaryConfig();
  console.info(
    `${dryRun ? '[simulation] ' : ''}Catalogue Meëra Kinks : ${SEED_ROWS.length} produits. Photos : ${cloudinary ? 'envoi chez Cloudinary' : 'fichiers locaux (Cloudinary non configuré : le back-office refusera d’enregistrer ces produits avant l’envoi des photos)'}.`,
  );

  const categoryIds = await seedCategories(prisma, options);
  const existingRows = await prisma.product.findMany({ where: { slug: { in: SEED_ROWS.map((row) => row.slug) } }, select: { slug: true, id: true } });
  const idBySlug = new Map(existingRows.map((row) => [row.slug, row.id]));
  const plan = planSeed(idBySlug.keys(), sync, SEED_ROWS, options.syncSlugs);

  for (const row of plan.keep) console.info(`  = ${row.slug} : déjà présent, laissé tel quel (--sync pour le réaligner).`);

  for (const row of plan.create) {
    const categoryId = categoryIds.get(row.categorySlug);
    if (!categoryId) throw new Error(`Catégorie « ${row.categorySlug} » introuvable pour ${row.slug}.`);
    if (dryRun) {
      console.info(`  + ${row.slug} : à créer (${row.salePrice ?? row.price} FCFA, ${row.images.length} photo${row.images.length > 1 ? 's' : ''}).`);
      continue;
    }
    const images = await resolveImages(row, cloudinary);
    await prisma.product.create({
      data: {
        slug: row.slug,
        ...scalarData(row, categoryId),
        status: 'PUBLISHED',
        publishedAt: new Date(),
        stock: initialStockFor(row.slug), // 30 par soin ; null pour un duo ou la gamme complète (leur stock se calcule à partir des soins)
        images: { create: images.map((image, position) => ({ ...image, position })) },
      },
    });
    console.info(`  + ${row.slug} : créé.`);
  }

  for (const row of plan.update) {
    const id = idBySlug.get(row.slug)!;
    const categoryId = categoryIds.get(row.categorySlug);
    if (!categoryId) throw new Error(`Catégorie « ${row.categorySlug} » introuvable pour ${row.slug}.`);
    const currentImages = await prisma.productImage.findMany({ where: { productId: id }, select: { publicId: true } });
    const replaceImages = canReplaceImages(currentImages.map((image) => image.publicId), row);
    if (dryRun) {
      console.info(`  ~ ${row.slug} : à réaligner${replaceImages ? ' (photos comprises)' : ' (photos de la vendeuse conservées)'}.`);
      continue;
    }
    let images: ResolvedImage[] = [];
    let photoFailed = false;
    if (replaceImages) {
      try {
        images = await resolveImages(row, cloudinary);
      } catch (error) {
        if (!options.keepOnPhotoFailure) throw error;
        photoFailed = true;
        failed.push(row.slug);
        console.error(`  ! ${row.slug} : photo NON envoyée (${error instanceof Error ? error.message : 'erreur inconnue'}) ; textes réalignés, anciennes photos conservées.`);
      }
    }
    await prisma.$transaction(async (tx) => {
      await tx.product.update({ where: { id }, data: scalarData(row, categoryId) });
      if (replaceImages && !photoFailed) {
        await tx.productImage.deleteMany({ where: { productId: id } });
        await tx.productImage.createMany({ data: images.map((image, position) => ({ ...image, productId: id, position })) });
      }
    });
    console.info(`  ~ ${row.slug} : réaligné${replaceImages ? (photoFailed ? ' (photo à renvoyer)' : '') : ' (photos de la vendeuse conservées)'}.`);
  }

  console.info(`${dryRun ? '[simulation] ' : ''}Catalogue : ${plan.create.length} créé(s), ${plan.update.length} réaligné(s), ${plan.keep.length} laissé(s) tel(s) quel(s).`);
  return { created: plan.create.length, updated: plan.update.length, kept: plan.keep.length, failed };
}

export interface CataloguePatchesResult {
  /** Retouches appliquées et inscrites au journal. */
  applied: string[];
  /** Retouches non terminées (photo non envoyée) : elles seront retentées au prochain déploiement. */
  retry: string[];
}

/**
 * Applique, une seule fois chacune, les retouches de `src/lib/shop/catalogue-patches.ts` (réalignement des produits nommés sur le dossier).
 * « Déjà faite » = une ligne CATALOGUE_PATCH_APPLIED au journal d'audit avec le même identifiant. Une retouche dont la photo n'a pas pu
 * partir n'est PAS marquée : elle sera retentée au déploiement suivant (les textes sont alors réalignés une fois de plus, sans conséquence
 * tant que la vendeuse n'a pas retouché ce produit entre-temps).
 */
export async function applyCataloguePatches(prisma: PrismaClient, { dryRun = false }: { dryRun?: boolean } = {}): Promise<CataloguePatchesResult> {
  const result: CataloguePatchesResult = { applied: [], retry: [] };
  const problems = patchListProblems();
  if (problems.length > 0) throw new Error(`Retouches du catalogue invalides : ${problems.join(' ; ')}`);
  const logs = await prisma.adminAuditLog.findMany({ where: { action: 'CATALOGUE_PATCH_APPLIED' }, select: { details: true } });
  const done = logs.map((log) => patchIdOf(log.details)).filter((id): id is string => id !== null);
  const todo = pendingPatches(done);
  if (todo.length === 0) {
    console.info(`Retouches du catalogue : aucune à appliquer (${CATALOGUE_PATCHES.length} déjà faite${CATALOGUE_PATCHES.length > 1 ? 's' : ''}).`);
    return result;
  }
  for (const patch of todo) {
    console.info(`${dryRun ? '[simulation] ' : ''}Retouche « ${patch.id} » : ${patch.note}`);
    if (patch.orderOnly) {
      if (dryRun) continue;
      let updated = 0;
      for (const row of SEED_ROWS.filter((item) => patch.slugs.includes(item.slug))) {
        updated += (await prisma.product.updateMany({ where: { slug: row.slug }, data: { sortOrder: row.sortOrder } })).count;
      }
      await prisma.adminAuditLog.create({ data: { action: 'CATALOGUE_PATCH_APPLIED', details: { patch: patch.id, slugs: [...patch.slugs], updated } } });
      console.info(`Retouche « ${patch.id} » : appliquée et inscrite au journal (elle ne se rejouera plus).`);
      result.applied.push(patch.id);
      continue;
    }
    const outcome = await seedCatalogue(prisma, { sync: false, syncSlugs: patch.slugs, dryRun, keepOnPhotoFailure: true });
    if (dryRun) continue;
    if (outcome.failed.length > 0) {
      console.error(`ATTENTION : la retouche « ${patch.id} » n'est pas terminée (photo de ${outcome.failed.join(', ')}). Elle sera retentée au prochain déploiement, ou : npm run db:patch:catalogue.`);
      result.retry.push(patch.id);
      continue;
    }
    await prisma.adminAuditLog.create({ data: { action: 'CATALOGUE_PATCH_APPLIED', details: { patch: patch.id, slugs: [...patch.slugs], updated: outcome.updated } } });
    console.info(`Retouche « ${patch.id} » : appliquée et inscrite au journal (elle ne se rejouera plus).`);
    result.applied.push(patch.id);
  }
  return result;
}
