// Boucle cinétique des retours clientes (section Témoignages, 7 déc. 2026) : fonctions pures, sans navigateur, donc testables telles quelles.
// Le composant (VoicesRegion) les appelle à chaque image ; il lit la position de la page, déjà lissée par Lenis (SmoothScroll), comme le logo du pied de page.
//
// Trois pistes (colonnes verticales sur ordinateur, lignes horizontales sur téléphone) :
//   piste 0 (gauche / haut) et piste 2 (droite / bas) vont dans un sens, la piste 1 (milieu) dans le sens inverse ;
//   le sens dépend du défilement de la page : vers le HAUT, les pistes 0 et 2 montent (ou vont vers la gauche) et la piste 1 descend (vers la droite) ;
//   vers le BAS, c'est l'inverse pour les trois. Un léger défilement continu les fait vivre même quand la page ne bouge pas, dans le dernier sens pris.

/** Sens du défilement de la page : 1 = vers le bas, -1 = vers le haut. */
export type ScrollDirection = 1 | -1;

/** Défilement continu au repos (px par seconde) : assez lent pour se lire, assez vif pour qu'on voie que ça vit. */
export const IDLE_SPEED = 34;
/** Part de la vitesse de la page (px/s) ajoutée à celle des pistes : la boucle accélère quand on défile vite. */
export const SCROLL_GAIN = 0.3;
/** Vitesse maximale d'une piste (px/s), même quand la page file très vite (ancre, fin de page). */
export const MAX_SPEED = 780;
/** Durée (s) de l'adoucissement : changer de sens ralentit, s'arrête, puis repart dans l'autre sens, sans à-coup. */
export const EASE_SECONDS = 0.35;
/** En dessous de ce déplacement (px par image), la page est considérée à l'arrêt : le sens mémorisé ne change pas. */
export const SCROLL_DEAD_ZONE = 0.5;

/**
 * Sens d'une piste : +1 = le contenu avance vers le haut (ou vers la gauche), -1 = vers le bas (ou vers la droite).
 * Page défilée vers le haut : pistes 0 et 2 = +1, piste 1 = -1. Page défilée vers le bas : l'inverse pour les trois.
 */
export function laneSign(lane: number, scroll: ScrollDirection): 1 | -1 {
  const whenScrollingUp = lane % 2 === 1 ? -1 : 1;
  return scroll === -1 ? whenScrollingUp : (-whenScrollingUp as 1 | -1);
}

/** Vitesse visée (px/s, signée) d'une piste : le défilement continu, plus une part de la vitesse de la page, bornée. */
export function targetSpeed(sign: 1 | -1, pageSpeed: number): number {
  return sign * Math.min(MAX_SPEED, IDLE_SPEED + SCROLL_GAIN * Math.abs(pageSpeed));
}

/** Rapproche `current` de `target` selon le temps écoulé (exponentielle : même résultat quel que soit le nombre d'images par seconde). */
export function approach(current: number, target: number, seconds: number, ease = EASE_SECONDS): number {
  if (seconds <= 0) return current;
  return current + (target - current) * (1 - Math.exp(-seconds / ease));
}

/** Ramène une position dans [0, length[ (valeurs négatives comprises) : c'est ce qui fait boucler la piste sans saut. */
export function wrap(position: number, length: number): number {
  if (!(length > 0)) return 0;
  return ((position % length) + length) % length;
}

/** Nombre de copies du contenu d'une piste pour que la fenêtre soit toujours remplie, dans les deux sens : au moins 2. */
export function copiesNeeded(windowSize: number, length: number): number {
  if (!(length > 0) || !(windowSize > 0)) return 2;
  return Math.max(2, Math.ceil(windowSize / length) + 1);
}

/** Répartit les retours sur trois pistes, un par un (0, 1, 2, 0, 1, 2…), en gardant l'ordre : les plus récents sont en haut (ou à gauche). */
export function splitLanes<T>(items: readonly T[], lanes = 3): T[][] {
  const result: T[][] = Array.from({ length: lanes }, () => []);
  items.forEach((item, index) => result[index % lanes]!.push(item));
  return result;
}
