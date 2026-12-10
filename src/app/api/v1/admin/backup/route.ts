import { BACKUP_MANUAL_RATE_LIMIT } from '@/lib/constants/backup';
import { requireOwnerApi } from '@/server/auth/guards';
import { assertSameOrigin, HttpError, jsonOk, withApi } from '@/server/http';
import { recordAudit } from '@/server/services/audit.service';
import { runBackup } from '@/server/services/backup.service';
import { consumeRateLimit } from '@/server/services/rate-limit';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Bouton « Sauvegarder maintenant » de /admin/infrastructure. Réservé au compte propriétaire. Trois essais par heure : chaque passage envoie un
 * e-mail avec jusqu'à 25 Mo de pièces jointes, on ne bombarde ni Resend ni la boîte de la vendeuse. La réponse ne contient que l'état et des compteurs.
 */
export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  const admin = await requireOwnerApi();
  const limit = await consumeRateLimit('backup:manual', BACKUP_MANUAL_RATE_LIMIT.limit, BACKUP_MANUAL_RATE_LIMIT.windowSeconds);
  if (!limit.allowed) {
    const minutes = Math.max(1, Math.ceil(limit.retryAfterSeconds / 60));
    throw new HttpError(429, 'RATE_LIMITED', `Trois sauvegardes à la main par heure au plus. Réessaie dans ${minutes} minute${minutes > 1 ? 's' : ''}.`, { retryable: true, retryAfterSeconds: limit.retryAfterSeconds });
  }
  const outcome = await runBackup({ trigger: 'MANUAL', adminUserId: admin.id });
  await recordAudit({ action: 'BACKUP_RUN', adminUserId: admin.id, details: { status: outcome.status, errorCode: outcome.errorCode, bytes: outcome.bytes, emailsSent: outcome.emailsSent } });
  return jsonOk({ status: outcome.status, errorCode: outcome.errorCode, bytes: outcome.bytes, emailsSent: outcome.emailsSent, recipients: outcome.recipients });
});
