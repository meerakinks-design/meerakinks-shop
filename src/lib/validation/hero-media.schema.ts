import { z } from 'zod';
import { HERO_MEDIA_KINDS, parseHeroDay } from '@/lib/shop/hero-media';
import { isLinkPublicId, linkPublicId, parseVideoLink } from '@/lib/video-link';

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

/**
 * Ce que le navigateur envoie : soit un média déposé chez Cloudinary (adresse + identifiant), soit un LIEN vidéo collé (YouTube, TikTok, Facebook,
 * Vimeo, fichier vidéo direct), sans identifiant. Un lien reçoit un identifiant « link:… » calculé ici : jamais fourni par le navigateur.
 */
export const heroMediaCreateSchema = z
  .object({
    kind: z.enum(HERO_MEDIA_KINDS),
    url: z.string().url().max(500),
    publicId: z.string().min(1).max(200).nullish(),
    label: labelField,
    alt: altField.default('Visuel de l’accueil Meëra Kinks'),
  })
  .strict()
  .transform((value, context) => {
    if (value.publicId) {
      if (isLinkPublicId(value.publicId)) {
        context.addIssue({ code: 'custom', path: ['publicId'], message: 'Ce média n’est pas valide.' });
        return z.NEVER;
      }
      return { ...value, publicId: value.publicId };
    }
    if (value.kind !== 'VIDEO') {
      context.addIssue({ code: 'custom', path: ['publicId'], message: 'Une image doit être envoyée, pas collée comme lien.' });
      return z.NEVER;
    }
    const parsed = parseVideoLink(value.url, 'hero');
    if (!parsed.ok) {
      context.addIssue({ code: 'custom', path: ['url'], message: parsed.message });
      return z.NEVER;
    }
    return { ...value, url: parsed.link.url, publicId: linkPublicId(parsed.link) };
  });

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
