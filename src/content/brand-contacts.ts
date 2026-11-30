/**
 * Coordonnées officielles de Meëra Kinks, fournies par la cliente (28 novembre 2026).
 *
 * Elles ne servent qu'à REMPLIR UNE BASE VIDE : le seed (nouvelle base) et la migration `20261128000000_brand_contacts`
 * (base existante, seulement là où le réglage est vide ou « À configurer »). Ensuite, la source de vérité reste l'écran
 * Paramètres du back-office : le site public ne lit jamais ce fichier, pour que la vendeuse puisse masquer un réseau
 * en vidant son champ. Si tu modifies une valeur ici, répercute-la dans la migration (un test vérifie qu'elles concordent).
 *
 * WhatsApp : numéro ivoirien à 10 chiffres, le 0 initial compris (P-25), donc +225 05 54 12 27 05 (wa.me/2250554122705).
 * Facebook : page de la marque, ajoutée le 30 novembre 2026 (migration `20261130000000_facebook_and_care_stock`).
 * Instagram et TikTok : adresses du profil, sans les paramètres de partage (?_r=1&_t=…, ?jplx=…&utm_source=qr).
 */
export const BRAND_CONTACTS = {
  whatsappNumber: '+225 05 54 12 27 05',
  contactEmail: 'meerakinks@gmail.com',
  instagramUrl: 'https://www.instagram.com/meerakinks',
  tiktokUrl: 'https://www.tiktok.com/@meerakinks',
  facebookUrl: 'https://www.facebook.com/profile.php?id=61573797842925',
} as const;
