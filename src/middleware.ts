import { NextResponse, type NextRequest } from 'next/server';
import { adminBlockedOnHost } from '@/lib/constants/admin-host';
import { ADMIN_LOGIN_PATH, LOGIN_API_PATH, LOGOUT_API_PATH, SESSION_COOKIE_NAME } from '@/lib/constants/auth';

// Tri rapide à la frontière (runtime Edge : pas de base de données ici). Un cookie présent
// ne prouve rien : la vérification réelle de la session se fait dans server/auth/guards.ts,
// dans chaque page et chaque route. Le middleware évite seulement des allers-retours inutiles
// et pose l'en-tête noindex sur tout le back-office.
const OPEN_PATHS = new Set([ADMIN_LOGIN_PATH, LOGIN_API_PATH, LOGOUT_API_PATH]);

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Back-office sur son sous-domaine (ADMIN_HOST) : par tout autre domaine (site public, *.vercel.app), l'admin n'existe pas. Réponse neutre :
  // ni page de connexion, ni redirection, ni indice sur le bon domaine.
  if (adminBlockedOnHost(request.headers.get('host'))) {
    const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ ok: false, error: { code: 'NOT_FOUND', message: 'Introuvable.', retryable: false } }, { status: 404, headers });
    }
    return new NextResponse('Page introuvable', { status: 404, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  const hasSessionCookie = request.cookies.has(SESSION_COOKIE_NAME);

  if (!hasSessionCookie && !OPEN_PATHS.has(pathname)) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { ok: false, error: { code: 'UNAUTHENTICATED', message: 'Connexion requise.', retryable: false } },
        { status: 401 },
      );
    }
    return NextResponse.redirect(new URL(ADMIN_LOGIN_PATH, request.url));
  }

  const response = NextResponse.next();
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export const config = { matcher: ['/admin/:path*', '/api/v1/admin/:path*'] };
