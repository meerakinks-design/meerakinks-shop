import { playerModerationSchema } from '@/lib/validation/smash.schema';
import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { deleteSmashPlayer, setSmashPlayerHidden } from '@/server/services/smash-admin.service';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

/** Masque un joueur du classement, ou l'y remet : `{ hidden: boolean }`. */
export const PATCH = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  const admin = await requireAdminApi();
  const input = playerModerationSchema.parse(await readJson(request, 1_000));
  await setSmashPlayerHidden(params.id, input.hidden, admin.id);
  return jsonOk({});
});

/** Supprime un joueur et toutes ses parties (définitif). */
export const DELETE = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  const admin = await requireAdminApi();
  await deleteSmashPlayer(params.id, admin.id);
  return jsonOk({});
});
