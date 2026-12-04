import { NEWSLETTER_TOKEN_RATE_LIMIT } from '@/lib/constants/newsletter';
import { newsletterTokenSchema } from '@/lib/validation/newsletter.schema';
import { hashIdentifier } from '@/server/auth/tokens';
import { HttpError, assertSameOrigin, getClientIp, jsonOk, readJson, withApi } from '@/server/http';
import { confirmSubscription } from '@/server/services/newsletter.service';
import { consumeRateLimit } from '@/server/services/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * Clic sur « Confirmer mon inscription » (page /newsletter/confirmation). Un BOUTON et non un simple lien : un scanner de liens d'une
 * messagerie ouvre les adresses des e-mails, il ne doit pas confirmer à la place de la personne.
 */
export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  const limit = await consumeRateLimit(`newsletter:token:${hashIdentifier(getClientIp(request))}`, NEWSLETTER_TOKEN_RATE_LIMIT.limit, NEWSLETTER_TOKEN_RATE_LIMIT.windowSeconds);
  if (!limit.allowed) throw new HttpError(429, 'RATE_LIMITED', 'Trop de tentatives. Réessayez plus tard.', { retryable: true, retryAfterSeconds: limit.retryAfterSeconds });
  const { token } = newsletterTokenSchema.parse(await readJson(request));
  return jsonOk({ status: await confirmSubscription(token) });
});
