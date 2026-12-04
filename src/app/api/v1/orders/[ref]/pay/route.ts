import { ONLINE_PAYMENT_RATE_LIMITS } from '@/lib/constants/saspay';
import { hashIdentifier } from '@/server/auth/tokens';
import { HttpError, assertSameOrigin, getClientIp, jsonOk, withApi } from '@/server/http';
import { getOnlinePaymentState, startOnlinePayment } from '@/server/services/online-payments.service';
import { consumeRateLimit } from '@/server/services/rate-limit';

export const dynamic = 'force-dynamic';

type Context = { params: { ref: string } };

async function enforceRateLimit(key: string, rule: { limit: number; windowSeconds: number }): Promise<void> {
  const result = await consumeRateLimit(key, rule.limit, rule.windowSeconds);
  if (!result.allowed) {
    throw new HttpError(429, 'RATE_LIMITED', 'Trop de tentatives. Réessayez dans quelques minutes.', { retryable: true, retryAfterSeconds: result.retryAfterSeconds });
  }
}

const referenceOf = (context: Context): string => decodeURIComponent(context.params.ref).trim().toUpperCase();

/**
 * Ce qu'on peut payer en ligne pour cette commande, et ce qui est déjà enregistré. Sert à la page de confirmation (et à son rafraîchissement
 * après le retour du prestataire). « Reçu » ne vient jamais d'une redirection : seulement d'un paiement vérifié et inscrit au registre.
 */
export const GET = withApi(async (request, context: Context) => {
  await enforceRateLimit(`onlinepay:status:ip:${hashIdentifier(getClientIp(request))}`, ONLINE_PAYMENT_RATE_LIMITS.statusPerIp);
  return jsonOk(await getOnlinePaymentState(referenceOf(context)));
});

/**
 * Ouvre (ou reprend) la session de paiement hébergée de cette commande et renvoie son lien. Le montant est recalculé par le serveur :
 * le navigateur n'envoie rien d'autre que la référence, qui est dans l'adresse.
 */
export const POST = withApi(async (request, context: Context) => {
  assertSameOrigin(request);
  const reference = referenceOf(context);
  await enforceRateLimit(`onlinepay:start:ip:${hashIdentifier(getClientIp(request))}`, ONLINE_PAYMENT_RATE_LIMITS.startPerIp);
  await enforceRateLimit(`onlinepay:start:order:${hashIdentifier(reference)}`, ONLINE_PAYMENT_RATE_LIMITS.startPerOrder);
  return jsonOk(await startOnlinePayment(reference));
});
