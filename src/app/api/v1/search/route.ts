import { cleanShopQuery } from '@/lib/shop/search';
import { hashIdentifier } from '@/server/auth/tokens';
import { HttpError, getClientIp, jsonOk, withApi } from '@/server/http';
import { logError } from '@/server/logger';
import { searchShopProducts } from '@/server/services/catalog.queries';
import { consumeRateLimit } from '@/server/services/rate-limit';

export const dynamic = 'force-dynamic';

/** Une personne qui tape vite envoie quelques requêtes par seconde : cette limite ne gêne que les robots. */
const SEARCH_RATE_LIMIT = { limit: 90, windowSeconds: 60 } as const;

/**
 * Recherche de produits de la loupe de l'en-tête (GET /api/v1/search?q=jaune) : lit les produits publiés en base et rend les plus proches,
 * avec de quoi les afficher et les ouvrir (identifiant de la fiche, photo, prix, couleur). Publique : rien de privé n'en sort (jamais un
 * brouillon, jamais le stock exact). Les réponses sont gardées 30 secondes par le CDN : taper la même lettre deux fois ne relit pas la base.
 *
 * Le compteur de limite vit en base : s'il est indisponible on laisse chercher (la recherche ne doit pas tomber avec lui).
 */
export const GET = withApi(async (request) => {
  const query = cleanShopQuery(new URL(request.url).searchParams.get('q') ?? '');
  if (!query) return cached(jsonOk({ query, total: 0, hits: [] }));

  try {
    const attempt = await consumeRateLimit(`search:ip:${hashIdentifier(getClientIp(request))}`, SEARCH_RATE_LIMIT.limit, SEARCH_RATE_LIMIT.windowSeconds);
    if (!attempt.allowed) throw new HttpError(429, 'RATE_LIMITED', 'Trop de recherches. Réessayez dans un instant.', { retryable: true, retryAfterSeconds: attempt.retryAfterSeconds });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    logError('search.rate_limit_unavailable', {}, error);
  }

  return cached(jsonOk(await searchShopProducts(query)));
});

function cached<T extends Response>(response: T): T {
  response.headers.set('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120');
  return response;
}
