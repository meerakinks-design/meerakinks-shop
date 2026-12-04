import { promotionCreateSchema } from '@/lib/validation/promotion.schema';
import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { createPromotion, listPromotions } from '@/server/services/promotions.service';

export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  await requireAdminApi();
  return jsonOk(await listPromotions());
});

export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  const admin = await requireAdminApi();
  const input = promotionCreateSchema.parse(await readJson(request));
  return jsonOk(await createPromotion(input, admin.id), 201);
});
