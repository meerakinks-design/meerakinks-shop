import { monitoringUsageSchema } from '@/lib/validation/monitoring.schema';
import { requireOwnerApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { recordManualUsage } from '@/server/services/monitoring.service';
import { sendMonitorAlertNow } from '@/server/services/notifications.service';

export const dynamic = 'force-dynamic';

/** Saisie d'une consommation Vercel lue dans son tableau de bord (quand l'API d'usage n'est pas disponible). Compte propriétaire seulement. */
export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  const admin = await requireOwnerApi();
  const input = monitoringUsageSchema.parse(await readJson(request));
  const result = await recordManualUsage(input, admin, { sendNow: true, sendAlertNow: sendMonitorAlertNow });
  return jsonOk({ metric: result.metric, level: result.level, alertsCreated: result.alertsCreated });
});
