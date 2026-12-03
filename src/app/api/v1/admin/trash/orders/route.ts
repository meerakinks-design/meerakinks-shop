import { z } from 'zod';
import { requireOwnerApi } from '@/server/auth/guards';
import { HttpError, assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { emptyCancelledOrders } from '@/server/services/trash.service';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ confirm: z.literal(true) }).strict();

/** Corbeille (orders) : suppression définitive, propriétaire seulement, case de confirmation obligatoire. */
export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  const admin = await requireOwnerApi();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) throw new HttpError(422, 'VALIDATION_ERROR', 'Coche la case de confirmation pour vider la corbeille.', { fields: { confirm: ['Coche la case de confirmation.'] } });
  return jsonOk(await emptyCancelledOrders(admin.id));
});
