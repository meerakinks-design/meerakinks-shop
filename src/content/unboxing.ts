// Section « coffret » de la landing : texte et réglages de l'expérience de scroll (voir src/components/shop/ScrollUnboxing.tsx).
// Fichier sans « use client » : le serveur peut le lire aussi.
// Depuis le 13 déc. 2026 la scène ne montre QUE les images de la vidéo : plus de noms de soins ni de flèches posés par-dessus.

/**
 * VERSION DE LA SÉQUENCE = nom du dossier des images. À chaque nouvelle vidéo : nouvelle date ici ET dossier public/scroll/<date>/ du même nom
 * (portrait/, landscape/, manifest.json), puis `npm run media:sync -- --include scroll/<date>`. Un dossier neuf = des adresses neuves, que ni
 * Cloudinary, ni Vercel, ni un navigateur n'ont jamais vues : plus aucun mélange possible entre l'ancienne et la nouvelle vidéo
 * (avant, les images portaient toujours les mêmes noms 0001.webp… et une copie périmée pouvait rester servie quelque part).
 */
const SEQUENCE_VERSION = '2026-12-17';

export const UNBOXING = {
  title: 'Le coffret Meëra Kinks',
  /** Mots du titre affichés en « ghost » (contour), comme les autres titres de la landing. */
  titleGhost: ['coffret'],
  hint: 'Faites défiler : le coffret s’ouvre',
  alt: 'Un coffret beige s’ouvre et laisse apparaître Mousse Kinky, Brume et Velvet.',
  /** Dossier public des images extraites des deux vidéos (voir scripts/extract-scroll-frames.sh) : <version>/portrait/0001.webp…, <version>/landscape/0001.webp…, <version>/manifest.json. */
  basePath: `/scroll/${SEQUENCE_VERSION}`,
  /** Version de la séquence (aussi ajoutée en `?v=` aux adresses, par prudence). */
  version: SEQUENCE_VERSION,
  /** Nombre d'images de chaque série (utilisé si manifest.json ne répond pas). */
  frames: { portrait: 108, landscape: 70 },
  /** Longueur du défilement épinglé, en hauteurs d'écran. */
  scrollScreens: 4,
} satisfies {
  title: string;
  titleGhost: string[];
  hint: string;
  alt: string;
  basePath: string;
  version: string;
  frames: { portrait: number; landscape: number };
  scrollScreens: number;
};
