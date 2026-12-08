// Section « coffret » de la landing : texte et réglages de l'expérience de scroll (voir src/components/shop/ScrollUnboxing.tsx).
// Fichier sans « use client » : le serveur peut le lire aussi.

/** Une pièce d'étiquette posée sur l'image : centre (x, y) et largeur `w` en % du cadre, rotation `r` en degrés (sens horaire), miroirs. */
export type LabelPiece = { x: number; y: number; w: number; r?: number; flipX?: boolean; flipY?: boolean };
/** Où se posent le nom (avec ses éclaboussures) et sa flèche pour un format d'image : la flèche doit toucher le produit à la fin de la vidéo. */
export type LabelLayout = { name: LabelPiece; arrow: LabelPiece };

export const UNBOXING = {
  title: 'Le coffret Meëra Kinks',
  /** Mots du titre affichés en « ghost » (contour), comme les autres titres de la landing. */
  titleGhost: ['coffret'],
  hint: 'Faites défiler : le coffret s’ouvre',
  alt: 'Un coffret beige s’ouvre et laisse apparaître Mousse Kinky, Brume et Velvet.',
  /** Dossier public des images extraites de meera-kinks-scroll.mp4 (voir scripts/extract-scroll-frames.sh). */
  basePath: '/scroll',
  /** Dossier des étiquettes détourées : <fichier>-nom.webp et <fichier>-fleche.webp (noms néon et flèches dessinés par la marque). Servies par `cld()` comme les images de la séquence. */
  labelsPath: '/scroll/etiquettes',
  /** Longueur du défilement épinglé, en hauteurs d'écran. */
  scrollScreens: 4,
  /**
   * Les trois soins que montre la vidéo. `from` : avancement (0 à 1) où le nom apparaît (la flèche le suit juste après) ; le coffret est ouvert
   * et les soins sont sortis à partir de 0,55 environ. `file` : préfixe des deux images de l'étiquette ; `nameSize` et `arrowSize` : taille
   * en pixels de ces images (réserve la place, évite tout saut de mise en page). `landscape` et `portrait` : position pour chaque format.
   */
  products: [
    {
      name: 'MOUSSE KINKY',
      slug: 'mousse-kinky',
      size: '250 ml',
      file: 'mousse',
      from: 0.7,
      nameSize: [492, 275],
      arrowSize: [120, 285],
      landscape: { name: { x: 11, y: 14, w: 20, r: -4 }, arrow: { x: 18, y: 38, w: 6.5, r: -55 } },
      portrait: { name: { x: 26, y: 10, w: 44, r: -4 }, arrow: { x: 17, y: 22, w: 11, r: -10 } },
    },
    {
      name: 'VELVET',
      slug: 'velvet',
      size: '250 ml',
      file: 'velvet',
      from: 0.77,
      nameSize: [492, 247],
      arrowSize: [152, 281],
      landscape: { name: { x: 41, y: 89, w: 20, r: -3 }, arrow: { x: 49, y: 76, w: 7, r: 150, flipX: true } },
      portrait: { name: { x: 77, y: 17, w: 40, r: 3 }, arrow: { x: 80, y: 33, w: 14, r: 10 } },
    },
    {
      name: 'BRUME',
      slug: 'brume',
      size: '200 ml',
      file: 'brume',
      from: 0.84,
      nameSize: [528, 183],
      arrowSize: [214, 241],
      landscape: { name: { x: 80, y: 89, w: 21, r: 3 }, arrow: { x: 77, y: 71, w: 9, r: -8, flipX: true } },
      portrait: { name: { x: 54, y: 78, w: 46, r: 2 }, arrow: { x: 46, y: 67, w: 22, r: 5 } },
    },
  ],
} satisfies {
  title: string;
  titleGhost: string[];
  hint: string;
  alt: string;
  basePath: string;
  labelsPath: string;
  scrollScreens: number;
  products: {
    name: string;
    slug: string;
    size: string;
    file: string;
    from: number;
    nameSize: [number, number];
    arrowSize: [number, number];
    landscape: LabelLayout;
    portrait: LabelLayout;
  }[];
};
