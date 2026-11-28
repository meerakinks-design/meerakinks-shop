import { z } from 'zod';

/** Description par défaut d'une capture : la vendeuse peut la préciser, un lecteur d'écran la lit. */
export const DEFAULT_TESTIMONIAL_ALT = 'Capture d’écran d’un message d’une cliente';

const altField = z
  .string({ required_error: 'Décris la capture en quelques mots.' })
  .trim()
  .min(2, 'Décris la capture en quelques mots.')
  .max(125, 'Description trop longue (125 caractères maximum).');

/** Ce que le navigateur envoie après avoir déposé la capture chez Cloudinary. */
export const testimonialCreateSchema = z
  .object({
    url: z.string().url().max(500),
    publicId: z.string().min(1).max(200),
    alt: altField.default(DEFAULT_TESTIMONIAL_ALT),
  })
  .strict();

export const testimonialUpdateSchema = z
  .object({
    alt: altField,
    isPublished: z.boolean(),
  })
  .strict();

/** Nouvel ordre : les identifiants dans l'ordre d'affichage voulu, sans doublon. */
export const testimonialOrderSchema = z
  .object({ ids: z.array(z.string().min(1).max(60)).min(1, 'Aucun témoignage à ranger.').max(100) })
  .strict()
  .refine((value) => new Set(value.ids).size === value.ids.length, { message: 'Un témoignage est présent deux fois.', path: ['ids'] });

export type TestimonialCreateInput = z.input<typeof testimonialCreateSchema>;
export type TestimonialCreateData = z.output<typeof testimonialCreateSchema>;
export type TestimonialUpdateInput = z.input<typeof testimonialUpdateSchema>;
export type TestimonialUpdateData = z.output<typeof testimonialUpdateSchema>;
