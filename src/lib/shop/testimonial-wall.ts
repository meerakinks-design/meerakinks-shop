// Mur de témoignages épinglé (ordinateur) : fonctions pures (répartition en colonnes, progression du défilement), testables sans navigateur.
// Les composants sont dans components/shop/TestimonialsPin.tsx.
import type { ClientFeedback } from '@/content/retours';
import { avatarTone, type AvatarTone } from '@/lib/shop/feedback';

/** Capture d'écran publiée dans le back-office (même forme que `TestimonialSlide`). */
export interface WallShot {
  id: string;
  url: string;
  alt: string;
}

export type WallItem =
  | { kind: 'voice'; key: string; entry: ClientFeedback; tone: AvatarTone }
  | { kind: 'shot'; key: string; shot: WallShot };

/** Colonnes du mur sur ordinateur. */
export const WALL_COLUMNS = 3;

/** Largeur d'une capture dans le mur (rem) : elle sert à estimer sa hauteur (cadre 9/16) et au CSS (`.tpin-shot`). */
export const WALL_SHOT_WIDTH_REM = 15;

/** Le mur reste épinglé au moins ce part de la hauteur de l'écran, même s'il y a peu à faire défiler. */
export const WALL_MIN_EXTRA_SHARE = 0.6;

/** Les retours écrits d'abord (déjà triés), puis les captures, dans l'ordre choisi dans le back-office : les futures captures s'ajoutent à la suite. */
export function buildWallItems(feedback: readonly ClientFeedback[], shots: readonly WallShot[]): WallItem[] {
  const voices: WallItem[] = feedback.map((entry, index) => ({ kind: 'voice', key: `v-${entry.name}-${entry.date}`, entry, tone: avatarTone(index) }));
  const pictures: WallItem[] = shots.map((shot) => ({ kind: 'shot', key: `s-${shot.id}`, shot }));
  return [...voices, ...pictures];
}

/** Hauteur estimée (rem) : sert seulement à équilibrer les colonnes (la vraie hauteur est mesurée dans le navigateur). */
export function estimateItemHeight(item: WallItem): number {
  if (item.kind === 'shot') return (WALL_SHOT_WIDTH_REM * 16) / 9;
  const bubbles = item.entry.messages.reduce((sum, message) => sum + Math.ceil(message.length / 34) * 1.45 + 1.4, 0);
  return 6 + bubbles;
}

/**
 * Répartit les éléments dans les colonnes : chacun va dans la colonne la moins haute (à égalité, la plus à gauche), l'ordre est conservé
 * dans chaque colonne. Les colonnes finissent à peu près à la même hauteur : elles arrivent en bas ensemble.
 */
export function distributeColumns(items: readonly WallItem[], columns: number = WALL_COLUMNS): WallItem[][] {
  const count = Math.max(1, Math.floor(columns));
  const result: WallItem[][] = Array.from({ length: count }, () => []);
  const heights = new Array<number>(count).fill(0);
  for (const item of items) {
    let target = 0;
    for (let column = 1; column < count; column += 1) if (heights[column]! < heights[target]!) target = column;
    result[target]!.push(item);
    heights[target]! += estimateItemHeight(item) + 1;
  }
  return result;
}

/** Distance de défilement pendant laquelle le mur reste épinglé : la plus longue course d'une colonne, au moins une part de l'écran. */
export function wallExtra(travels: readonly number[], viewportHeight: number): number {
  return Math.max(0, ...travels, viewportHeight * WALL_MIN_EXTRA_SHARE);
}

/** Avancement du mur (0 = au début, 1 = tout a défilé) d'après la distance déjà parcourue depuis le début de l'épinglage. */
export function wallProgress(scrolled: number, extra: number): number {
  if (!(extra > 0)) return 1;
  return Math.min(1, Math.max(0, scrolled / extra));
}
