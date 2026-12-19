import { z } from 'zod';
import { requireOwnerApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { setVisitorAlertsEnabled } from '@/server/services/analytics.service';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ enabled: z.boolean() }).strict();

/** Allume ou éteint les e-mails « Nouvelle visite ». Propriétaire seulement ; ne touche à aucun autre e-mail de la boutique. */
export const PUT = withApi(async (request) => {
  assertSameOrigin(request);
  const admin = await requireOwnerApi();
  const { enabled } = bodySchema.parse(await readJson(request));
  return jsonOk(await setVisitorAlertsEnabled(enabled, admin.id));
});
