// Textes de la page « À propos » : texte et sections du PDF « Meëra Kinks · Biographie » (fourni le 29 novembre 2026), repris tel quel
// (seules les apostrophes sont typographiques). Deux sections : « La fondatrice » (avec le portrait) puis « Biographie de la marque »
// (avec le flacon Mousse Kinky détouré et le tableau couleur → besoin). Le texte d'accueil de la landing (`LANDING.story`) n'est pas modifié.
//
// Images (inchangées) : fichiers de `public/about/`, servis par le site lui-même (aucune synchronisation Cloudinary à lancer pour les afficher).
//  - merveille.webp : portrait (810 × 1080), sans métadonnées ;
//  - mousse-kinky-sans-fond.webp : Mousse Kinky détouré, fond transparent (900 × 1066).

export const ABOUT = {
  title: 'Biographie',
  titleGhost: [],
  founder: {
    title: 'La fondatrice',
    lead: 'Des cheveux beaux, sans routine interminable. C’est la conviction de Yappi Akouassi, jeune Ivoirienne et fondatrice de Meëra Kinks.',
    text: [
      'Amoureuse du DIY et des routines capillaires simples et minimalistes, elle refuse l’idée qu’il faille accumuler les produits et passer des heures devant le miroir pour obtenir des résultats. Elle a donc créé Meëra Kinks en 2024 : une marque de produits made in Côte d’Ivoire qui allie ingrédients naturels d’Afrique et approche professionnelle.',
      'Son approche tient en trois mots : naturel, simple, efficace. Des ingrédients venus d’Afrique, une formulation sérieuse, et un système assez clair pour que chacune sache quoi utiliser, et pourquoi. Avec Meëra Kinks, elle fait des soins capillaires une affaire de simplicité, pas de complication.',
    ],
    portrait: {
      src: '/about/merveille.webp',
      alt: 'Portrait de la fondatrice de Meëra Kinks, assise devant un mur de plantes.',
      width: 810,
      height: 1080,
    },
  },
  brand: {
    title: 'Biographie de la marque',
    lead: 'Moins de promesses. Plus de résultats.',
    intro: [
      'Meëra Kinks est née en 2024 d’un constat : nous avions plein de produits aux promesses séduisantes, mais sans résultats clairs ni satisfaisants, et avec de longues heures de routine. Nous voulions autre chose : des soins qui fonctionnent, et que l’on comprend.',
      'Notre réponse tient en une idée : la couleur. Chaque couleur répond à un besoin.',
    ],
    colorsHead: { color: 'Couleur', need: 'Besoin' },
    colors: [
      { id: 'orange', name: 'Orange', need: 'l’hydratation' },
      { id: 'marron', name: 'Marron', need: 'la nutrition' },
      { id: 'jaune', name: 'Jaune', need: 'le lavage et la pousse' },
    ],
    outro: [
      'Trois couleurs, des duos et une gamme complète : on repère sa couleur, on choisit son besoin, on applique. Fini les routines compliquées.',
      'Faits en Côte d’Ivoire, nos soins allient ingrédients naturels d’Afrique et savoir-faire professionnel. Les retours de nos clientes le confirment : des cheveux qui poussent, qui cassent moins et qui gagnent en longueur et en volume.',
      'Meëra Kinks, c’est le soin capillaire simple, efficace et fait pour nos kinks.',
    ],
    signature: 'Embrassez vos kinks !',
    image: {
      src: '/about/mousse-kinky-sans-fond.webp',
      alt: 'Flacon de Mousse Kinky, le shampoing de Meëra Kinks, entouré de mousse et de cheveux crépus.',
      width: 900,
      height: 1066,
    },
  },
  cta: 'Découvrir nos soins',
} as const;

/** Faits de la marque repris hors de la page (llms.txt) : une seule source, vérifiée par test contre les textes ci-dessus. */
export const BRAND_FACTS = { founderName: 'Yappi Akouassi', founded: 2024 } as const;
