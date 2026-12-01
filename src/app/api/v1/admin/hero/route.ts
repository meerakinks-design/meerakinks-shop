import { heroMediaCreateSchema } from '@/lib/validation/hero-media.schema';
import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { createHeroMedia } from '@/server/services/hero-media.service';

export const dynamic = 'force-dynamic';

export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  await requireAdminApi();
  const input = heroMediaCreateSchema.parse(await readJson(request));
  return jsonOk(await createHeroMedia(input), 201);
});
