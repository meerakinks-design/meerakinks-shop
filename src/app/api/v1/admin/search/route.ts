import { cleanAdminQuery } from '@/lib/admin-search';
import { requireAdminApi } from '@/server/auth/guards';
import { jsonOk, withApi } from '@/server/http';
import { ADMIN_LIVE_LIMIT, searchAdmin, toLiveResult } from '@/server/services/admin-search.service';

export const dynamic = 'force-dynamic';

/**
 * Recherche de la loupe du back-office (GET /api/v1/admin/search?q=…) : commandes (référence, client, téléphone, e-mail, adresse,
 * produit, montant), clients et produits, quelques lignes par groupe. Réservée aux comptes connectés (contient des noms, téléphones
 * et adresses) et jamais mise en cache. La page /admin/recherche montre la même recherche en entier.
 */
export const GET = withApi(async (request) => {
  await requireAdminApi();
  const query = cleanAdminQuery(new URL(request.url).searchParams.get('q'));
  const result = await searchAdmin(query, { limit: ADMIN_LIVE_LIMIT });
  const response = jsonOk(toLiveResult(result));
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
});
