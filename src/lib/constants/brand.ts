// Logos de la marque Meëra Kinks (dossier public/brand). Chemins locaux : `cld()` (src/lib/cloudinary-static.ts) les convertit en
// adresses Cloudinary quand le nom du « cloud » est configuré (npm run media:sync).
/** Logo en couleurs (orange et marron) : en-tête, écran d'introduction, rideau du compte de l'administration. */
export const BRAND_LOGO_SRC = '/brand/logo-meera-kinks.png';
/** Logo beige, fait pour se poser sur le fond marron du pied de page. */
export const BRAND_LOGO_BEIGE_SRC = '/brand/logo-meera-kinks-beige.png';
/** Dimensions des deux fichiers (identiques) : sert à réserver la place avant leur chargement. */
export const BRAND_LOGO_SIZE = { width: 1600, height: 624 } as const;
/** Logo du ticket de caisse (WebP, sans perte, fond transparent) : converti en noir et blanc par le dessin du ticket (src/lib/shop/receipt-ticket.ts). Fichier à part pour ne rien changer au logo du site. */
export const BRAND_TICKET_LOGO_SRC = '/brand/logo-meera-kinks-ticket.webp';
