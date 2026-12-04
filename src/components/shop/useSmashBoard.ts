'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiError, ApiResult } from '@/lib/api-result';
import { boardApi, clearPseudoHint, readPseudoHint, writePseudoHint } from '@/lib/smash/board-client';
import type { LeaderboardEntry, PlayerSummary, SessionResponse } from '@/lib/smash/board-types';
import type { SmashResult } from '@/lib/smash/game';
import { checkPseudo } from '@/lib/smash/pseudo';
import { LANDING } from '@/content/landing';

// Tout ce que le mini-jeu fait avec le classement : joueur de l'appareil, partie annoncée au serveur, résultat envoyé, classement affiché.
// Principe : le JEU ne dépend jamais du réseau. Départ de partie annoncé sans attendre ; si le réseau ou le serveur échoue, la partie se joue
// normalement et l'écran de fin le dit, avec « Réessayer » quand cela peut aboutir.

const text = LANDING.smash.board;

export type Panel = 'none' | 'pseudo' | 'ranking';
export type PseudoMode = 'create' | 'rename';

export interface RankingState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  entries: LeaderboardEntry[];
  total: number;
}

export type SaveState =
  | { status: 'none' }
  | { status: 'saving' }
  | { status: 'saved'; isRecord: boolean; player: PlayerSummary; total: number }
  | { status: 'failed'; message: string; canRetry: boolean }
  | { status: 'guest' };

const EMPTY_RANKING: RankingState = { status: 'idle', entries: [], total: 0 };

/** Message de l'écran de fin selon l'erreur reçue (jamais de détail technique). */
function failureFor(error: ApiError): { message: string; canRetry: boolean } {
  switch (error.code) {
    case 'UNAUTHENTICATED':
      return { message: text.lost, canRetry: false };
    case 'VALIDATION_ERROR':
    case 'NOT_FOUND':
      return { message: text.refused, canRetry: false };
    case 'RATE_LIMITED':
      return { message: text.rateLimited, canRetry: true };
    default:
      return { message: text.saveFailed, canRetry: error.retryable };
  }
}

export function useSmashBoard() {
  const [player, setPlayer] = useState<PlayerSummary | null>(null);
  const [guest, setGuest] = useState(false);
  const [panel, setPanel] = useState<Panel>('none');
  // Panneau d'où l'on est venu demander un pseudo : « Annuler » y revient (le classement ne se ferme pas d'un coup).
  const panelRef = useRef<Panel>('none');
  panelRef.current = panel;
  const cameFromRankingRef = useRef(false);
  const [pseudoMode, setPseudoMode] = useState<PseudoMode>('create');
  const [pseudoBusy, setPseudoBusy] = useState(false);
  const [pseudoError, setPseudoError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [ranking, setRanking] = useState<RankingState>(EMPTY_RANKING);
  const [save, setSave] = useState<SaveState>({ status: 'none' });

  const playerRef = useRef<PlayerSummary | null>(null);
  const checkedRef = useRef(false);
  const checkingRef = useRef<Promise<PlayerSummary | null> | null>(null);
  const sessionRef = useRef<Promise<ApiResult<SessionResponse>> | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const resultRef = useRef<SmashResult | null>(null);

  const adopt = useCallback((next: PlayerSummary | null) => {
    playerRef.current = next;
    setPlayer(next);
    if (next) writePseudoHint(next.pseudo);
    else clearPseudoHint();
  }, []);

  /** Le joueur de cet appareil, demandé au serveur une seule fois (le cookie est HttpOnly : seul le serveur sait). Jamais d'exception. */
  const ensureIdentity = useCallback((): Promise<PlayerSummary | null> => {
    if (playerRef.current) return Promise.resolve(playerRef.current);
    if (checkedRef.current) return Promise.resolve(null);
    if (!checkingRef.current) {
      checkingRef.current = boardApi
        .player()
        .then((result) => {
          // Réseau coupé : on ne sait pas, on ne conclut pas « pas de joueur » (la prochaine tentative redemandera).
          if (!result.ok) return null;
          checkedRef.current = true;
          adopt(result.data.player);
          return result.data.player;
        })
        .finally(() => {
          checkingRef.current = null;
        });
    }
    return checkingRef.current;
  }, [adopt]);

  // Un appareil qui a déjà un pseudo le retrouve dès l'affichage du bloc (un seul appel, seulement s'il y en a un).
  useEffect(() => {
    if (readPseudoHint()) void ensureIdentity();
  }, [ensureIdentity]);

  const loadRanking = useCallback(async () => {
    setRanking((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'loading' }));
    const result = await boardApi.leaderboard();
    if (result.ok) setRanking({ status: 'ready', entries: result.data.entries, total: result.data.total });
    else setRanking((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'error' }));
  }, []);

  const openRanking = useCallback(() => {
    setNotice('');
    setPanel('ranking');
    void ensureIdentity();
    void loadRanking();
  }, [ensureIdentity, loadRanking]);

  const askPseudo = useCallback((mode: PseudoMode = 'create') => {
    setNotice('');
    setPseudoError(null);
    setPseudoMode(mode);
    cameFromRankingRef.current = panelRef.current === 'ranking';
    setPanel('pseudo');
  }, []);

  /** « Annuler » sur le formulaire de pseudo : retour au classement s'il en venait, sinon fermeture. */
  const cancelPseudo = useCallback(() => {
    setPseudoError(null);
    setPanel(cameFromRankingRef.current ? 'ranking' : 'none');
    cameFromRankingRef.current = false;
  }, []);

  const closePanel = useCallback(() => {
    setPanel('none');
    setPseudoError(null);
  }, []);

  /** Enregistre (ou change) le pseudo. Renvoie true si le joueur est prêt. Contrôle d'abord les règles (même code que le serveur), puis l'unicité côté serveur. */
  const submitPseudo = useCallback(
    async (value: string): Promise<boolean> => {
      const check = checkPseudo(value);
      if (!check.ok) {
        setPseudoError(check.message);
        return false;
      }
      setPseudoBusy(true);
      setPseudoError(null);
      const creating = pseudoMode === 'create' || !playerRef.current;
      const result = await (creating ? boardApi.register(check.pseudo) : boardApi.rename(check.pseudo));
      setPseudoBusy(false);
      if (result.ok && result.data.player) {
        checkedRef.current = true;
        adopt(result.data.player);
        setGuest(false);
        setPanel('none');
        setNotice(text.pseudoSaved);
        return true;
      }
      if (!result.ok && result.error.code === 'CONFLICT' && !result.error.fields) {
        // Cet appareil a déjà un joueur (le repère local avait disparu) : on le retrouve plutôt que d'en refuser l'accès.
        checkedRef.current = false;
        const existing = await ensureIdentity();
        if (existing) {
          setGuest(false);
          setPanel('none');
          return true;
        }
      }
      setPseudoError(result.ok ? text.pseudoFailed : (result.error.fields?.pseudo?.[0] ?? result.error.message));
      return false;
    },
    [adopt, ensureIdentity, pseudoMode],
  );

  /** Efface le joueur et ses parties (droit à l'effacement). */
  const removePlayer = useCallback(async (): Promise<boolean> => {
    const result = await boardApi.remove();
    if (!result.ok) {
      setNotice(result.error.message);
      return false;
    }
    adopt(null);
    checkedRef.current = true;
    sessionRef.current = null;
    sessionIdRef.current = null;
    setSave({ status: 'none' });
    setPanel('none');
    setNotice(text.deleteDone);
    void loadRanking();
    return true;
  }, [adopt, loadRanking]);

  const playAsGuest = useCallback(() => {
    setGuest(true);
    setPanel('none');
    setPseudoError(null);
  }, []);

  /** Départ de partie (appelé par le jeu) : annonce la partie au serveur SANS attendre la réponse. */
  const beginGame = useCallback(() => {
    resultRef.current = null;
    sessionIdRef.current = null;
    setSave({ status: 'none' });
    sessionRef.current = playerRef.current ? boardApi.startSession() : null;
  }, []);

  const submit = useCallback(async () => {
    const result = resultRef.current;
    if (!result) return;
    if (!playerRef.current) {
      setSave({ status: 'guest' });
      return;
    }
    setSave({ status: 'saving' });
    let sessionId = sessionIdRef.current;
    if (!sessionId) {
      const pending = sessionRef.current;
      const session = pending ? await pending : null;
      if (!session || !session.ok) {
        // Sans départ enregistré, la durée ne peut pas être contrôlée : « Réessayer » ne changerait rien (sauf si le joueur n'est plus reconnu).
        const lost = session !== null && !session.ok && session.error.code === 'UNAUTHENTICATED';
        if (lost) adopt(null);
        setSave({ status: 'failed', message: lost ? text.lost : text.saveFailedStart, canRetry: false });
        return;
      }
      sessionId = session.data.sessionId;
      sessionIdRef.current = sessionId;
    }
    const response = await boardApi.submit(sessionId, result);
    if (response.ok) {
      adopt(response.data.player);
      setRanking({ status: 'ready', entries: response.data.entries, total: response.data.total });
      setSave({ status: 'saved', isRecord: response.data.isRecord, player: response.data.player, total: response.data.total });
      return;
    }
    if (response.error.code === 'UNAUTHENTICATED') adopt(null);
    setSave({ status: 'failed', ...failureFor(response.error) });
  }, [adopt]);

  /** Fin de partie (appelé par le jeu). */
  const finishGame = useCallback(
    (result: SmashResult) => {
      resultRef.current = result;
      void submit();
    },
    [submit],
  );

  return {
    player,
    guest,
    panel,
    pseudoMode,
    pseudoBusy,
    pseudoError,
    notice,
    ranking,
    save,
    ensureIdentity,
    openRanking,
    loadRanking,
    askPseudo,
    cancelPseudo,
    closePanel,
    submitPseudo,
    removePlayer,
    playAsGuest,
    beginGame,
    finishGame,
    retry: submit,
  };
}

export type SmashBoard = ReturnType<typeof useSmashBoard>;
