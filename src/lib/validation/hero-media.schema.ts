import { z } from 'zod';
import { HERO_MEDIA_KINDS, parseHeroDay } from '@/lib/shop/hero-media';

const labelField = z.string({ required_error: 'Donne un nom à ce média (Noël, Saint-Valentin…).' }).trim().min(2, 'Le nom est trop court.').max(60, 'Nom trop long (60 caractères maximum).');
const altField = z.string().trim().min(2, 'Décris le média en quelques mots.').max(125, 'Description trop longue (125 caractères maximum).');

/** Un jour « AAAA-MM-JJ » (ou vide) devenu une date ; une date impossible est refusée. */
const dayField = z
  .string()
  .nullish()
  .transform((value, context) => {
    const parsed = parseHeroDay(value);
    if (parsed === undefined) {
      context.addIssue({ code: 'custom', message: 'Date invalide.' });
      return z.NEVER;
    }
    return parsed;
  });

/** Ce que le navigateur envoie après avoir déposé le média chez Cloudinary. */
export const heroMediaCreateSchema = z
  .object({
    kind: z.enum(HERO_MEDIA_KINDS),
    url: z.string().url().max(500),
    publicId: z.string().min(1).max(200),
    label: labelField,
    alt: altField.default('Visuel de l’accueil Meëra Kinks'),
  })
  .strict();

export const heroMediaUpdateSchema = z
  .object({
    label: labelField,
    alt: altField,
    isActive: z.boolean(),
    startsOn: dayField,
    endsOn: dayField,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.startsOn && value.endsOn && value.endsOn < value.startsOn) {
      context.addIssue({ code: 'custom', path: ['endsOn'], message: 'La fin ne peut pas être avant le début.' });
    }
  });

export type HeroMediaCreateInput = z.input<typeof heroMediaCreateSchema>;
export type HeroMediaCreateData = z.output<typeof heroMediaCreateSchema>;
/** Ce que le navigateur envoie (jours en texte). */
export type HeroMediaUpdateInput = z.input<typeof heroMediaUpdateSchema>;
export type HeroMediaUpdateData = z.output<typeof heroMediaUpdateSchema>;
