import { FEEDBACK_TEXT } from '@/content/feedback';
import { FEEDBACK_ENABLED, FEEDBACK_RATE_LIMITS } from '@/lib/constants/feedback';
import { feedbackInputSchema } from '@/lib/validation/feedback.schema';
import { hashIdentifier } from '@/server/auth/tokens';
import { HttpError, assertSameOrigin, getClientIp, jsonOk, readJson, withApi } from '@/server/http';
import { logInfo } from '@/server/logger';
import { sendFeedbackAlertNow } from '@/server/services/notifications.service';
import { submitFeedback } from '@/server/services/feedback.service';
import { FEEDBACK_ALERT_DEDUPE_KEY } from '@/lib/constants/feedback';
import { consumeRateLimit } from '@/server/services/rate-limit';

export const dynamic = 'force-dynamic';

/** Champ piège : un humain ne le voit pas, un robot le remplit. */
function isHoneypotFilled(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) return false;
  const value = (body as { companyFax?: unknown }).companyFax;
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Retour d'une cliente (avis sur le site et le service). Garde-fous dans l'ordre : interrupteur, origine, limite par appareil (empreinte
 * de l'adresse, jamais l'adresse), taille du corps, champ piège (faux succès, rien d'enregistré), validation, enregistrement.
 * La réponse ne dit jamais si la référence de commande existait.
 */
export const POST = withApi(async (request) => {
  if (!FEEDBACK_ENABLED) throw new HttpError(503, 'SERVICE_UNAVAILABLE', FEEDBACK_TEXT.unavailable);
  assertSameOrigin(request);
  const limit = await consumeRateLimit(`feedback:ip:${hashIdentifier(getClientIp(request))}`, FEEDBACK_RATE_LIMITS.perIp.limit, FEEDBACK_RATE_LIMITS.perIp.windowSeconds);
  if (!limit.allowed) throw new HttpError(429, 'RATE_LIMITED', FEEDBACK_TEXT.rateLimited, { retryable: true, retryAfterSeconds: limit.retryAfterSeconds });

  const body = await readJson(request);
  if (isHoneypotFilled(body)) {
    logInfo('feedback.honeypot');
    return jsonOk({ saved: true }, 201);
  }

  const input = feedbackInputSchema.parse(body);
  const result = await submitFeedback(input);
  // Tentative immédiate de l'alerte ; si elle échoue, la tâche planifiée la reprendra.
  if (result.id) await sendFeedbackAlertNow(FEEDBACK_ALERT_DEDUPE_KEY(result.id));
  return jsonOk({ saved: true }, 201);
});
