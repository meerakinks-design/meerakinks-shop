import type { Metadata, Viewport } from 'next';
import '@/styles/globals.css';
import { SEO } from '@/content/seo';

export const metadata: Metadata = {
  title: { default: SEO.home.title, template: '%s – Meëra Kinks' },
  description: SEO.home.description,
  // Icônes servies par le site lui-même (jamais par Cloudinary) : le navigateur les réclame avant tout le reste.
  // Google n'affiche que des icônes carrées dont le côté est un multiple de 48 px : 48 et 192 (disque beige, voir tools/make-favicons.py).
  // Le dessin transparent de 512 px (favicon-icon.png) n'est plus déclaré ici : minuscule et illisible dans un onglet sombre.
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/brand/favicon-48.png', type: 'image/png', sizes: '48x48' },
      { url: '/brand/favicon-192.png', type: 'image/png', sizes: '192x192' },
    ],
    shortcut: '/favicon.ico',
    apple: '/brand/apple-touch-icon.png',
  },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
