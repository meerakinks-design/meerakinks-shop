import { assertCronAuthorized } from '@/server/auth/cron';
import { jsonOk, withApi } from '@/server/http';
import { logError } from '@/server/logger';
import { processNewsletterCron } from '@/server/services/newsletter-campaign.service';
import { processOutbox } from '@/server/services/notifications.service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Reprise des emails en attente ou échoués (cahier RM-34), puis de la newsletter. Appelée par Vercel Cron (GET, avec le secret) ; peut aussi
 * être lancée à la main : curl -H "Authorization: Bearer $CRON_SECRET" https://<site>/api/cron/send-emails
 *
 * Les e-mails de COMMANDE passent TOUJOURS en premier. La newsletter vient après, dans son propre `try` : une panne ou une campagne longue ne
 * peut ni retarder ni faire échouer une alerte de commande. La newsletter lance les annonces « au début de la promotion », reprend les
 * campagnes en cours (plafond du jour) et supprime les inscriptions jamais confirmées (plus de 7 jours).
 */
export const GET = withApi(async (request) => {
  assertCronAuthorized(request);
  const orders = await processOutbox();
  let newsletter: Awaited<ReturnType<typeof processNewsletterCron>> | null = null;
  try {
    newsletter = await processNewsletterCron();
  } catch (error) {
    logError('cron.newsletter_failed', {}, error);
  }
  return jsonOk({ ...orders, newsletter });
});
