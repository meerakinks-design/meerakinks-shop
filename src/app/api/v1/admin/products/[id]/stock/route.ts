import { z } from 'zod';
import { STOCK_SIGNALS } from '@/lib/shop/stock';
import { requireAdminApi } from '@/server/auth/guards';
import { HttpError, assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { setProductStockSignal } from '@/server/services/products.service';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

const bodySchema = z.object({ signal: z.enum(STOCK_SIGNALS) }).strict();

/** La vendeuse signale l'état d'un soin : disponible, presque épuisé (moins de 5) ou épuisé. */
export const PUT = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  await requireAdminApi();
  const parsed = bodySchema.safeParse(await readJson(request, 1_000));
  if (!parsed.success) throw new HttpError(422, 'VALIDATION_ERROR', 'État de stock inconnu.');
  return jsonOk(await setProductStockSignal(params.id, parsed.data.signal));
});
