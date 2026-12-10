import { z } from 'zod';
import { FEEDBACK_STATUSES } from '@/lib/constants/feedback';
import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { recordAudit } from '@/server/services/audit.service';
import { deleteFeedback, updateFeedback } from '@/server/services/feedback.service';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

const updateSchema = z
  .object({ status: z.enum(FEEDBACK_STATUSES).optional(), isPublished: z.boolean().optional() })
  .strict()
  .refine((value) => value.status !== undefined || value.isPublished !== undefined, 'Rien à modifier.');

/** Marque un retour lu / traité, ou l'affiche / le retire du site. */
export const PATCH = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  const admin = await requireAdminApi();
  const input = updateSchema.parse(await readJson(request));
  const saved = await updateFeedback(params.id, input);
  // Journal : jamais le texte ni les coordonnées.
  if (input.isPublished !== undefined) await recordAudit({ action: 'FEEDBACK_PUBLISHED', adminUserId: admin.id, details: { id: params.id, isPublished: saved.isPublished } });
  return jsonOk(saved);
});

export const DELETE = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  const admin = await requireAdminApi();
  await deleteFeedback(params.id);
  await recordAudit({ action: 'FEEDBACK_DELETED', adminUserId: admin.id, details: { id: params.id } });
  return jsonOk({});
});
