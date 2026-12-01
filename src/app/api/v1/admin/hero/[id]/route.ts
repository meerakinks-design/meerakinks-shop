import { heroMediaUpdateSchema } from '@/lib/validation/hero-media.schema';
import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { deleteHeroMedia, updateHeroMedia } from '@/server/services/hero-media.service';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

export const PUT = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  await requireAdminApi();
  const input = heroMediaUpdateSchema.parse(await readJson(request));
  return jsonOk(await updateHeroMedia(params.id, input));
});

export const DELETE = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  await requireAdminApi();
  await deleteHeroMedia(params.id);
  return jsonOk({});
});
