import { assertCronAuthorized } from '@/server/auth/cron';
import { jsonOk, withApi } from '@/server/http';
import { runDailyJob } from '@/server/services/daily-job.service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Tâche quotidienne UNIQUE (Vercel Cron, GET, avec le secret) : collecte du monitoring, envoi des e-mails en attente, puis
 * rétention des données. Une étape en échec n'empêche pas les suivantes ; la réponse dit l'état de chacune.
 * Lancement à la main : curl -H "Authorization: Bearer $CRON_SECRET" https://<site>/api/cron/daily
 * Les routes /api/cron/send-emails et /api/cron/retention restent disponibles pour relancer UNE étape à la main.
 */
export const GET = withApi(async (request) => {
  assertCronAuthorized(request);
  return jsonOk(await runDailyJob());
});
