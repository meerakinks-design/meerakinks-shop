import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, withApi } from '@/server/http';
import { stopPromotion } from '@/server/services/promotions.service';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

/** Arrêt immédiat : les prix reviennent tout de suite à la normale. */
export const POST = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  const admin = await requireAdminApi();
  return jsonOk(await stopPromotion(params.id, admin.id));
});
