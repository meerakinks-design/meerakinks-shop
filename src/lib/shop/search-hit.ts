// Contrat de la recherche de produits de la boutique (route /api/v1/search → loupe de l'en-tête).
// Types seulement, plus de quoi colorer les pastilles : ce fichier est lu par le navigateur, il reste donc minuscule.

export type SearchGammeKey = 'jaune' | 'orange' | 'marron';

export interface ProductSearchHit {
  /** Identifiant lisible : la fiche est /produit/<slug>. */
  slug: string;
  name: string;
  /** Sous-titre de l'étiquette (« Shampoing ambunu & shikakai »), s'il existe. */
  kind: string | null;
  price: number;
  salePrice: number | null;
  image: { url: string; alt: string } | null;
  /** Nom de la catégorie (« Nos soins »), si le produit en a une active. */
  category: string | null;
  /** Couleur du dossier produit (jaune = lavage et pousse, orange = hydratation, marron = nutrition). */
  gamme: { key: SearchGammeKey; label: string; need: string } | null;
  soldOut: boolean;
}

export interface ProductSearchResponse {
  /** Le texte cherché, nettoyé. */
  query: string;
  /** Nombre total de produits trouvés (la liste `hits` est bornée). */
  total: number;
  hits: ProductSearchHit[];
}

/** Variable CSS de la charte pour la pastille de chaque couleur (voir tokens.css). */
export const GAMME_DOT_COLOR: Readonly<Record<SearchGammeKey, string>> = {
  jaune: 'var(--color-gold-orange)',
  orange: 'var(--color-orange)',
  marron: 'var(--color-brown)',
};

/** Les trois couleurs proposées en raccourci quand la barre est vide. */
export const SEARCH_SHORTCUTS: ReadonlyArray<{ key: SearchGammeKey; label: string; need: string }> = [
  { key: 'jaune', label: 'Jaune', need: 'lavage et pousse' },
  { key: 'orange', label: 'Orange', need: 'hydratation' },
  { key: 'marron', label: 'Marron', need: 'nutrition' },
];
