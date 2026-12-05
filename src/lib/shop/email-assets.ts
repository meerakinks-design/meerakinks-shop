import { cld } from '@/lib/cloudinary-static';
import { cloudinaryTransform } from '@/lib/cloudinary-url';

// Images des e-mails (Resend) : le logo de l'en-tête de la landing et les photos des produits en promotion.
// Une image d'e-mail est TOUJOURS une adresse absolue (la messagerie n'a pas de « site » où résoudre `/brand/...`) et dans un format que
// toutes les messageries savent lire : PNG pour le logo (la transparence est conservée), JPG pour les photos. Le `f_auto` du site peut
// répondre en WebP ou AVIF, que plusieurs messageries (Outlook de bureau notamment) n'affichent pas.
// Sans adresse du site ni Cloudinary (développement, tests), aucune image n'est fabriquée : l'e-mail retombe sur le texte seul.

/** Le logo de l'en-tête de la landing (Header.tsx : `cld('/brand/logo-meera-kinks.png', { width: 400 })`). */
export const EMAIL_LOGO_PATH = '/brand/logo-meera-kinks.png';
/** Proportions du logo (identiques à celles du CSS `.curtain-logo img`). */
export const EMAIL_LOGO_RATIO = 1600 / 624;
/** Largeur d'affichage du logo dans l'e-mail ; le fichier est servi en 400 px (2× pour les écrans nets). */
export const EMAIL_LOGO_WIDTH = 168;
export const EMAIL_LOGO_HEIGHT = Math.round(EMAIL_LOGO_WIDTH / EMAIL_LOGO_RATIO);

/** Base du site sans barre finale ; null tant que NEXT_PUBLIC_SITE_URL n'est pas renseignée. */
function siteBase(): string | null {
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  return site ? site.replace(/\/+$/, '') : null;
}

/** Adresse absolue (http/https) ; un chemin local est complété avec la base du site, ou rejeté (null) sans elle. */
function absolute(url: string, site: string | null): string | null {
  if (/^https?:\/\//i.test(url)) return url;
  if (!site) return null;
  return `${site}${url.startsWith('/') ? '' : '/'}${url}`;
}

/** Logo de la marque pour l'en-tête des e-mails, ou null quand on ne peut pas fabriquer une adresse absolue. */
export function emailLogoUrl(site: string | null = siteBase()): string | null {
  const url = absolute(cld(EMAIL_LOGO_PATH, { width: 400 }), site);
  if (!url) return null;
  // Cloudinary : on remplace le format automatique par un PNG (même largeur, même qualité).
  return url.replace('/f_auto,q_auto,w_400/', '/f_png,q_auto,w_400/');
}

/**
 * Photo d'un produit pour une carte d'e-mail : carrée, recadrée sur le sujet, JPG. Une photo qui ne vient pas de Cloudinary est
 * rendue telle quelle (on ne fabrique jamais une transformation que le serveur d'images ne sait pas faire).
 */
export function emailProductImageUrl(url: string, size = 520, site: string | null = siteBase()): string | null {
  const transformed = cloudinaryTransform(url, `c_fill,g_auto,w_${size},h_${size},f_jpg,q_auto`);
  return absolute(transformed, site);
}
