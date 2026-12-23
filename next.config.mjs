import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

// Banc d'essai visuel (e2e/) : E2E_FAKE_DATA=1 remplace les lectures de la base par des données de démonstration,
// pour lancer les vraies pages dans un vrai navigateur sans base ni compte externe. Réservé au développement.
const FAKE_DATA = process.env.E2E_FAKE_DATA === '1';
if (FAKE_DATA && process.env.NODE_ENV === 'production') {
  throw new Error('E2E_FAKE_DATA=1 est réservé au développement : jamais pour un build de production.');
}
const FAKED_SERVICES = ['catalog.queries', 'slug-redirects.service', 'quote.service', 'rate-limit', 'orders.service', 'promotions.service'];
const root = path.dirname(fileURLToPath(import.meta.url));

// Back-office sur son sous-domaine (ADMIN_HOST, voir src/lib/constants/admin-host.ts) : sur CE domaine seulement, l'accueil mène à /admin et tout ce qui
// n'est ni l'admin, ni ses fichiers est renvoyé vers le site public (NEXT_PUBLIC_SITE_URL). Sans ADMIN_HOST : aucune règle, rien ne change.
// Le blocage de /admin sur les AUTRES domaines est fait par src/middleware.ts.
function adminHostRedirects() {
  // Même règle que normalizeAdminHost (src/lib/constants/admin-host.ts) : next.config ne peut pas importer de TypeScript.
  const raw = (process.env.ADMIN_HOST ?? '').trim().toLowerCase().replace(/^[a-z][a-z\d+.-]*:\/\//, '').split(/[/?#]/)[0].replace(/:\d+$/, '');
  const adminHost = /^[a-z\d]([a-z\d-]*[a-z\d])?(\.[a-z\d]([a-z\d-]*[a-z\d])?)+$/.test(raw) ? raw : null;
  if (!adminHost) return [];
  const has = [{ type: 'host', value: adminHost.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }];
  const rules = [{ source: '/', has, destination: '/admin', permanent: false }];
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    const site = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(siteUrl) ? siteUrl : `https://${siteUrl}`).origin;
    const own = ['admin', 'api/v1/admin', '_next'].map((prefix) => `${prefix}(?:/|$)`).join('|');
    // Les fichiers (un point dans le nom : images, polices, feuilles de style) restent servis ; le reste part vers le site public.
    rules.push({ source: `/:path((?!${own}|.*\\..*).*)`, has, destination: `${site}/:path`, permanent: false });
  }
  return rules;
}

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Moteur d'images natif (ticket PNG joint à l'e-mail de la vendeuse) : chargé tel quel par Node, jamais empaqueté par webpack.
  experimental: { serverComponentsExternalPackages: ['@napi-rs/canvas'] },
  images: { remotePatterns: [{ protocol: 'https', hostname: 'res.cloudinary.com' }] },
  webpack(config, { webpack }) {
    if (FAKE_DATA) {
      for (const name of FAKED_SERVICES) {
        config.plugins.push(new webpack.NormalModuleReplacementPlugin(new RegExp(`^@/server/services/${name.replace('.', '\\.')}$`), path.join(root, 'e2e', 'fakes', `${name}.ts`)));
      }
    }
    return config;
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  // La boutique est une section de la landing : l'ancienne page /boutique (et ses filtres ?categorie=, ?filtre=offres, ?tri=, ?q=)
  // est redirigée de façon permanente vers /#boutique ; Next.js conserve la requête (/boutique?filtre=offres → /?filtre=offres#boutique).
  async redirects() {
    return [{ source: '/boutique', destination: '/#boutique', permanent: true }, ...adminHostRedirects()];
  },
};

export default nextConfig;
