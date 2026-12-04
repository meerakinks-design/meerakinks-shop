// Mise en forme des durées et des rangs du mini-jeu (partagée par l'écran de fin, le classement et les lecteurs d'écran).

/** « 47 s », « 1 min 12 s » : une durée en secondes entières. */
export function spoken(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (minutes === 0) return `${rest} s`;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

/** « 1er », « 2e », « 3e »… (le rang d'un joueur ; « 1er » est neutre, il ne se met ni au masculin ni au féminin). */
export function ordinal(rank: number): string {
  return rank === 1 ? '1er' : `${rank}e`;
}
