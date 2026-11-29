// Petits utilitaires des retours clientes écrits (section Témoignages) : date lisible, initiales de l'avatar, couleur de l'avatar,
// tri. Fonctions pures : aucune dépendance au navigateur ni au serveur, donc testables telles quelles.
import type { FeedbackDateKind } from '@/content/retours';

/** Mois abrégés à la française, comme dans le document source (« 11 oct. 2026 »). Table fixe : le même texte au serveur et au navigateur. */
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'] as const;

/** « 11 oct. 2026 », « Avant le 18 oct. 2026 », « Au plus tard le 9 oct. 2026 ». */
export function formatFeedbackDate(iso: string, kind: FeedbackDateKind = 'on'): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) throw new Error(`Date de retour client invalide : ${iso}`);
  const [, year, month, day] = match;
  const monthName = MONTHS[Number(month) - 1];
  if (!monthName) throw new Error(`Mois invalide : ${iso}`);
  const base = `${Number(day)} ${monthName} ${year}`;
  if (kind === 'before') return `Avant le ${base}`;
  if (kind === 'latest') return `Au plus tard le ${base}`;
  return base;
}

/** Initiales de l'avatar : la première lettre de chacun des deux premiers mots (« Miss Doumbia » → « MD », « Inès » → « I »). */
export function initialsOf(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '');
  return letters.join('').toLocaleUpperCase('fr') || '?';
}

/** Couleurs d'avatar : uniquement des couleurs de la charte (le CSS leur associe un texte lisible). */
export const AVATAR_TONES = ['orange', 'peach', 'gold', 'brown'] as const;
export type AvatarTone = (typeof AVATAR_TONES)[number];

/** Couleur de l'avatar par rang dans la liste : deux voisines n'ont jamais la même couleur. */
export const avatarTone = (index: number): AvatarTone => AVATAR_TONES[((index % AVATAR_TONES.length) + AVATAR_TONES.length) % AVATAR_TONES.length]!;

/** Plus récent d'abord ; à date égale, l'ordre d'origine est conservé (tri stable). */
export function sortFeedback<T extends { date: string }>(list: readonly T[]): T[] {
  return list.map((item, index) => ({ item, index })).sort((a, b) => (a.item.date === b.item.date ? a.index - b.index : a.item.date < b.item.date ? 1 : -1)).map(({ item }) => item);
}
