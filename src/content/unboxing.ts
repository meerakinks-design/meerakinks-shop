// Section « coffret » de la landing : texte et réglages de l'expérience de scroll (voir src/components/shop/ScrollUnboxing.tsx).
// Fichier sans « use client » : le serveur peut le lire aussi.
// Depuis le 13 déc. 2026 la scène ne montre QUE les images de la vidéo : plus de noms de soins ni de flèches posés par-dessus.

export const UNBOXING = {
  title: 'Le coffret Meëra Kinks',
  /** Mots du titre affichés en « ghost » (contour), comme les autres titres de la landing. */
  titleGhost: ['coffret'],
  hint: 'Faites défiler : le coffret s’ouvre',
  alt: 'Un coffret beige s’ouvre et laisse apparaître Mousse Kinky, Brume et Velvet.',
  /** Dossier public des images extraites des deux vidéos (voir scripts/extract-scroll-frames.sh) : portrait/0001.webp…, landscape/0001.webp…, manifest.json. */
  basePath: '/scroll',
  /**
   * Version de la séquence, ajoutée aux adresses des images (`?v=…`). Les images portent toujours les mêmes noms (0001.webp…) : sans cela, un visiteur
   * qui a déjà vu l'ancienne vidéo garderait ses anciennes images en cache. À changer (par exemple la date) à chaque nouvelle vidéo.
   */
  version: '2026-12-13',
  /** Nombre d'images de chaque série (utilisé si manifest.json ne répond pas). */
  frames: { portrait: 108, landscape: 84 },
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
