import { z } from 'zod';
import {
  MAX_DURATION_DAYS,
  MAX_PROMO_PERCENT,
  MIN_PROMO_PERCENT,
  PROMOTION_NOTIFY,
  PROMOTION_SCOPES,
  PROMO_BANNER_MAX,
  PROMO_NAME_MAX,
} from '@/lib/constants/promotions';

// Validation des promotions, côté serveur (et côté formulaire : le MÊME code). Messages en français, par champ : jamais un « Erreur » générique.

const DAY_MS = 86_400_000;

const isoDate = (requiredMessage: string, invalidMessage: string) =>
  z
    .string({ required_error: requiredMessage, invalid_type_error: invalidMessage })
    .trim()
    .min(1, requiredMessage)
    .refine((value) => !Number.isNaN(Date.parse(value)), invalidMessage)
    .transform((value) => new Date(value));

const nameSchema = z
  .string({ required_error: 'Donne un nom à la promotion.' })
  .trim()
  .min(1, 'Donne un nom à la promotion.')
  .max(PROMO_NAME_MAX, `Le nom est trop long (${PROMO_NAME_MAX} caractères au plus).`);

const bannerSchema = z
  .string()
  .trim()
  .max(PROMO_BANNER_MAX, `Le texte du bandeau est trop long (${PROMO_BANNER_MAX} caractères au plus).`)
  .nullish()
  .transform((value) => (value ? value : null));

const percentSchema = z
  .number({ required_error: 'Indique le pourcentage de réduction.', invalid_type_error: 'Indique le pourcentage de réduction.' })
  .int('Le pourcentage doit être un nombre entier.')
  .min(MIN_PROMO_PERCENT, `Le pourcentage doit être d’au moins ${MIN_PROMO_PERCENT} %.`)
  .max(MAX_PROMO_PERCENT, `Le pourcentage ne peut pas dépasser ${MAX_PROMO_PERCENT} %.`);

export const promotionCreateSchema = z
  .object({
    name: nameSchema,
    percent: percentSchema,
    scope: z.enum(PROMOTION_SCOPES, { errorMap: () => ({ message: 'Choisis tout le site ou certaines catégories.' }) }),
    categoryIds: z.array(z.string().min(1).max(64)).max(100).default([]),
    /** Absent ou nul = « maintenant ». */
    startsAt: isoDate('Indique le début.', 'Date de début invalide.').nullish().transform((value) => value ?? null),
    endsAt: isoDate('Indique la date de fin.', 'Date de fin invalide.'),
    bannerText: bannerSchema,
    /** Annonce aux abonnées de la newsletter : jamais, tout de suite, ou au début de la promotion (promotion programmée). Défaut : jamais. */
    notify: z.enum(PROMOTION_NOTIFY, { errorMap: () => ({ message: 'Choisis quand prévenir les abonnées.' }) }).default('NONE'),
  })
  .superRefine((value, context) => {
    if (value.scope === 'CATEGORIES' && new Set(value.categoryIds).size === 0) {
      context.addIssue({ code: 'custom', path: ['categoryIds'], message: 'Coche au moins une catégorie.' });
    }
  })
  .transform((value) => ({ ...value, categoryIds: value.scope === 'ALL' ? [] : [...new Set(value.categoryIds)] }));

export type PromotionCreateInput = z.input<typeof promotionCreateSchema>;
export type PromotionCreateData = z.output<typeof promotionCreateSchema>;

/** Modifiable après la création : le nom, le texte du bandeau et la date de fin. Jamais le pourcentage ni la portée (voir le plan, H5). */
export const promotionUpdateSchema = z
  .object({
    name: nameSchema.optional(),
    bannerText: bannerSchema.optional(),
    endsAt: isoDate('Indique la date de fin.', 'Date de fin invalide.').optional(),
  })
  .refine((value) => value.name !== undefined || value.bannerText !== undefined || value.endsAt !== undefined, { message: 'Rien à modifier.' });

export type PromotionUpdateInput = z.input<typeof promotionUpdateSchema>;
export type PromotionUpdateData = z.output<typeof promotionUpdateSchema>;

export interface PromotionDateProblem {
  field: 'startsAt' | 'endsAt';
  message: string;
}

/**
 * Règles de dates, qui dépendent de l'instant présent : la fin vient après le début ET après maintenant ; durée maximale de 90 jours.
 * `startsAt` = null : la promotion commence maintenant. Renvoie le premier problème, ou null.
 */
export function checkPromotionDates(startsAt: Date | null, endsAt: Date, now: Date): PromotionDateProblem | null {
  const start = startsAt ?? now;
  if (endsAt.getTime() <= now.getTime()) return { field: 'endsAt', message: 'La date de fin doit être dans le futur.' };
  if (endsAt.getTime() <= start.getTime()) return { field: 'endsAt', message: 'La fin doit être après le début.' };
  if (endsAt.getTime() - start.getTime() > MAX_DURATION_DAYS * DAY_MS) {
    return { field: 'endsAt', message: `Une promotion dure ${MAX_DURATION_DAYS} jours au plus.` };
  }
  return null;
}
