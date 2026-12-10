import { type ZoneTypeValue } from '@/lib/constants/order';
import { computeTotal, computeUpfrontAmount } from '@/lib/shop/order-amounts';
import { OTHER_NEIGHBORHOOD } from '@/lib/shop/neighborhoods';
import { DEFAULT_DIAL_CODE } from '@/lib/shop/phone';
import { deliveryFeeFor } from '@/content/livraison';
import type { OrderPayload } from '@/lib/validation/order.schema';

// Logique pure du formulaire de commande (modal) : valeurs, charge utile, erreurs, estimation des montants.
// Rien ici ne touche au DOM : tout est testable sans navigateur.

export interface CheckoutValues {
  /** « Nom complet » : nom et prénom. */
  fullName: string;
  /** Indicatif du pays, TAPÉ librement par le client (chiffres seulement ; 225 par défaut). */
  dialCode: string;
  /** Numéro WhatsApp, OBLIGATOIRE : l'équipe s'en sert pour joindre le client en cas de souci avec sa commande. */
  phone: string;
  /** Adresse e-mail, OBLIGATOIRE : elle reçoit la confirmation de la commande puis un e-mail à chaque étape. */
  email: string;
  zoneType: ZoneTypeValue;
  deliveryZoneId: string;
  placeName: string;
  city: string;
  /** Quartier choisi dans la liste de la commune (identifiant), « OTHER » pour une saisie libre, vide tant que rien n'est choisi. */
  neighborhoodId: string;
  address: string;
  addressDetails: string;
  customerNote: string;
  /** Case « J'ai vérifié les informations de ma commande ». */
  infoConfirmed: boolean;
  /** Case « Je veux recevoir les offres par e-mail » : non précochée. */
  newsletterOptIn: boolean;
  /** Champ piège : doit rester vide. */
  companyFax: string;
}

/** Champs affichables, dans l'ordre de la page (sert à placer le focus sur le premier champ invalide). */
export const CHECKOUT_FIELDS = [
  'fullName',
  'phone',
  'email',
  'zoneType',
  'deliveryZoneId',
  'placeName',
  'city',
  'neighborhoodId',
  'address',
  'addressDetails',
  'customerNote',
  'infoConfirmed',
] as const;
export type CheckoutField = (typeof CHECKOUT_FIELDS)[number];
export type CheckoutErrors = Partial<Record<CheckoutField, string>>;

export const emptyCheckoutValues = (): CheckoutValues => ({
  fullName: '',
  dialCode: DEFAULT_DIAL_CODE,
  phone: '',
  email: '',
  zoneType: 'ABIDJAN',
  deliveryZoneId: '',
  placeName: '',
  city: '',
  neighborhoodId: '',
  address: '',
  addressDetails: '',
  customerNote: '',
  infoConfirmed: false,
  newsletterOptIn: false,
  companyFax: '',
});

const digitsOnly = (value: string): string => value.replace(/\D/g, '');
const normalized = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Champ piège rempli PAR LE NAVIGATEUR : le remplissage automatique (Chrome, Samsung, gestionnaires de mots de passe) recopie
 * parfois le téléphone, l'email ou le nom dans un champ invisible. Si le champ piège ne contient que la copie d'une valeur que le
 * client a lui-même saisie, c'est un faux positif : on le vide. Un vrai robot y met autre chose (ou rien de comparable) et reste
 * repéré. Sans cela, la commande d'un vrai client était prise pour celle d'un robot : faux reçu vide, rien d'enregistré.
 */
export function stripAutofilledTrap(values: CheckoutValues): CheckoutValues {
  const trap = values.companyFax.trim();
  if (trap === '') return values.companyFax === '' ? values : { ...values, companyFax: '' };
  const sameText = [values.fullName, values.email, values.address, values.addressDetails, values.placeName, values.city, values.customerNote]
    .map(normalized)
    .filter(Boolean);
  const trapDigits = digitsOnly(trap);
  const phoneForms = [digitsOnly(values.phone), digitsOnly(`${values.dialCode}${values.phone}`), digitsOnly(values.phone).replace(/^0+/, '')].filter((form) => form.length >= 6);
  const echoesText = sameText.includes(normalized(trap));
  const echoesPhone = trapDigits.length >= 6 && phoneForms.some((form) => trapDigits === form || trapDigits.endsWith(form) || form.endsWith(trapDigits));
  return echoesText || echoesPhone ? { ...values, companyFax: '' } : values;
}

/** Clé d'idempotence (RM-14) : un UUID quand le navigateur sait en fabriquer, sinon un identifiant aléatoire équivalent. */
export function createIdempotencyKey(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') return webCrypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export interface PayloadItem {
  productId: string;
  quantity: number;
}

/** Charge utile envoyée au serveur : identifiants et quantités, JAMAIS de prix ni de total (D-10). */
export function buildOrderPayload(values: CheckoutValues, items: readonly PayloadItem[], idempotencyKey: string): OrderPayload {
  return {
    idempotencyKey,
    items: items.map(({ productId, quantity }) => ({ productId, quantity })),
    fullName: values.fullName,
    phoneDialCode: values.dialCode,
    // Les DEUX coordonnées partent au serveur, telles quelles : un champ vide est refusé par le schéma, avec son propre message.
    phone: values.phone,
    email: values.email,
    zoneType: values.zoneType,
    deliveryZoneId: values.deliveryZoneId,
    placeName: values.placeName,
    city: values.city,
    neighborhoodId: values.neighborhoodId,
    // Un quartier de la liste est choisi : son nom devient l'adresse côté serveur, rien à envoyer ici.
    address: values.neighborhoodId !== '' && values.neighborhoodId !== OTHER_NEIGHBORHOOD ? '' : values.address,
    addressDetails: values.addressDetails,
    customerNote: values.customerNote,
    infoConfirmed: values.infoConfirmed,
    // La case « offres par e-mail » n'a de sens qu'avec une adresse : sans adresse, on ne l'envoie pas cochée.
    newsletterOptIn: values.newsletterOptIn && values.email.trim() !== '',
    companyFax: values.companyFax,
  };
}

/**
 * Erreurs de zod (navigateur) ou du serveur → un message par champ. Ce qui ne correspond à aucun champ du formulaire
 * (panier, clé de commande) devient un message général.
 */
export function toFieldErrors(fields: Record<string, string[] | undefined> | undefined): { errors: CheckoutErrors; general: string | null } {
  const errors: CheckoutErrors = {};
  let general: string | null = null;
  for (const [name, messages] of Object.entries(fields ?? {})) {
    const message = messages?.[0];
    if (!message) continue;
    if ((CHECKOUT_FIELDS as readonly string[]).includes(name)) errors[name as CheckoutField] = message;
    else general ??= message;
  }
  return { errors, general };
}

export function firstInvalidField(errors: CheckoutErrors): CheckoutField | null {
  return CHECKOUT_FIELDS.find((field) => errors[field] !== undefined) ?? null;
}

/**
 * Identifiant du contrôle à qui donner le focus. La destination est une liste OU un champ libre selon la zone :
 * dans les deux cas, c'est le même identifiant.
 */
export function controlIdFor(prefix: string, field: CheckoutField): string {
  // Le quartier choisi dans la liste et la saisie libre partagent l'identifiant « adresse » : l'erreur place le focus sur celui qui est affiché.
  const name = field === 'deliveryZoneId' || field === 'placeName' ? 'destination' : field === 'neighborhoodId' ? 'address' : field;
  return `${prefix}-${name}`;
}

export interface CheckoutAmounts {
  deliveryFee: number | null;
  total: number | null;
  upfrontAmount: number | null;
  /** Poids estimé du colis (grammes), seulement pour l'international (annonce de la fourchette) ; null sinon ou si inconnu. */
  parcelWeightGrams?: number | null;
}

/**
 * Montants affichés avant l'envoi. Les frais viennent de la zone choisie (content/livraison.ts ; minimum « à partir de » à Abidjan) : le total et le montant à régler
 * se mettent donc à jour dès que le client change de zone. À l'INTERNATIONAL (8 déc. 2026), les frais, le total et le montant à régler sont « à confirmer » (null) :
 * seule la fourchette indicative, selon le poids du colis, est annoncée. Le serveur recalcule tout de son côté (D-10).
 */
export function estimateCheckoutAmounts(input: {
  subtotal: number;
  zoneType: ZoneTypeValue;
  depositAmount: number;
  /** Poids estimé du colis du devis (grammes) ; ignoré hors international. */
  parcelWeightGrams?: number | null;
}): CheckoutAmounts {
  const international = input.zoneType === 'INTERNATIONAL';
  const deliveryFee = international ? null : deliveryFeeFor(input.zoneType);
  const total = computeTotal(input.subtotal, deliveryFee);
  return {
    deliveryFee,
    total,
    upfrontAmount: computeUpfrontAmount(input.zoneType, { depositAmount: input.depositAmount, subtotal: input.subtotal, total }),
    parcelWeightGrams: international ? (input.parcelWeightGrams ?? null) : null,
  };
}
