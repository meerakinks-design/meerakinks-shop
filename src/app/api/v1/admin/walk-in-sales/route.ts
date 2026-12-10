import { walkInSaleSchema } from '@/lib/validation/walk-in-sale.schema';
import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { createWalkInSale } from '@/server/services/walk-in-sale.service';

export const dynamic = 'force-dynamic';

/** Enregistre une vente sur place (commande saisie à la main + encaissement) et renvoie de quoi dessiner le ticket. */
export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  const admin = await requireAdminApi();
  const input = walkInSaleSchema.parse(await readJson(request));
  const result = await createWalkInSale(input, admin);
  return jsonOk(result, result.created ? 201 : 200);
});
