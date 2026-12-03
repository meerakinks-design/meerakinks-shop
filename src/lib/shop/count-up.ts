/**
 * Calculs des chiffres clés animés de la section « guide » (compteurs 50+ et 99 %, itinéraire du globe).
 * Fonctions pures : le composant (TrustStats) ne fait qu'avancer un temps `t` de 0 à 1 au défilement ; tout le reste se calcule ici.
 */

export const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Départ vif, arrivée douce : le compteur ralentit en approchant du chiffre final. */
export const easeOutCubic = (t: number): number => 1 - (1 - clamp01(t)) ** 3;

/** Départ et arrivée doux : le tracé de l'itinéraire. */
export const easeInOutCubic = (t: number): number => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};

/** Valeur affichée du compteur au temps `t` : toujours un entier, de 0 à `target` (le chiffre final est atteint pour t = 1, jamais dépassé). */
export const countAt = (target: number, t: number): number => Math.round(target * easeOutCubic(t));

/** Part (0 à 1) de l'anneau de satisfaction remplie au temps `t`, pour un pourcentage `percent` visé. */
export const ringFill = (percent: number, t: number): number => clamp01((percent / 100) * easeOutCubic(t));

export interface Point {
  x: number;
  y: number;
}

/** Point d'une courbe de Bézier quadratique (départ, contrôle, arrivée) à la position `t` : le petit point qui voyage sur l'itinéraire. */
export const quadraticPoint = (from: Point, control: Point, to: Point, t: number): Point => {
  const x = clamp01(t);
  const a = (1 - x) ** 2;
  const b = 2 * (1 - x) * x;
  const c = x ** 2;
  return { x: a * from.x + b * control.x + c * to.x, y: a * from.y + b * control.y + c * to.y };
};
