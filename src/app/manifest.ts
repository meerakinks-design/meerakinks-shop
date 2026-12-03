import type { MetadataRoute } from 'next';
import { SEO } from '@/content/seo';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { PWA_BACKGROUND_COLOR, PWA_NAME, PWA_THEME_COLOR } from '@/lib/constants/pwa';

// Manifeste de l'appli installable, servi sur /manifest.webmanifest et ajouté tout seul dans le <head> par Next.js.
// Le nom sous l'icône vient de `short_name` (puis de `name`) : tous deux valent PWA_NAME, voir src/lib/constants/pwa.ts.
// Icônes : fichiers locaux de public/brand/ (ils ne passent pas par Cloudinary, voir le README) ; à remplacer par des PNG 192 et 512 px si besoin.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: PUBLIC_ROUTES.home,
    name: PWA_NAME,
    short_name: PWA_NAME,
    description: SEO.home.description,
    lang: 'fr',
    start_url: PUBLIC_ROUTES.home,
    scope: PUBLIC_ROUTES.home,
    display: 'standalone',
    background_color: PWA_BACKGROUND_COLOR,
    theme_color: PWA_THEME_COLOR,
    icons: [
      { src: '/brand/apple-touch-icon.png', sizes: '180x180', type: 'image/png', purpose: 'any' },
      { src: '/brand/favicon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/favicon-icon.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };
}
