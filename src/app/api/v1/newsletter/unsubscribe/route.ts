import { NEWSLETTER_TOKEN_RATE_LIMIT } from '@/lib/constants/newsletter';
import { newsletterTokenSchema } from '@/lib/validation/newsletter.schema';
import { hashIdentifier } from '@/server/auth/tokens';
import { HttpError, getClientIp, jsonOk, readJson, withApi } from '@/server/http';
import { unsubscribe } from '@/server/services/newsletter.service';
import { consumeRateLimit } from '@/server/services/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * Désinscription. Deux usages :
 *  - un clic dans Gmail ou Apple Mail (RFC 8058, en-têtes List-Unsubscribe et List-Unsubscribe-Post) : la messagerie envoie un POST sur
 *    l'adresse de l'en-tête, le jeton est dans l'adresse (`?token=`), le corps est un formulaire sans intérêt : on ne le lit pas ;
 *  - le bouton de la page /newsletter/desabonnement : le jeton est dans le corps JSON.
 * Pas de contrôle d'origine : une messagerie n'en envoie pas, et sans jeton valide la requête ne fait rien. Le jeton fait 256 bits.
 */
export const POST = withApi(async (request) => {
  const limit = await consumeRateLimit(`newsletter:token:${hashIdentifier(getClientIp(request))}`, NEWSLETTER_TOKEN_RATE_LIMIT.limit, NEWSLETTER_TOKEN_RATE_LIMIT.windowSeconds);
  if (!limit.allowed) throw new HttpError(429, 'RATE_LIMITED', 'Trop de tentatives. Réessayez plus tard.', { retryable: true, retryAfterSeconds: limit.retryAfterSeconds });
  const fromQuery = new URL(request.url).searchParams.get('token');
  const { token } = newsletterTokenSchema.parse(fromQuery ? { token: fromQuery } : await readJson(request));
  return jsonOk({ status: await unsubscribe(token) });
});
