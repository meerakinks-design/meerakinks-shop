import { SMASH_RATE_LIMITS } from '@/lib/constants/smash-board';
import type { SessionResponse } from '@/lib/smash/board-types';
import { assertSameOrigin, jsonOk, withApi } from '@/server/http';
import { enforceLimit, ipKey, playerKey, requirePlayer } from '@/server/smash/guards';
import { startSession } from '@/server/services/smash.service';

export const dynamic = 'force-dynamic';

/** Annonce le départ d'une partie : le serveur note l'heure, la durée annoncée à la fin devra tenir dedans. */
export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  const player = await requirePlayer(request);
  await enforceLimit(ipKey('session', request), SMASH_RATE_LIMITS.sessionIp);
  await enforceLimit(playerKey('session', player), SMASH_RATE_LIMITS.sessionPlayer);
  const response = jsonOk<SessionResponse>(await startSession(player), 201);
  response.headers.set('Cache-Control', 'no-store');
  return response;
});
