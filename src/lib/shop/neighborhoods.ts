// Quartiers d'une commune : types et règles communes au formulaire (navigateur) et au serveur.

/** Valeur du choix « Autre » dans le sélecteur de quartier : le client saisit alors son quartier ou sa rue. */
export const OTHER_NEIGHBORHOOD = 'OTHER';

/** Longueur maximale d'une saisie « Autre » gardée en base comme quartier réutilisable (au-delà : adresse complète, pas un quartier). */
export const CUSTOMER_NEIGHBORHOOD_MAX_LENGTH = 60;

/** Quartier proposé dans le formulaire (actifs seulement, jamais une saisie non validée). */
export interface PublicNeighborhood {
  id: string;
  name: string;
}

/**
 * Clé de comparaison d'un nom de quartier : minuscules, sans accents, ponctuation et espaces multiples ramenés à un seul espace.
 * « Biétry », « biétry » et « BIETRY » donnent la même clé : pas de doublon en base.
 */
export function neighborhoodKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Une saisie « Autre » peut-elle être gardée comme quartier réutilisable ? Oui si elle est assez courte pour être un nom de quartier
 * ou de rue et si elle contient une lettre (pas seulement des chiffres, pas de numéro de téléphone).
 */
export function isKeepableNeighborhood(text: string): boolean {
  const clean = text.trim();
  if (clean.length < 3 || clean.length > CUSTOMER_NEIGHBORHOOD_MAX_LENGTH) return false;
  if (!/\p{L}/u.test(clean)) return false;
  return neighborhoodKey(clean).length >= 3;
}
