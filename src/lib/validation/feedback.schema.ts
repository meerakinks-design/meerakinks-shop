import { z } from 'zod';
import { FEEDBACK_LIMITS, FEEDBACK_RATING, FEEDBACK_TOPICS } from '@/lib/constants/feedback';
import { IDEMPOTENCY_KEY_PATTERN, ORDER_REFERENCE_PATTERN } from '@/lib/constants/order';
import { FEEDBACK_TEXT as T } from '@/content/feedback';
import { DEFAULT_DIAL_CODE, normalizePhone } from '@/lib/shop/phone';

// Retour client : le MÊME schéma valide le navigateur (confort) et le serveur (vérité).

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const CONTROL_CHARACTERS_EXCEPT_NEWLINE = /[\u0000-\u0009\u000b-\u001f\u007f]/;
const FORBIDDEN = 'Certains caractères ne sont pas autorisés.';
const blankToUndefined = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? undefined : value);

const rating = (required: boolean) => {
  const base = z.number({ invalid_type_error: T.siteRatingNeeded, required_error: T.siteRatingNeeded }).int(T.siteRatingNeeded).min(FEEDBACK_RATING.min, T.siteRatingNeeded).max(FEEDBACK_RATING.max, T.siteRatingNeeded);
  return required ? base : z.preprocess((value) => (value === null || value === 0 ? undefined : value), base.optional());
};

export const feedbackInputSchema = z
  .object({
    siteRating: rating(true),
    serviceRating: rating(false),
    topics: z
      .array(z.enum(FEEDBACK_TOPICS))
      .max(FEEDBACK_TOPICS.length)
      .default([])
      .transform((list) => FEEDBACK_TOPICS.filter((topic) => list.includes(topic))), // sans doublon, dans l'ordre d'affichage
    message: z.preprocess(
      (value) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() || undefined : value),
      z.string().max(FEEDBACK_LIMITS.message, `Maximum ${FEEDBACK_LIMITS.message} caractères.`).refine((value) => !CONTROL_CHARACTERS_EXCEPT_NEWLINE.test(value), FORBIDDEN).optional(),
    ),
    orderReference: z.preprocess(blankToUndefined, z.string().trim().toUpperCase().regex(ORDER_REFERENCE_PATTERN, T.orderInvalid).optional()),
    wantsReply: z.boolean().default(false),
    email: z.preprocess(blankToUndefined, z.string().trim().toLowerCase().max(FEEDBACK_LIMITS.email).email('Adresse e-mail invalide.').optional()),
    dialCode: z.string().trim().max(5).optional(),
    phone: z.preprocess(blankToUndefined, z.string().trim().max(30).optional()),
    publishConsent: z.boolean().default(false),
    firstName: z.preprocess(
      blankToUndefined,
      z.string().trim().min(2, 'Votre prénom est trop court.').max(FEEDBACK_LIMITS.firstName, `Maximum ${FEEDBACK_LIMITS.firstName} caractères.`).refine((value) => !CONTROL_CHARACTERS.test(value), FORBIDDEN).optional(),
    ),
    idempotencyKey: z.string({ required_error: 'Clé manquante.' }).regex(IDEMPOTENCY_KEY_PATTERN, 'Clé invalide.'),
    /** Champ piège : un humain ne le voit pas. Traité par la route avant la validation. */
    companyFax: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.wantsReply) {
      let hasContact = Boolean(data.email);
      if (data.phone) {
        const result = normalizePhone(data.dialCode ?? DEFAULT_DIAL_CODE, data.phone);
        if (!result.ok) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['phone'], message: result.message });
        else hasContact = true;
      }
      if (!hasContact) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['email'], message: T.replyNeedContact });
    }
    if (data.publishConsent) {
      if (!data.firstName) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['firstName'], message: T.firstNameNeeded });
      if (!data.message) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['message'], message: T.messageNeededToPublish });
    }
  });

export type FeedbackInput = z.infer<typeof feedbackInputSchema>;
