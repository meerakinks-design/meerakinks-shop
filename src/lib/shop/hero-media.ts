// Média du héro de la landing : quel média afficher, et son état pour la vendeuse. Fonctions pures (aucune base ici).
// Les jours (début, fin) sont des jours calendaires à Abidjan, qui est à UTC+0 toute l'année : minuit UTC = minuit à Abidjan.
// La fin est INCLUSE : un média « jusqu'au 26 décembre » s'affiche encore toute la journée du 26.

export const HERO_MEDIA_KINDS = ['IMAGE', 'VIDEO'] as const;
export type HeroMediaKindValue = (typeof HERO_MEDIA_KINDS)[number];

/** L'affiche d'origine : elle reste là, rien ne la supprime ; elle s'affiche quand aucun média n'est en cours. */
export const DEFAULT_HERO_POSTER = { src: '/stage/hero2.webp', width: 1086, height: 1448 } as const;

export interface HeroMediaWindow {
  isActive: boolean;
  startsOn: Date | null;
  endsOn: Date | null;
}

const DAY_MS = 86_400_000;

export type HeroMediaStatus = 'live' | 'scheduled' | 'ended' | 'off';

export const HERO_STATUS_LABELS: Record<HeroMediaStatus, string> = {
  live: 'Affiché maintenant',
  scheduled: 'Programmé',
  ended: 'Terminé',
  off: 'Désactivé',
};

export function heroMediaStatus(media: HeroMediaWindow, now: Date): HeroMediaStatus {
  if (!media.isActive) return 'off';
  if (media.startsOn && now.getTime() < media.startsOn.getTime()) return 'scheduled';
  if (media.endsOn && now.getTime() >= media.endsOn.getTime() + DAY_MS) return 'ended';
  return 'live';
}

/** Le média à afficher : parmi ceux qui sont en cours, le plus récemment ajouté (l'événement le plus récent) ; null = l'affiche d'origine. */
export function pickHeroMedia<T extends HeroMediaWindow & { createdAt: Date }>(list: readonly T[], now: Date): T | null {
  const live = list.filter((media) => heroMediaStatus(media, now) === 'live');
  if (live.length === 0) return null;
  return [...live].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null;
}

/** « 2026-12-24 » → minuit UTC de ce jour ; vide → null ; date impossible (30 février…) → undefined. */
export function parseHeroDay(value: string | null | undefined): Date | null | undefined {
  if (value === null || value === undefined || value.trim() === '') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : undefined;
}

/** Une date → « 2026-12-24 » (pour le champ de saisie). */
export const toHeroDay = (date: Date | null): string => (date ? date.toISOString().slice(0, 10) : '');
