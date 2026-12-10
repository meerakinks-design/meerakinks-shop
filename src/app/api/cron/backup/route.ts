import { assertCronAuthorized } from '@/server/auth/cron';
import { jsonOk, withApi } from '@/server/http';
import { runBackup } from '@/server/services/backup.service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Sauvegarde hebdomadaire (Vercel Cron, GET, avec le secret) : copie chiffrée de la base + Excel lisible, envoyés par e-mail.
 * Dimanche vers 3 h 30 (Vercel Hobby : passage quotidien au plus, précision ± 59 min) ; un cron à part pour ne pas manger les 60 s de la tâche quotidienne.
 * Lancement à la main : curl -H "Authorization: Bearer $CRON_SECRET" https://<site>/api/cron/backup
 * La réponse ne contient que l'état et des compteurs (jamais de donnée de client).
 */
export const GET = withApi(async (request) => {
  assertCronAuthorized(request);
  const outcome = await runBackup({ trigger: 'CRON' });
  return jsonOk({ status: outcome.status, errorCode: outcome.errorCode, bytes: outcome.bytes, emailsSent: outcome.emailsSent });
});
