import type { SMASH_RATE_LIMITS } from '@/lib/constants/smash-board';
import { hashIdentifier } from '@/server/auth/tokens';
import { HttpError, getClientIp } from '@/server/http';
import { consumeRateLimit } from '@/server/services/rate-limit';
import { findPlayerByToken, type PlayerRecord } from '@/server/services/smash.service';
import { readPlayerToken } from './player-cookie';

// Garde-fous communs aux routes du classement : joueur reconnu par son cookie, limites de fréquence (clés brouillées : jamais d'adresse IP en clair).

type Rule = (typeof SMASH_RATE_LIMITS)[keyof typeof SMASH_RATE_LIMITS];

export const RATE_LIMITED_MESSAGE = 'Trop de demandes pour le moment. Réessayez dans quelques instants.';

export async function enforceLimit(key: string, rule: Rule): Promise<void> {
  const result = await consumeRateLimit(key, rule.limit, rule.windowSeconds);
  if (!result.allowed) throw new HttpError(429, 'RATE_LIMITED', RATE_LIMITED_MESSAGE, { retryable: true, retryAfterSeconds: result.retryAfterSeconds });
}

export const ipKey = (scope: string, request: Request) => `smash:${scope}:ip:${hashIdentifier(getClientIp(request))}`;
export const playerKey = (scope: string, player: PlayerRecord) => `smash:${scope}:player:${player.id}`;

/** Le joueur du cookie, ou null (aucun cookie, cookie invalide ou joueur supprimé). */
export async function currentPlayer(request: Request): Promise<PlayerRecord | null> {
  const token = readPlayerToken(request);
  return token ? findPlayerByToken(token) : null;
}

export async function requirePlayer(request: Request): Promise<PlayerRecord> {
  const player = await currentPlayer(request);
  if (!player) throw new HttpError(401, 'UNAUTHENTICATED', 'Choisissez un pseudo pour enregistrer vos parties.');
  return player;
}
