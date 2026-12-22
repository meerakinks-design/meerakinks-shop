import { z } from 'zod';
import { MANUAL_PAYMENT_METHODS } from '@/lib/constants/payment';
import { IDEMPOTENCY_KEY_PATTERN } from '@/lib/constants/order';
import { WALK_IN_LIMITS } from '@/lib/constants/walk-in';
import { DEFAULT_DIAL_CODE, normalizePhone } from '@/lib/shop/phone';
import { cartItemSchema } from '@/lib/validation/cart.schema';

// Vente sur place saisie par la vendeuse. Comme la commande du site, le schéma n'accepte AUCUN prix de produit ni total : le serveur relit tout en base.
// Seule exception, voulue : le montant de la LIVRAISON est un champ libre (la vendeuse connaît le vrai tarif du livreur ; route réservée aux comptes admin).

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const line = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Maximum ${max} caractères.`)
    .refine((value) => !CONTROL_CHARACTERS.test(value), 'Certains caractères ne sont pas autorisés.');

export const walkInSaleSchema = z
  .object({
    idempotencyKey: z.string({ required_error: 'Clé de vente manquante.' }).regex(IDEMPOTENCY_KEY_PATTERN, 'Clé de vente invalide.'),
    items: z.array(cartItemSchema).min(1, 'Ajoute au moins un produit.').max(WALK_IN_LIMITS.lines),
    /** Nom et prénom : gardés dans l'onglet Clients, jamais sur le reçu. */
    fullName: line(WALK_IN_LIMITS.fullName).pipe(z.string().min(2, 'Indique le nom et le prénom du client.')),
    /** Facultatif : relie la vente à la fiche d'un client déjà connu. */
    phone: line(WALK_IN_LIMITS.phone).optional(),
    phoneDialCode: z.string().trim().max(8).default(DEFAULT_DIAL_CODE),
    /** Une zone de livraison choisie dans la liste = la vente est à livrer ou à expédier ; absent = remise en main propre. */
    deliveryZoneId: line(64).optional().transform((value) => value || undefined),
    address: line(WALK_IN_LIMITS.address).optional().transform((value) => value || undefined),
    /** Frais de livraison saisis par la vendeuse (0 = livraison offerte). Absent = tarif de la destination. Ignoré pour une remise en main propre. */
    deliveryFee: z
      .number({ invalid_type_error: 'Indique le montant de la livraison (0 si gratuite).' })
      .int('Le montant doit être un nombre entier de FCFA.')
      .min(0, 'Le montant ne peut pas être négatif.')
      .max(WALK_IN_LIMITS.deliveryFee, 'Montant de livraison trop élevé.')
      .optional(),
    /** Montant encaissé tout de suite (0 = rien encaissé). */
    paidAmount: z.number({ required_error: 'Indique le montant encaissé.', invalid_type_error: 'Indique le montant encaissé.' }).int('Le montant doit être un nombre entier de FCFA.').min(0, 'Le montant ne peut pas être négatif.').max(100_000_000),
    paymentMethod: z.enum(MANUAL_PAYMENT_METHODS, { errorMap: () => ({ message: 'Choisis le mode de paiement.' }) }),
  })
  .superRefine((value, context) => {
    const seen = new Set<string>();
    for (const item of value.items) {
      const key = `${item.productId}:${item.variantId ?? ''}`;
      if (seen.has(key)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['items'], message: 'Un produit apparaît deux fois : augmente plutôt sa quantité.' });
        break;
      }
      seen.add(key);
    }
    if (value.phone) {
      const phone = normalizePhone(value.phoneDialCode, value.phone);
      if (!phone.ok) context.addIssue({ code: z.ZodIssueCode.custom, path: ['phone'], message: phone.message });
    }
  })
  .transform((value) => {
    const phone = value.phone ? normalizePhone(value.phoneDialCode, value.phone) : null;
    const { phone: _typed, phoneDialCode: _dial, ...rest } = value;
    return { ...rest, phoneE164: phone && phone.ok ? phone.e164 : null };
  });

export type WalkInSaleInput = z.output<typeof walkInSaleSchema>;
/** Ce que le navigateur envoie. */
export type WalkInSaleBody = z.input<typeof walkInSaleSchema>;
