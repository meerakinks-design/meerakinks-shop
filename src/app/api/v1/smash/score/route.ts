import { SMASH_RATE_LIMITS } from '@/lib/constants/smash-board';
import type { ScoreResponse } from '@/lib/smash/board-types';
import { scoreInputSchema } from '@/lib/validation/smash.schema';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { enforceLimit, ipKey, playerKey, requirePlayer } from '@/server/smash/guards';
import { submitScore } from '@/server/services/smash.service';

export const dynamic = 'force-dynamic';

/**
 * Envoie le résultat d'une partie. Ordre des garde-fous : origine, joueur reconnu, limites par adresse puis par joueur, taille et forme du
 * corps, puis contrôle de plausibilité et enregistrement par le service. La réponse porte le record, le rang et le classement à jour.
 */
export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  const player = await requirePlayer(request);
  await enforceLimit(ipKey('score', request), SMASH_RATE_LIMITS.scoreIp);
  await enforceLimit(playerKey('score', player), SMASH_RATE_LIMITS.scorePlayer);
  const input = scoreInputSchema.parse(await readJson(request, 2_000));
  const response = jsonOk<ScoreResponse>(await submitScore(player, input));
  response.headers.set('Cache-Control', 'no-store');
  return response;
});
