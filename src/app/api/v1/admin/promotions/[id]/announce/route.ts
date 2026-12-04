import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, withApi } from '@/server/http';
import { announcePromotion } from '@/server/services/promotions.service';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

/** Prévient les abonnées d'une promotion en cours ou programmée. Une seule annonce par promotion : un second appel renvoie la campagne existante. */
export const POST = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  await requireAdminApi();
  return jsonOk(await announcePromotion(params.id));
});
