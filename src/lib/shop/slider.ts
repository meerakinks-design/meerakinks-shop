// Calcul du défilement du slide des témoignages (fonction pure : testable sans navigateur).

export interface SliderMetrics {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
  /** Largeur d'une diapositive, espace entre deux diapositives compris. */
  step: number;
}

/** Tolérance (px) : les navigateurs arrondissent scrollLeft, on ne rate donc jamais la fin ni le début. */
const EDGE_TOLERANCE = 4;

/**
 * Position de défilement après un clic sur « suivant » (direction 1) ou « précédent » (-1). Une diapositive à la fois ;
 * au bout, « suivant » revient au début et, au début, « précédent » saute à la fin : le slide boucle, aucun bouton n'est jamais bloqué.
 */
export function slideTarget(metrics: SliderMetrics, direction: 1 | -1): number {
  const max = Math.max(metrics.scrollWidth - metrics.clientWidth, 0);
  if (direction === 1) return metrics.scrollLeft >= max - EDGE_TOLERANCE ? 0 : Math.min(metrics.scrollLeft + metrics.step, max);
  return metrics.scrollLeft <= EDGE_TOLERANCE ? max : Math.max(metrics.scrollLeft - metrics.step, 0);
}

/** Tout tient dans la largeur : rien à faire défiler, donc ni flèches ni lecture automatique. */
export const fitsWithoutScrolling = (metrics: Pick<SliderMetrics, 'clientWidth' | 'scrollWidth'>): boolean => metrics.scrollWidth <= metrics.clientWidth + EDGE_TOLERANCE;

/** Délai de la lecture automatique, et temps de pause laissé à la visiteuse après un geste de sa part. */
export const AUTOPLAY_INTERVAL_MS = 4000;
export const INTERACTION_HOLD_MS = 9000;
