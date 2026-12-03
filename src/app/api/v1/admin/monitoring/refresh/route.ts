import { MONITORING_REFRESH_WINDOW_SECONDS } from '@/lib/constants/service-limits';
import { requireOwnerApi } from '@/server/auth/guards';
import { assertSameOrigin, HttpError, jsonOk, withApi } from '@/server/http';
import { collectMonitoring } from '@/server/services/monitoring.service';
import { sendMonitorAlertNow } from '@/server/services/notifications.service';
import { consumeRateLimit } from '@/server/services/rate-limit';

export const dynamic = 'force-dynamic';
// Quatre fournisseurs interrogés en parallèle, chacun avec un délai de 10 s et une reprise : 30 s au pire.
export const maxDuration = 60;

/**
 * Bouton « Actualiser » de /admin/infrastructure : relance la collecte maintenant. Réservé au compte propriétaire (comme la page).
 * Une seule collecte par minute, tous comptes confondus : on ne bombarde jamais les fournisseurs.
 */
export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  const admin = await requireOwnerApi();
  const limit = await consumeRateLimit('monitoring:refresh', 1, MONITORING_REFRESH_WINDOW_SECONDS);
  if (!limit.allowed) {
    throw new HttpError(429, 'RATE_LIMITED', `Une actualisation vient d’avoir lieu. Réessaie dans ${limit.retryAfterSeconds} seconde${limit.retryAfterSeconds > 1 ? 's' : ''}.`, {
      retryable: true,
      retryAfterSeconds: limit.retryAfterSeconds,
    });
  }
  const summary = await collectMonitoring({ trigger: 'manual', adminUserId: admin.id, sendNow: true, sendAlertNow: sendMonitorAlertNow });
  return jsonOk({ collectedAt: summary.collectedAt.toISOString(), services: summary.services, alertsCreated: summary.alertsCreated });
});
