import { deleteJson, getJson, patchJson, postJson } from '@/lib/api-client';
import { SMASH_API, SMASH_STORAGE_KEY } from '@/lib/constants/smash-board';
import type { LeaderboardData, PlayerResponse, ScoreResponse, SessionResponse } from './board-types';
import type { SmashResult } from './game';

// Les appels du navigateur vers l'API du classement (jamais de fetch() dans un composant : tout passe par `lib/api-client.ts`).
// Type seulement : ce fichier n'importe PAS le code du jeu (chargé à la demande), seulement la forme de son résultat.

export const boardApi = {
  player: () => getJson<PlayerResponse>(SMASH_API.player, { timeoutMs: 10_000 }),
  register: (pseudo: string) => postJson<PlayerResponse>(SMASH_API.player, { pseudo }, { timeoutMs: 12_000 }),
  rename: (pseudo: string) => patchJson<PlayerResponse>(SMASH_API.player, { pseudo }, { timeoutMs: 12_000 }),
  remove: () => deleteJson<PlayerResponse>(SMASH_API.player, { timeoutMs: 12_000 }),
  /** Annonce le départ d'une partie. Appelé SANS attendre : le jeu ne patiente jamais pour le réseau. */
  startSession: () => postJson<SessionResponse>(SMASH_API.session, {}, { timeoutMs: 12_000 }),
  submit: (sessionId: string, result: SmashResult) => postJson<ScoreResponse>(SMASH_API.score, { sessionId, ...result }, { timeoutMs: 15_000 }),
  leaderboard: () => getJson<LeaderboardData>(SMASH_API.leaderboard, { timeoutMs: 12_000 }),
};

// Pseudo mémorisé dans le navigateur : un simple repère (« cet appareil a un joueur »), sans secret. L'identité elle-même est le cookie
// HttpOnly posé par le serveur. Si le stockage est bloqué (navigation privée), le jeu fonctionne : on redemande seulement à la visite suivante.

export function readPseudoHint(): string | null {
  try {
    return window.localStorage.getItem(SMASH_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function writePseudoHint(pseudo: string): void {
  try {
    window.localStorage.setItem(SMASH_STORAGE_KEY, pseudo);
  } catch {
    /* stockage indisponible : sans conséquence */
  }
}

export function clearPseudoHint(): void {
  try {
    window.localStorage.removeItem(SMASH_STORAGE_KEY);
  } catch {
    /* stockage indisponible : sans conséquence */
  }
}
