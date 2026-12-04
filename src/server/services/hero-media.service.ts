import { Prisma } from '@prisma/client';
import { CLOUDINARY_HERO_FOLDER, MAX_HERO_MEDIA } from '@/lib/constants/images';
import { pickHeroMedia } from '@/lib/shop/hero-media';
import { isLinkPublicId } from '@/lib/video-link';
import type { HeroMediaCreateData, HeroMediaUpdateData } from '@/lib/validation/hero-media.schema';
import { prisma } from '@/server/db';
import { HttpError } from '@/server/http';
import { deleteCloudinaryAssets, getCloudinaryConfig, isOwnCloudinaryImage, isOwnCloudinaryVideo } from '@/server/integrations/cloudinary';
import { revalidateTestimonials } from '@/server/services/catalog-cache';

const notFound = () => new HttpError(404, 'NOT_FOUND', 'Média introuvable.');

/** Le héro est sur la landing : même rafraîchissement que les témoignages. */
const refreshLanding = revalidateTestimonials;

const SELECT = { id: true, kind: true, url: true, publicId: true, alt: true, label: true, isActive: true, startsOn: true, endsOn: true, createdAt: true } satisfies Prisma.HeroMediaSelect;

/** Tous les médias du héro, du plus récent au plus ancien : l'écran /admin/hero. */
export async function listHeroMedia() {
  return prisma.heroMedia.findMany({ orderBy: [{ createdAt: 'desc' }], select: SELECT });
}

/** Le média du héro en cours sur le site (null : l'affiche d'origine). */
export async function getCurrentHeroMedia(now: Date = new Date()) {
  const active = await prisma.heroMedia.findMany({ where: { isActive: true }, orderBy: [{ createdAt: 'desc' }], take: MAX_HERO_MEDIA, select: SELECT });
  return pickHeroMedia(active, now);
}

/** Un média n'est accepté que s'il vient de NOTRE compte Cloudinary, dossier du héro, avec le bon type (image ou vidéo). */
function assertMediaIsOurs(media: { kind: 'IMAGE' | 'VIDEO'; url: string; publicId: string }): void {
  const { cloudName } = getCloudinaryConfig();
  const ours = media.kind === 'VIDEO' ? isOwnCloudinaryVideo(media, cloudName, CLOUDINARY_HERO_FOLDER) : isOwnCloudinaryImage(media, cloudName, CLOUDINARY_HERO_FOLDER);
  if (!ours) throw new HttpError(422, 'VALIDATION_ERROR', 'Ce média n’est pas valide. Renvoie-le depuis l’écran Héro.');
}

export async function createHeroMedia(data: HeroMediaCreateData): Promise<{ id: string }> {
  // Un lien vidéo (YouTube, TikTok…) a été vérifié par le schéma et n'est pas chez Cloudinary ; un fichier doit venir de NOTRE compte.
  if (!isLinkPublicId(data.publicId)) assertMediaIsOurs(data);
  if ((await prisma.heroMedia.count()) >= MAX_HERO_MEDIA) {
    throw new HttpError(409, 'CONFLICT', `${MAX_HERO_MEDIA} médias au maximum : supprime-en un avant d’en ajouter.`);
  }
  try {
    // Un nouveau média est ajouté DÉSACTIVÉ : la vendeuse le vérifie, règle les dates, puis l'affiche.
    const created = await prisma.heroMedia.create({
      data: { kind: data.kind, url: data.url, publicId: data.publicId, alt: data.alt, label: data.label, isActive: false },
      select: { id: true },
    });
    return created;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new HttpError(409, 'CONFLICT', 'Ce média est déjà dans la liste.');
    throw error;
  }
}

export async function updateHeroMedia(id: string, data: HeroMediaUpdateData): Promise<{ id: string }> {
  try {
    await prisma.heroMedia.update({ where: { id }, data: { label: data.label, alt: data.alt, isActive: data.isActive, startsOn: data.startsOn, endsOn: data.endsOn } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw notFound();
    throw error;
  }
  refreshLanding();
  return { id };
}

/** Supprime la ligne, puis le fichier chez Cloudinary (au mieux ; un lien n'a pas de fichier). L'affiche d'origine n'est jamais touchée. */
export async function deleteHeroMedia(id: string): Promise<void> {
  const row = await prisma.heroMedia.findUnique({ where: { id }, select: { publicId: true, kind: true } });
  if (!row) throw notFound();
  await prisma.heroMedia.delete({ where: { id } });
  refreshLanding();
  // Un lien n'a pas de fichier chez nous : il n'y a rien à effacer.
  if (!isLinkPublicId(row.publicId)) await deleteCloudinaryAssets([row.publicId], row.kind === 'VIDEO' ? 'video' : 'image');
}
