import { SMASH_LEADERBOARD_CACHE, SMASH_RATE_LIMITS } from '@/lib/constants/smash-board';
import type { LeaderboardData } from '@/lib/smash/board-types';
import { jsonOk, withApi } from '@/server/http';
import { enforceLimit, ipKey } from '@/server/smash/guards';
import { getLeaderboard } from '@/server/services/smash.service';

export const dynamic = 'force-dynamic';

/** Le classement public (podium et suite) : pseudos, durées et scores seulement. Servi 30 s par le réseau de diffusion, puis rafraîchi. */
export const GET = withApi(async (request) => {
  await enforceLimit(ipKey('read', request), SMASH_RATE_LIMITS.read);
  const response = jsonOk<LeaderboardData>(await getLeaderboard());
  response.headers.set('Cache-Control', SMASH_LEADERBOARD_CACHE);
  return response;
});
