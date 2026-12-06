// Section « coffret » de la landing : texte et réglages de l'expérience de scroll (voir src/components/shop/ScrollUnboxing.tsx).
// Fichier sans « use client » : le serveur peut le lire aussi.
export const UNBOXING = {
  title: 'Le coffret Meëra Kinks',
  /** Mots du titre affichés en « ghost » (contour), comme les autres titres de la landing. */
  titleGhost: ['coffret'],
  hint: 'Faites défiler : le coffret s’ouvre',
  alt: 'Un coffret beige s’ouvre et laisse apparaître Mousse Kinky, Brume et Velvet.',
  /** Dossier public des images extraites de meera-kinks-scroll.mp4 (voir scripts/extract-scroll-frames.sh). */
  basePath: '/scroll/meera-kinks',
  /** Longueur du défilement épinglé, en hauteurs d'écran. */
  scrollScreens: 4,
  /**
   * Les trois soins que montre la vidéo (Mousse Kinky, Brume, Velvet). `from` : avancement (0 à 1) où la carte apparaît ;
   * `rise` et `x` : décor de secours (sans la vidéo) ; `fallback` : image détourée du loader.
   */
  products: [
    { name: 'MOUSSE KINKY', slug: 'mousse-kinky', size: '250 ml', from: 0.5, rise: 0.3, x: '-30%', fallback: '/loader/mousse-kinky.webp' },
    { name: 'BRUME', slug: 'brume', size: '200 ml', from: 0.62, rise: 0.45, x: '0%', fallback: '/loader/brume.webp' },
    { name: 'VELVET', slug: 'velvet', size: '250 ml', from: 0.74, rise: 0.6, x: '30%', fallback: '/loader/velvet.webp' },
  ],
} as const;
