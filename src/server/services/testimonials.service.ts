import { Prisma } from '@prisma/client';
import { CLOUDINARY_TESTIMONIAL_FOLDER, MAX_TESTIMONIALS } from '@/lib/constants/images';
import type { TestimonialCreateData, TestimonialUpdateData } from '@/lib/validation/testimonial.schema';
import { prisma } from '@/server/db';
import { HttpError } from '@/server/http';
import { deleteCloudinaryAssets, getCloudinaryConfig, isOwnCloudinaryImage } from '@/server/integrations/cloudinary';
import { revalidateTestimonials } from '@/server/services/catalog-cache';

const notFound = () => new HttpError(404, 'NOT_FOUND', 'Témoignage introuvable.');

/** Tous les témoignages (publiés ou non), dans l'ordre d'affichage : l'écran /admin/temoignages. */
export async function listTestimonials() {
  return prisma.testimonial.findMany({
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, imageUrl: true, imagePublicId: true, alt: true, position: true, isPublished: true },
  });
}

/** Comme pour les photos de produits : une capture n'est acceptée que si elle vient de NOTRE compte Cloudinary, dossier des témoignages. */
function assertImageIsOurs(image: { url: string; publicId: string }): void {
  const { cloudName } = getCloudinaryConfig();
  if (!isOwnCloudinaryImage(image, cloudName, CLOUDINARY_TESTIMONIAL_FOLDER)) {
    throw new HttpError(422, 'VALIDATION_ERROR', 'Cette capture n’est pas valide. Renvoie-la depuis l’écran Témoignages.');
  }
}

export async function createTestimonial(data: TestimonialCreateData): Promise<{ id: string }> {
  assertImageIsOurs({ url: data.url, publicId: data.publicId });
  const count = await prisma.testimonial.count();
  if (count >= MAX_TESTIMONIALS) {
    throw new HttpError(409, 'CONFLICT', `${MAX_TESTIMONIALS} témoignages au maximum : supprime-en un avant d’en ajouter.`);
  }
  const last = await prisma.testimonial.aggregate({ _max: { position: true } });
  try {
    const created = await prisma.testimonial.create({
      data: { imageUrl: data.url, imagePublicId: data.publicId, alt: data.alt, position: (last._max.position ?? -1) + 1, isPublished: true },
      select: { id: true },
    });
    revalidateTestimonials();
    return created;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new HttpError(409, 'CONFLICT', 'Cette capture est déjà dans la liste.');
    }
    throw error;
  }
}

export async function updateTestimonial(id: string, data: TestimonialUpdateData): Promise<{ id: string }> {
  try {
    await prisma.testimonial.update({ where: { id }, data: { alt: data.alt, isPublished: data.isPublished } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw notFound();
    throw error;
  }
  revalidateTestimonials();
  return { id };
}

/**
 * Range les témoignages dans l'ordre reçu. Les identifiants doivent être EXACTEMENT ceux de la base (ni oubli, ni inconnu) :
 * un écran resté ouvert pendant qu'un autre appareil ajoute ou supprime une capture n'écrase pas l'ordre à l'aveugle.
 */
export async function reorderTestimonials(ids: string[]): Promise<void> {
  const existing = await prisma.testimonial.findMany({ select: { id: true } });
  const known = new Set(existing.map((row) => row.id));
  if (ids.length !== known.size || !ids.every((id) => known.has(id))) {
    throw new HttpError(409, 'CONFLICT', 'La liste a changé entre-temps. Recharge la page puis range à nouveau.');
  }
  await prisma.$transaction(ids.map((id, position) => prisma.testimonial.update({ where: { id }, data: { position } })));
  revalidateTestimonials();
}

/** Supprime la ligne, puis la capture chez Cloudinary (au mieux : une panne ici n'annule pas la suppression). */
export async function deleteTestimonial(id: string): Promise<void> {
  const row = await prisma.testimonial.findUnique({ where: { id }, select: { imagePublicId: true } });
  if (!row) throw notFound();
  await prisma.testimonial.delete({ where: { id } });
  revalidateTestimonials();
  await deleteCloudinaryAssets([row.imagePublicId]);
}
