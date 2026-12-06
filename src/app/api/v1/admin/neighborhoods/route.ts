import { neighborhoodCreateSchema } from '@/lib/validation/neighborhood.schema';
import { requireOwnerApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { createNeighborhood } from '@/server/services/neighborhoods.service';

export const dynamic = 'force-dynamic';

export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  await requireOwnerApi();
  const input = neighborhoodCreateSchema.parse(await readJson(request));
  return jsonOk(await createNeighborhood(input), 201);
});
