import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, withApi } from '@/server/http';
import { sendCampaignBatch } from '@/server/services/newsletter-campaign.service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

interface RouteContext {
  params: { id: string };
}

/**
 * Envoie un lot de l'annonce (dans la limite de ~25 secondes et du plafond du jour). L'écran « Campagnes » rappelle cette route en boucle
 * tant qu'il reste des envois : la vendeuse voit la jauge avancer, sans tâche de fond. Rappeler la route est sans danger : chaque envoi
 * est réservé avant de partir (jamais deux fois le même e-mail).
 */
export const POST = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  await requireAdminApi();
  return jsonOk(await sendCampaignBatch(params.id));
});
