// Recherche du back-office : lecture du texte tapé dans la loupe (fonctions pures, testables sans base de données).

export const ADMIN_SEARCH_MAX_LENGTH = 80;

export interface AdminSearchQuery {
  /** Texte nettoyé (espaces compactés, borné). */
  text: string;
  /** Chiffres seuls (numéro de téléphone) : cherchés à partir de 3 chiffres. */
  digits: string | null;
  /** Montant en FCFA si le texte en est un (« 12 500 », « 12500 FCFA », « 12.500 F ») ; sinon null. */
  amount: number | null;
}

/** Nettoie le texte venu de l'adresse (/admin/recherche?q=…). */
export function cleanAdminQuery(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, ADMIN_SEARCH_MAX_LENGTH) : '';
}

export function parseAdminQuery(value: unknown): AdminSearchQuery {
  const text = cleanAdminQuery(value);
  const digits = text.replace(/\D/g, '');
  // Un montant : que des chiffres, séparateurs de milliers (espace, point, virgule) et l'unité facultative (F, FCFA, CFA).
  const money = /^\d[\d\s.,  ]*\s*(?:f\s?cfa|cfa|f)?$/i.test(text) ? Number(digits) : NaN;
  const amount = Number.isSafeInteger(money) && money >= 1 && money <= 2_000_000_000 ? money : null;
  return { text, digits: digits.length >= 3 ? digits : null, amount };
}
