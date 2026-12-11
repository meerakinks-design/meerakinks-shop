import type { Metadata } from 'next';
import { SITE_NAME } from '@/content/seo';

/**
 * Aperçu d'un lien partagé (WhatsApp, Instagram, Facebook, X, iMessage, Slack…) : Open Graph + carte Twitter.
 *
 * Next.js REMPLACE l'objet `openGraph` du layout quand une page définit le sien : chaque page doit donc le donner en entier,
 * d'où cette fonction unique. L'image par défaut est la carte de marque générée par /og (src/app/og/route.tsx) ; une fiche produit
 * passe sa propre photo. Les adresses relatives sont rendues absolues par `metadataBase` (layout de la boutique).
 */
export const OG_IMAGE_PATH = '/og';
export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;
export const OG_IMAGE_ALT = `${SITE_NAME} — soins pour cheveux crépus. Embrassez vos kinks !`;

export interface SocialImage {
  url: string;
  alt?: string;
  width?: number;
  height?: number;
}

export interface SocialInput {
  title: string;
  description: string;
  /** Chemin canonique de la page (« /a-propos »), pour og:url. */
  path: string;
  /** Photos propres à la page ; à défaut, la carte de marque. */
  images?: readonly SocialImage[];
}

export function socialMetadata({ title, description, path, images }: SocialInput): Pick<Metadata, 'openGraph' | 'twitter'> {
  const list: SocialImage[] =
    images && images.length > 0 ? [...images] : [{ url: OG_IMAGE_PATH, alt: OG_IMAGE_ALT, ...OG_IMAGE_SIZE }];
  return {
    openGraph: { type: 'website', siteName: SITE_NAME, locale: 'fr_FR', title, description, url: path, images: list },
    twitter: { card: 'summary_large_image', title, description, images: list.map((image) => image.url) },
  };
}
