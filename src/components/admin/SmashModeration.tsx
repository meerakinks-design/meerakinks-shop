'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminApi } from '@/lib/admin-api';
import { formatDay } from '@/lib/admin-format';
import { spoken } from '@/lib/smash/format';

/** Un joueur du classement tel que la page le passe au navigateur (dates en texte). */
export interface SmashPlayerItem {
  id: string;
  pseudo: string;
  hidden: boolean;
  gamesCount: number;
  bestSeconds: number;
  bestScore: number;
  bestAt: string | null;
  lastSeenAt: string;
  rejectedCount: number;
}

/**
 * Écran « Classement du jeu » : la liste des joueurs avec leurs chiffres, de quoi masquer un tricheur (il joue toujours, sans figurer au classement)
 * ou supprimer un pseudo (demande d'effacement). Aucune donnée personnelle ici : un joueur n'a qu'un pseudo et des scores.
 */
export function SmashModeration({ items }: { items: SmashPlayerItem[] }) {
  return (
    <ul className="plain-list player-list">
      {items.map((item) => (
        <li key={item.id} className="card">
          <PlayerRow item={item} />
        </li>
      ))}
    </ul>
  );
}

function PlayerRow({ item }: { item: SmashPlayerItem }) {
  const router = useRouter();
  const [hidden, setHidden] = useState(item.hidden);
  const [isPending, setIsPending] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => setHidden(item.hidden), [item.hidden]);

  async function toggleHidden() {
    setIsPending(true);
    setProblem(null);
    const result = await adminApi.smash.setHidden(item.id, !hidden);
    setIsPending(false);
    if (!result.ok) {
      setProblem(result.error.message);
      return;
    }
    setHidden(!hidden);
    router.refresh();
  }

  async function remove() {
    setIsPending(true);
    setProblem(null);
    const result = await adminApi.smash.remove(item.id);
    setIsPending(false);
    setConfirmingDelete(false);
    if (!result.ok) {
      setProblem(result.error.message);
      return;
    }
    router.refresh();
  }

  const hasRecord = item.bestAt !== null;
  return (
    <div className="player-row">
      <div className="player-main">
        <div className="badge-row">
          <strong className="player-pseudo">{item.pseudo}</strong>
          {hidden && <span className="badge badge-warn">Masqué</span>}
          {item.rejectedCount > 0 && <span className="badge badge-outline">{item.rejectedCount} refusée{item.rejectedCount > 1 ? 's' : ''}</span>}
        </div>
        <p className="help-text">
          {hasRecord ? `Record : ${spoken(item.bestSeconds)}, ${item.bestScore} points` : 'Aucune partie enregistrée'}
          {' · '}
          {item.gamesCount} partie{item.gamesCount > 1 ? 's' : ''}
          {' · '}dernière visite le {formatDay(item.lastSeenAt)}
        </p>
      </div>
      <div className="player-actions">
        <button type="button" className="btn btn-quiet" onClick={toggleHidden} disabled={isPending} aria-pressed={hidden}>
          {hidden ? 'Réafficher' : 'Masquer'}
        </button>
        {!confirmingDelete ? (
          <button type="button" className="btn btn-quiet" onClick={() => setConfirmingDelete(true)} disabled={isPending}>
            Supprimer
          </button>
        ) : (
          <span className="confirm-delete" role="group" aria-label="Confirmer la suppression">
            <span>Supprimer {item.pseudo} et ses parties ?</span>
            <button type="button" className="btn btn-danger" onClick={remove} disabled={isPending}>
              Oui, supprimer
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setConfirmingDelete(false)}>
              Annuler
            </button>
          </span>
        )}
      </div>
      {problem && (
        <p className="field-error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
