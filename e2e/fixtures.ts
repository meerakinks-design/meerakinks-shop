// Données de démonstration du banc d'essai visuel (E2E_FAKE_DATA=1). Aucune base de données : tout est ici.
// Contenus génériques, sans marque ni produit réel. Exception facultative : E2E_CATALOGUE=meera charge le catalogue Meëra Kinks tel que le seed
// l'enregistre (src/content/catalogue.ts) pour contrôler la vitrine, les fiches et les témoignages avec les vrais contenus.
import { CATALOGUE_CATEGORIES } from '@/content/catalogue';
import { SEED_ROWS } from '@/lib/shop/catalogue';

export interface FixtureCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  accentColor: string;
  position: number;
}

export interface FixtureProduct {
  id: string;
  slug: string;
  name: string;
  price: number;
  salePrice: number | null;
  stock: number | null;
  categorySlug: string;
  imageCount: number;
  isFeatured: boolean;
  description: string;
  characteristics: string[];
  usageAdvice: string | null;
  weightGrams: number | null;
  publishedAt: string;
}

export const FIXTURE_STORE_NAME = 'Boutique test';
export const FIXTURE_DEPOSIT = 2000;
export const FIXTURE_REFERENCE = 'CMD-7K3M9QX2';

const GENERIC_CATEGORIES: FixtureCategory[] = [
  { id: 'cat-soins', name: 'Soins visage', slug: 'soins-visage', description: 'Hydrater, apaiser, révéler l’éclat.', accentColor: '#f4a6c0', position: 1 },
  { id: 'cat-maquillage', name: 'Maquillage', slug: 'maquillage', description: 'Teint, lèvres et regard.', accentColor: '#f2c94c', position: 2 },
  { id: 'cat-corps', name: 'Corps', slug: 'corps', description: 'Huiles et soins nourrissants.', accentColor: '#b69bd6', position: 3 },
];

const LONG_DESCRIPTION =
  'Une texture fondante qui se glisse dans la routine du matin comme du soir. Elle hydrate sans laisser de film gras et laisse la peau souple, confortable, prête pour la journée.\n\nPensée pour un usage quotidien, elle s’applique en quelques gestes, du bout des doigts, sur une peau propre.\n\nConservez le pot à l’abri de la chaleur et refermez-le après chaque utilisation.';

const GENERIC_PRODUCTS: FixtureProduct[] = [
  {
    id: 'prod-creme',
    slug: 'creme-hydratante-visage',
    name: 'Crème hydratante visage',
    price: 8500,
    salePrice: 6900,
    stock: 12,
    categorySlug: 'soins-visage',
    imageCount: 4,
    isFeatured: true,
    description: LONG_DESCRIPTION,
    characteristics: ['Pot de 50 ml', 'Texture légère', 'Convient à tous les types de peau'],
    usageAdvice: 'Appliquer matin et soir sur le visage et le cou, en massant doucement jusqu’à absorption.',
    weightGrams: 120,
    publishedAt: '2026-10-01T10:00:00.000Z',
  },
  {
    id: 'prod-serum',
    slug: 'serum-eclat',
    name: 'Sérum éclat',
    price: 12000,
    salePrice: null,
    stock: 3,
    categorySlug: 'soins-visage',
    imageCount: 2,
    isFeatured: true,
    description: LONG_DESCRIPTION,
    characteristics: ['Flacon compte-gouttes de 30 ml'],
    usageAdvice: null,
    weightGrams: 80,
    publishedAt: '2026-11-15T10:00:00.000Z',
  },
  {
    id: 'prod-gloss',
    slug: 'gloss-repulpant',
    name: 'Gloss repulpant',
    price: 4500,
    salePrice: null,
    stock: null,
    categorySlug: 'maquillage',
    imageCount: 1,
    isFeatured: false,
    description: LONG_DESCRIPTION,
    characteristics: ['Tube de 8 ml'],
    usageAdvice: null,
    weightGrams: null,
    publishedAt: '2026-09-01T10:00:00.000Z',
  },
  {
    id: 'prod-palette',
    slug: 'palette-teint',
    name: 'Palette teint',
    price: 9000,
    salePrice: null,
    stock: 0,
    categorySlug: 'maquillage',
    imageCount: 1,
    isFeatured: false,
    description: LONG_DESCRIPTION,
    characteristics: [],
    usageAdvice: null,
    weightGrams: null,
    publishedAt: '2026-09-01T10:00:00.000Z',
  },
  {
    id: 'prod-huile',
    slug: 'huile-corps-nourrissante',
    name: 'Huile corps nourrissante',
    price: 7000,
    salePrice: null,
    stock: 20,
    categorySlug: 'corps',
    imageCount: 3,
    isFeatured: true,
    description: LONG_DESCRIPTION,
    characteristics: ['Flacon pompe de 100 ml'],
    usageAdvice: 'Quelques gouttes sur peau légèrement humide.',
    weightGrams: 240,
    publishedAt: '2026-08-01T10:00:00.000Z',
  },
];

export const MEERA = process.env.E2E_CATALOGUE === 'meera';

const MEERA_CATEGORIES: FixtureCategory[] = CATALOGUE_CATEGORIES.map((category) => ({
  id: `cat-${category.slug}`,
  name: category.name,
  slug: category.slug,
  description: category.description,
  accentColor: category.accentColor,
  position: category.position,
}));

// Dans l'ordre d'affichage voulu (sortOrder), comme la base le rend.
const MEERA_PRODUCTS: FixtureProduct[] = [...SEED_ROWS]
  .sort((a, b) => a.sortOrder - b.sortOrder)
  .map((row) => ({
    id: `prod-${row.slug}`,
    slug: row.slug,
    name: row.name,
    price: row.price,
    salePrice: row.salePrice,
    stock: null,
    categorySlug: row.categorySlug,
    imageCount: row.images.length,
    isFeatured: false,
    description: row.description,
    characteristics: row.characteristics,
    usageAdvice: row.usageAdvice,
    weightGrams: null,
    publishedAt: '2026-11-26T10:00:00.000Z',
  }));

export const FIXTURE_CATEGORIES: FixtureCategory[] = MEERA ? MEERA_CATEGORIES : GENERIC_CATEGORIES;
export const FIXTURE_PRODUCTS: FixtureProduct[] = MEERA ? MEERA_PRODUCTS : GENERIC_PRODUCTS;

export const imageUrl = (slug: string, index: number): string => {
  if (MEERA) {
    const file = SEED_ROWS.find((row) => row.slug === slug)?.images[index]?.path;
    if (file) return file; // fichier local du site (public/products), faute de Cloudinary en démonstration
  }
  return `https://res.cloudinary.com/e2e/image/upload/v1/${slug}-${index + 1}.jpg`;
};

/** Captures de retours clients de démonstration (E2E_CATALOGUE=meera seulement) : des photos du site en guise de captures. */
export const FIXTURE_TESTIMONIALS: Array<{ id: string; url: string; alt: string }> = MEERA
  ? ['mousse-kinky-1', 'slik-1', 'velvet-1', 'brume-1', 'fluffy-kinks-1', 'elixir-wunter-1', 'duo-orange-1'].map((file, index) => ({ id: `t${index + 1}`, url: `/products/${file}.webp`, alt: `Capture d’écran d’un message d’une cliente (${index + 1})` }))
  : [];

export const findProduct = (key: string): FixtureProduct | undefined => FIXTURE_PRODUCTS.find((product) => product.id === key || product.slug === key);
export const findCategory = (key: string): FixtureCategory | undefined => FIXTURE_CATEGORIES.find((category) => category.id === key || category.slug === key);
