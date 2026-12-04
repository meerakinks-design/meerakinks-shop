import { SMASH_RATE_LIMITS } from '@/lib/constants/smash-board';
import type { PlayerResponse } from '@/lib/smash/board-types';
import { pseudoInputSchema } from '@/lib/validation/smash.schema';
import { HttpError, assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { isSecureRequest, readPlayerToken, serializePlayerCookie, serializePlayerCookieDeletion } from '@/server/smash/player-cookie';
import { currentPlayer, enforceLimit, ipKey, playerKey, requirePlayer } from '@/server/smash/guards';
import { deletePlayer, registerPlayer, renamePlayer, summarizePlayer } from '@/server/services/smash.service';

export const dynamic = 'force-dynamic';

const noStore = (response: Response): Response => {
  response.headers.set('Cache-Control', 'no-store');
  return response;
};

/** Le joueur de cet appareil (pseudo, record, rang), ou `player: null` s'il n'en a pas. Jamais d'erreur : « pas de joueur » est une réponse normale. */
export const GET = withApi(async (request) => {
  await enforceLimit(ipKey('player-read', request), SMASH_RATE_LIMITS.read);
  const player = await currentPlayer(request);
  const response = noStore(jsonOk<PlayerResponse>({ player: player ? await summarizePlayer(player) : null }));
  // Un cookie qui ne correspond plus à personne (joueur supprimé, purge) est effacé : le navigateur ne le renverra plus.
  if (!player && readPlayerToken(request)) response.headers.append('Set-Cookie', serializePlayerCookieDeletion({ secure: isSecureRequest(request) }));
  return response;
});

/** Choisit un pseudo : crée le joueur et pose le cookie d'identité. Un appareil qui a déjà un joueur doit le renommer (PATCH), pas en créer un second. */
export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  await enforceLimit(ipKey('register', request), SMASH_RATE_LIMITS.register);
  if (await currentPlayer(request)) throw new HttpError(409, 'CONFLICT', 'Vous avez déjà un pseudo sur cet appareil.');
  const input = pseudoInputSchema.parse(await readJson(request));
  const { player, token } = await registerPlayer(input);
  const response = noStore(jsonOk<PlayerResponse>({ player }, 201));
  response.headers.append('Set-Cookie', serializePlayerCookie(token, { secure: isSecureRequest(request) }));
  return response;
});

/** Change de pseudo (les records restent attachés au joueur). */
export const PATCH = withApi(async (request) => {
  assertSameOrigin(request);
  const player = await requirePlayer(request);
  await enforceLimit(playerKey('account', player), SMASH_RATE_LIMITS.account);
  const input = pseudoInputSchema.parse(await readJson(request));
  return noStore(jsonOk<PlayerResponse>({ player: await renamePlayer(player, input) }));
});

/** Efface le joueur et toutes ses parties (droit à l'effacement), puis le cookie. */
export const DELETE = withApi(async (request) => {
  assertSameOrigin(request);
  const player = await requirePlayer(request);
  await enforceLimit(playerKey('account', player), SMASH_RATE_LIMITS.account);
  await deletePlayer(player);
  const response = noStore(jsonOk<PlayerResponse>({ player: null }));
  response.headers.append('Set-Cookie', serializePlayerCookieDeletion({ secure: isSecureRequest(request) }));
  return response;
});
