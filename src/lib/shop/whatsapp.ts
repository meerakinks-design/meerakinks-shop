/** Numéro utilisable dans un lien wa.me : chiffres seulement, 8 à 15 (format international sans « + »). */
export function toWhatsappDigits(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith('email:')) return null; // client « e-mail » : pas de numéro, jamais de lien tiré des chiffres de l'adresse
  const digits = value.replace(/[^\d]/g, '');
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export function whatsappLink(number: string | null | undefined, message?: string): string | null {
  const digits = toWhatsappDigits(number);
  if (!digits) return null; // « À configurer » et autres valeurs provisoires : aucun lien
  return message ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : `https://wa.me/${digits}`;
}

/**
 * Remise de la commande par WhatsApp côté CLIENT : après le téléchargement du reçu, WhatsApp s'ouvrait tout seul avec le message déjà rédigé.
 * Désactivée le 5 décembre 2026 : c'est l'équipe qui contacte le client (numéro ou e-mail saisi dans la commande). Passer à `true` rétablit
 * l'ouverture automatique, le lien de secours « Ouvrir WhatsApp avec ma commande » et les textes qui l'annoncent.
 */
export const WHATSAPP_HANDOFF_ENABLED = false;
