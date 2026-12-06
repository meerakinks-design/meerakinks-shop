import { neighborhoodUpdateSchema } from '@/lib/validation/neighborhood.schema';
import { requireOwnerApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { deleteNeighborhood, updateNeighborhood } from '@/server/services/neighborhoods.service';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

export const PUT = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  await requireOwnerApi();
  const input = neighborhoodUpdateSchema.parse(await readJson(request));
  return jsonOk(await updateNeighborhood(params.id, input));
});

export const DELETE = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  await requireOwnerApi();
  await deleteNeighborhood(params.id);
  return jsonOk({});
});
