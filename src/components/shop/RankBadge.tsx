import { ordinal } from '@/lib/smash/format';

/** Médaille du podium : emoji Unicode (rendu Apple sur iPhone, police système ailleurs). Le rang reste annoncé en toutes lettres. */
export const PODIUM_MEDALS: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };
export const CROWN = '👑';

/** Le rang d'une marche du podium : médaille pour 1-3, numéro au-delà (le tableau garde ses numéros). */
export function RankBadge({ rank }: { rank: number }) {
  const medal = PODIUM_MEDALS[rank];
  return (
    <span className="smash-podium-rank" data-medal={medal ? 'true' : 'false'} role="img" aria-label={ordinal(rank)}>
      <span aria-hidden="true">{medal ?? rank}</span>
    </span>
  );
}

/** Couronne du n°1 : décorative (le rang est déjà dit ailleurs). */
export function Crown() {
  return (
    <span className="smash-crown" aria-hidden="true">
      {CROWN}
    </span>
  );
}
