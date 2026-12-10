import { deliveryFeeSchema } from '@/lib/validation/order-admin.schema';
import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { setDeliveryFee } from '@/server/services/orders-admin.service';

export const dynamic = 'force-dynamic';

/** Frais d'expédition d'une commande hors Côte d'Ivoire, confirmés par la vendeuse : le total et le montant à régler sont recalculés. */
export const PUT = withApi(async (request, context: { params: { id: string } }) => {
  assertSameOrigin(request);
  const admin = await requireAdminApi();
  const { fee } = deliveryFeeSchema.parse(await readJson(request));
  const result = await setDeliveryFee({ orderId: context.params.id, fee, admin });
  return jsonOk(result);
});
