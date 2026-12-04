import { z } from 'zod';
import { NEWSLETTER_EMAIL_MAX, NEWSLETTER_SOURCES, NEWSLETTER_TOKEN_PATTERN } from '@/lib/constants/newsletter';

// Validation de la newsletter : le MÊME schéma sert le navigateur (confort) et le serveur (vérité).

export const newsletterEmailSchema = z
  .string({ required_error: 'Indiquez votre adresse e-mail.', invalid_type_error: 'Indiquez votre adresse e-mail.' })
  .trim()
  .toLowerCase()
  .min(1, 'Indiquez votre adresse e-mail.')
  .max(NEWSLETTER_EMAIL_MAX, 'Cette adresse e-mail est trop longue.')
  .email('Cette adresse e-mail ne semble pas valide.');

/** Formulaire du pied de page. La source est fixée par la route (jamais par le navigateur). */
export const newsletterSubscribeSchema = z.object({
  email: newsletterEmailSchema,
  /** Champ piège : invisible pour un humain, rempli par un robot (traité par la route avant la validation). */
  companyFax: z.string().max(200).optional(),
});
export type NewsletterSubscribeInput = z.output<typeof newsletterSubscribeSchema>;

export const newsletterTokenSchema = z.object({
  token: z.string({ required_error: 'Lien invalide.', invalid_type_error: 'Lien invalide.' }).trim().regex(NEWSLETTER_TOKEN_PATTERN, 'Lien invalide.'),
});

/** Source d'une inscription demandée par un autre formulaire (contact, commande) : jamais saisie par le visiteur. */
export const newsletterSourceSchema = z.enum(NEWSLETTER_SOURCES);

/** Recherche dans la liste des abonnées (back-office). */
export const subscribersQuerySchema = z.object({
  status: z.enum(['PENDING', 'ACTIVE', 'UNSUBSCRIBED']).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type SubscribersQuery = z.output<typeof subscribersQuerySchema>;
