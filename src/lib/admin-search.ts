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

/** Une ligne de la liste qui s'ouvre sous la loupe du back-office (texte déjà prêt, lien vers la commande, le client ou le produit). */
export interface AdminLiveHit {
  id: string;
  href: string;
  title: string;
  subtitle: string;
  /** Montant, ou nombre de commandes. */
  meta: string | null;
  /** Statuts d'une commande (« En attente · Acompte attendu »). */
  badge: string | null;
}

export interface AdminLiveGroup {
  key: 'orders' | 'customers' | 'products';
  title: string;
  /** Nombre total de résultats (la liste `hits` est courte). */
  total: number;
  hits: AdminLiveHit[];
  /** Page qui montre tous les résultats de ce groupe (liste des commandes, des clients) ; null s'il n'y en a pas. */
  moreHref: string | null;
}

export interface AdminLiveResult {
  query: string;
  /** Page « Recherche » complète : tous les groupes, plus de lignes. */
  allHref: string;
  groups: AdminLiveGroup[];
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
