import { LANDING } from '@/content/landing';
import { SMASH_BOARD } from '@/lib/constants/smash-board';
import type { LeaderboardEntry, PlayerSummary } from '@/lib/smash/board-types';
import { spoken } from '@/lib/smash/format';
import { Crown, RankBadge } from './RankBadge';
import type { RankingState } from './useSmashBoard';

const text = LANDING.smash.board;

interface Props {
  ranking: RankingState;
  /** Le joueur de cet appareil : sa ligne est mise en valeur, et sa place est rappelée s'il est au-delà de la liste. */
  me: PlayerSummary | null;
  onRetry: () => void;
}

/** Le podium : les trois premiers. Dans le code, ordre 1-2-3 (lecteurs d'écran) ; à l'écran, le CSS place le 1er au centre. */
function Podium({ entries, mePseudo }: { entries: LeaderboardEntry[]; mePseudo: string | null }) {
  return (
    <ol className="smash-podium" aria-label={text.podium}>
      {entries.map((entry) => (
        <li key={entry.rank} className="smash-podium-place" data-place={entry.rank} data-me={entry.pseudo === mePseudo}>
          <RankBadge rank={entry.rank} />
          <strong className="smash-podium-pseudo">
            {entry.rank === 1 && <Crown />}
            {entry.pseudo}
          </strong>
          <span className="smash-podium-time">{spoken(entry.seconds)}</span>
          <span className="smash-podium-score">
            {entry.score} {text.score.toLowerCase()}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Classement et podium (affichage seul : les données et leurs états viennent du hook `useSmashBoard`). */
export function SmashLeaderboard({ ranking, me, onRetry }: Props) {
  if (ranking.status === 'loading' || ranking.status === 'idle') {
    return (
      <p className="smash-board-status" role="status">
        {text.loading}
      </p>
    );
  }
  if (ranking.status === 'error') {
    return (
      <div className="smash-board-status" role="alert">
        <p>{text.error}</p>
        <button type="button" className="btn smash-btn-ghost" onClick={onRetry}>
          {text.retry}
        </button>
      </div>
    );
  }
  if (ranking.entries.length === 0) return <p className="smash-board-status">{text.empty}</p>;

  const podium = ranking.entries.slice(0, SMASH_BOARD.podiumSize);
  const rest = ranking.entries.slice(SMASH_BOARD.podiumSize);
  const mePseudo = me?.pseudo ?? null;
  // Joueur classé au-delà de la liste affichée : on rappelle sa place sous le tableau.
  const beyond = me?.rank && me.rank > ranking.entries.length ? me : null;

  return (
    <div className="smash-ranking">
      <Podium entries={podium} mePseudo={mePseudo} />
      {(rest.length > 0 || beyond) && (
        <table className="smash-table">
          <caption className="visually-hidden">{text.others}</caption>
          <thead className="visually-hidden">
            <tr>
              <th scope="col">{text.rank}</th>
              <th scope="col">{text.player}</th>
              <th scope="col">{text.duration}</th>
              <th scope="col">{text.score}</th>
            </tr>
          </thead>
          <tbody>
            {rest.map((entry) => (
              <tr key={entry.rank} data-me={entry.pseudo === mePseudo}>
                <th scope="row">{entry.rank}</th>
                <td className="smash-table-pseudo">{entry.pseudo}</td>
                <td>{spoken(entry.seconds)}</td>
                <td>{entry.score}</td>
              </tr>
            ))}
            {beyond && (
              <tr data-me="true" data-beyond="true">
                <th scope="row">{beyond.rank}</th>
                <td className="smash-table-pseudo">
                  {beyond.pseudo} <span className="smash-table-you">({text.yourPlace.toLowerCase()})</span>
                </td>
                <td>{spoken(beyond.bestSeconds)}</td>
                <td>{beyond.bestScore}</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
      <p className="smash-ranking-total">
        {ranking.total} {ranking.total > 1 ? text.playersMany : text.playersOne}
      </p>
      <p className="smash-ranking-rule">{text.rule}</p>
    </div>
  );
}
