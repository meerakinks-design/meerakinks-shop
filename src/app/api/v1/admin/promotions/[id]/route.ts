import { promotionUpdateSchema } from '@/lib/validation/promotion.schema';
import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { updatePromotion } from '@/server/services/promotions.service';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

/** Nom, texte du bandeau, date de fin. Le pourcentage et la portée ne se modifient pas : on arrête la promotion et on en crée une autre. */
export const PATCH = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  const admin = await requireAdminApi();
  const input = promotionUpdateSchema.parse(await readJson(request));
  return jsonOk(await updatePromotion(params.id, input, admin.id));
});
