import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, withApi } from '@/server/http';
import { cancelCampaign } from '@/server/services/newsletter-campaign.service';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

/** Annule la campagne : les e-mails qui ne sont pas encore partis ne partiront pas. */
export const POST = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  const admin = await requireAdminApi();
  return jsonOk(await cancelCampaign(params.id, admin.id));
});
