import { NEWSLETTER_TEXT } from '@/content/newsletter';
import { NEWSLETTER_RATE_LIMITS } from '@/lib/constants/newsletter';
import { newsletterSubscribeSchema } from '@/lib/validation/newsletter.schema';
import { hashIdentifier } from '@/server/auth/tokens';
import { HttpError, assertSameOrigin, getClientIp, jsonOk, readJson, withApi } from '@/server/http';
import { logInfo } from '@/server/logger';
import { requestSubscription } from '@/server/services/newsletter.service';
import { consumeRateLimit } from '@/server/services/rate-limit';

export const dynamic = 'force-dynamic';

async function enforceRateLimit(key: string, rule: { limit: number; windowSeconds: number }): Promise<void> {
  const result = await consumeRateLimit(key, rule.limit, rule.windowSeconds);
  if (!result.allowed) {
    throw new HttpError(429, 'RATE_LIMITED', NEWSLETTER_TEXT.footer.rateLimited, { retryable: true, retryAfterSeconds: result.retryAfterSeconds });
  }
}

/** Champ piège : un humain ne le voit pas, un robot le remplit. */
function isHoneypotFilled(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) return false;
  const value = (body as { companyFax?: unknown }).companyFax;
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Inscription depuis le pied de page. Garde-fous dans l'ordre : origine, limite par visiteur, limite globale, taille et type du corps, champ
 * piège (faux succès, rien d'envoyé), validation, limite par adresse (3 par jour), puis demande d'inscription (double opt-in).
 * La réponse est IDENTIQUE que l'adresse soit déjà inscrite, en attente ou nouvelle : on ne révèle jamais qui est inscrit.
 */
export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  await enforceRateLimit(`newsletter:ip:${hashIdentifier(getClientIp(request))}`, NEWSLETTER_RATE_LIMITS.perIp);
  await enforceRateLimit('newsletter:global', NEWSLETTER_RATE_LIMITS.global);

  const body = await readJson(request);
  if (isHoneypotFilled(body)) {
    logInfo('newsletter.honeypot');
    return jsonOk({ sent: true }, 202);
  }

  const input = newsletterSubscribeSchema.parse(body);
  await enforceRateLimit(`newsletter:email:${hashIdentifier(input.email)}`, NEWSLETTER_RATE_LIMITS.perEmail);
  await requestSubscription(input.email, { source: 'FOOTER', sendConfirmation: true });
  return jsonOk({ sent: true }, 202);
});
