// Ressort du « gooey » (pastille qui se déploie) : même mécanique que ContactMorphButton du projet rabbit-shop
// (ressort piloté image par image : la vitesse tire vers la cible, le frottement l'amortit, d'où le petit rebond « gélatine »).
// Fonction pure : l'animation (requestAnimationFrame) vit dans components/shop/useSpringVar.ts.

export const SPRING_STIFFNESS = 0.18;
export const SPRING_FRICTION = 0.65;

export interface SpringState {
  value: number;
  velocity: number;
}

/** Une image d'animation : renvoie le nouvel état, sans modifier l'ancien. */
export function stepSpring(state: SpringState, target: number): SpringState {
  const velocity = (state.velocity + (target - state.value) * SPRING_STIFFNESS) * SPRING_FRICTION;
  return { value: state.value + velocity, velocity };
}

/** Vrai quand le ressort est arrivé (position et vitesse quasi nulles) : la boucle peut s'arrêter. */
export function isSpringSettled(state: SpringState, target: number, epsilon = 0.002): boolean {
  return Math.abs(target - state.value) < epsilon && Math.abs(state.velocity) < epsilon;
}
