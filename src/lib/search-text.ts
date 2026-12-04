// Lecture du texte de recherche (boutique et back-office) : fonctions pures, sans base ni navigateur.
//
// « Meëra », « meera » et « MEERA » doivent se trouver : on compare des textes « pliés » (minuscules, sans accent, ponctuation
// remplacée par des espaces). Le texte tapé et le texte cherché passent par la même fonction, donc la comparaison est toujours équitable.

/** Nombre maximal de mots pris en compte dans une recherche : au-delà, le reste est ignoré (borne la requête envoyée à la base). */
export const SEARCH_MAX_TOKENS = 6;

/** Minuscules, sans accent (é, ë, ç… → e, e, c), « œ » → « oe », ponctuation et tirets → espace, espaces compactés. */
export function foldText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Les mots d'une recherche, pliés, sans doublon, dans l'ordre où ils ont été tapés. */
export function searchTokens(value: string, max: number = SEARCH_MAX_TOKENS): string[] {
  const seen = new Set<string>();
  for (const word of foldText(value).split(' ')) {
    if (word) seen.add(word);
    if (seen.size >= max) break;
  }
  return [...seen];
}

/** Les mots d'une recherche tels que tapés (accents conservés) : pour interroger la base, qui compare les majuscules mais pas les accents. */
export function rawTokens(value: string, max: number = SEARCH_MAX_TOKENS): string[] {
  const seen = new Map<string, string>();
  for (const word of value.replace(/\s+/g, ' ').trim().split(' ')) {
    const key = word.toLocaleLowerCase('fr');
    if (word && !seen.has(key)) seen.set(key, word);
    if (seen.size >= max) break;
  }
  return [...seen.values()];
}
