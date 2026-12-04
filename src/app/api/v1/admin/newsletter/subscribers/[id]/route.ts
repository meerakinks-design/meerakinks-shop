import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, withApi } from '@/server/http';
import { deleteSubscriber } from '@/server/services/newsletter.service';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

/** Suppression définitive d'une abonnée (droit à l'oubli) : l'adresse et ses envois disparaissent. Le journal garde l'identifiant, jamais l'adresse. */
export const DELETE = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  const admin = await requireAdminApi();
  return jsonOk(await deleteSubscriber(params.id, admin.id));
});
