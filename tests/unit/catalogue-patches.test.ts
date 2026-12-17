import type { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { applyCataloguePatches } from '../../prisma/catalogue-seeder';
import { AUDIT_ACTIONS } from '@/lib/constants/audit';
import { CATALOGUE_PATCHES, patchIdOf, patchListProblems, pendingPatches } from '@/lib/shop/catalogue-patches';
import { SEED_ROWS } from '@/lib/shop/catalogue';
import { defaultPackedWeight } from '@/content/poids';

const PATCH = '2026-12-10-mousse-kinky-300ml';
const PATCH_DUO = '2026-12-11-duo-jaune-300ml-photo';
const PATCH_ORDER = '2026-12-17-ordre-jaune-orange-marron';
const DUO = SEED_ROWS.find((row) => row.slug === 'duo-jaune')!;
const MOUSSE = SEED_ROWS.find((row) => row.slug === 'mousse-kinky')!;

/** Base minimale en mémoire : juste ce que lisent et écrivent le semeur et les retouches. */
function fakeDatabase(options: { sellerPhoto?: boolean } = {}) {
  const products = new Map<string, { id: string; slug: string; name: string; characteristics: string[]; price: number; stock: number }>();
  const images: { productId: string; publicId: string; url: string }[] = [];
  const audit: { action: string; details: unknown }[] = [];
  // Un produit déjà en ligne, avec l'ancienne contenance et un prix qu'elle a pu changer.
  products.set('mousse-kinky', { id: 'p1', slug: 'mousse-kinky', name: 'Mousse Kinky', characteristics: ['Contenance : 250 ml'], price: 7000, stock: 12 });
  images.push({ productId: 'p1', publicId: options.sellerPhoto ? 'boutique/products/photo-de-la-vendeuse' : MOUSSE.images[0]!.publicId, url: 'https://old.example/mousse.webp' });
  const others = SEED_ROWS.filter((row) => row.slug !== 'mousse-kinky');
  // Le duo jaune et la gamme complète déjà en ligne affichent l'ancienne contenance de la Mousse Kinky (« Contenu : Mousse Kinky (250 ml) + … »).
  const oldSize = (lines: string[]) => lines.map((line) => (line.startsWith('Contenu') ? line.replace('300 ml', '250 ml') : line));
  others.forEach((row, index) => products.set(row.slug, { id: `o${index}`, slug: row.slug, name: row.name, characteristics: oldSize(row.characteristics), price: row.price, stock: 5 }));
  images.push({ productId: 'o-duo', publicId: 'boutique/products/duo-jaune-1', url: 'https://old.example/duo.webp' });
  for (const [slug, product] of products) if (slug === 'duo-jaune') product.id = 'o-duo';

  const tx = {
    product: {
      update: async ({ where, data }: { where: { id: string }; data: { name: string; characteristics: string[]; price: number } }) => {
        const product = [...products.values()].find((item) => item.id === where.id)!;
        Object.assign(product, { name: data.name, characteristics: data.characteristics, price: data.price });
      },
    },
    productImage: {
      deleteMany: async ({ where }: { where: { productId: string } }) => {
        for (let i = images.length - 1; i >= 0; i -= 1) if (images[i]!.productId === where.productId) images.splice(i, 1);
      },
      createMany: async ({ data }: { data: { productId: string; publicId: string; url: string }[] }) => void images.push(...data),
    },
  };
  const prisma = {
    category: { findUnique: async () => ({ id: 'c1' }), update: async () => ({}), create: async () => ({ id: 'c1' }) },
    product: { findMany: async () => [...products.values()].map(({ slug, id }) => ({ slug, id })), create: async () => ({}), update: tx.product.update,
      updateMany: async ({ where, data }: { where: { slug: string }; data: { sortOrder: number } }) => {
        const product = products.get(where.slug);
        if (product) Object.assign(product, data);
        return { count: product ? 1 : 0 };
      } },
    productImage: { findMany: async ({ where }: { where: { productId: string } }) => images.filter((image) => image.productId === where.productId), ...tx.productImage },
    adminAuditLog: {
      findMany: async ({ where }: { where: { action: string } }) => audit.filter((entry) => entry.action === where.action).map((entry) => ({ details: entry.details })),
      create: async ({ data }: { data: { action: string; details: unknown } }) => void audit.push(data),
    },
    $transaction: async (run: (client: typeof tx) => Promise<void>) => run(tx),
  } as unknown as PrismaClient;
  return { prisma, products, images, audit };
}

const savedEnv = { ...process.env };
const savedFetch = globalThis.fetch;
afterEach(() => {
  process.env = { ...savedEnv };
  globalThis.fetch = savedFetch;
});

describe('retouches du catalogue en production', () => {
  it('la liste est valide et contient la retouche Mousse Kinky 300 ml', () => {
    expect(patchListProblems()).toEqual([]);
    expect(CATALOGUE_PATCHES.map((patch) => patch.id)).toContain(PATCH);
    expect(CATALOGUE_PATCHES.map((patch) => patch.id)).toContain(PATCH_DUO);
    expect(AUDIT_ACTIONS).toContain('CATALOGUE_PATCH_APPLIED');
    expect(MOUSSE.characteristics.some((line) => line.includes('300 ml'))).toBe(true);
  });

  it('reconnaît les retouches déjà faites d’après le journal, et seulement elles', () => {
    expect(patchIdOf({ patch: PATCH, slugs: ['mousse-kinky'] })).toBe(PATCH);
    expect(patchIdOf(null)).toBeNull();
    expect(patchIdOf([PATCH])).toBeNull();
    expect(patchIdOf({ patch: 3 })).toBeNull();
    expect(pendingPatches([]).map((patch) => patch.id)).toEqual(CATALOGUE_PATCHES.map((patch) => patch.id));
    expect(pendingPatches([PATCH]).map((patch) => patch.id)).toEqual([PATCH_DUO, PATCH_ORDER]);
    expect(pendingPatches([PATCH, PATCH_DUO, PATCH_ORDER])).toEqual([]);
  });

  it('refuse un identifiant en double, mal formé, ou une retouche sans produit', () => {
    const base = { note: 'x' };
    expect(patchListProblems([{ ...base, id: 'oups', slugs: ['a'] }])).toHaveLength(1);
    expect(patchListProblems([{ ...base, id: '2026-12-10-a', slugs: ['a'] }, { ...base, id: '2026-12-10-a', slugs: ['b'] }])).toHaveLength(1);
    expect(patchListProblems([{ ...base, id: '2026-12-10-a', slugs: [] }])).toHaveLength(1);
  });

  it('réaligne SEULEMENT les produits nommés, une seule fois, sans toucher au stock ; la deuxième exécution ne fait rien', async () => {
    delete process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;
    const { prisma, products, images, audit } = fakeDatabase();
    const velvetBefore = { ...products.get('velvet')! };

    const first = await applyCataloguePatches(prisma);
    expect(first).toEqual({ applied: [PATCH, PATCH_DUO, PATCH_ORDER], retry: [] });
    const mousse = products.get('mousse-kinky')!;
    expect(mousse.characteristics.some((line) => line.includes('300 ml'))).toBe(true);
    expect(mousse.characteristics.some((line) => line.includes('250 ml'))).toBe(false);
    expect(mousse.stock).toBe(12); // le stock n'est jamais touché
    expect(images.find((image) => image.productId === 'p1')!.url).toBe(MOUSSE.images[0]!.path); // photo du dossier (fichier local sans Cloudinary)
    expect(products.get('velvet')).toEqual({ ...velvetBefore, sortOrder: 6 }); // seul son ordre change
    expect(audit).toHaveLength(3);
    expect(audit[0]!.action).toBe('CATALOGUE_PATCH_APPLIED');
    expect(audit.map((entry) => patchIdOf(entry.details))).toEqual([PATCH, PATCH_DUO, PATCH_ORDER]);

    // La vendeuse change ensuite le prix : un nouveau déploiement ne l'écrase pas.
    mousse.price = 6500;
    const second = await applyCataloguePatches(prisma);
    expect(second).toEqual({ applied: [], retry: [] });
    expect(products.get('mousse-kinky')!.price).toBe(6500);
    expect(audit).toHaveLength(3);
  });

  it('duo jaune et gamme complète : « Contenu » passe à Mousse Kinky (300 ml), la nouvelle photo du duo est enregistrée, le stock reste', async () => {
    delete process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;
    const { prisma, products, images } = fakeDatabase();
    const content = (slug: string) => products.get(slug)!.characteristics.find((line) => line.startsWith('Contenu'))!;
    expect(content('duo-jaune')).toContain('Mousse Kinky (250 ml)'); // état de départ : l'ancienne contenance, comme en ligne

    await applyCataloguePatches(prisma);
    expect(content('duo-jaune')).toBe('Contenu : Mousse Kinky (300 ml) + Elixir Wunter (50 ml)');
    expect(content('gamme-kinks-complete')).toContain('Mousse Kinky (300 ml)');
    expect(products.get('duo-jaune')!.stock).toBe(5);
    expect(images.find((image) => image.productId === 'o-duo')!.url).toBe(DUO.images[0]!.path); // photo du dossier : duo-jaune-1.webp
    expect(DUO.images[0]!.path).toContain('duo-jaune-1.webp');
  });

  it('le poids du colis du duo jaune suit la nouvelle contenance : Mousse Kinky 300 ml (380 g) + Elixir Wunter (110 g)', () => {
    expect(defaultPackedWeight('mousse-kinky')).toBe(380);
    expect(defaultPackedWeight('duo-jaune')).toBe(490);
  });

  it('si la photo ne part pas chez Cloudinary : textes réalignés, anciennes photos gardées, retouche NON marquée (retentée au déploiement suivant)', async () => {
    process.env.CLOUDINARY_CLOUD_NAME = 'demo';
    process.env.CLOUDINARY_API_KEY = 'key';
    process.env.CLOUDINARY_API_SECRET = 'secret';
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), { status: 401 })) as typeof fetch;
    const { prisma, products, images, audit } = fakeDatabase();

    const result = await applyCataloguePatches(prisma);
    expect(result.applied).toEqual([PATCH_ORDER]); // l’ordre ne dépend d’aucune photo
    expect(result.retry).toContain(PATCH);
    expect(products.get('mousse-kinky')!.characteristics.some((line) => line.includes('300 ml'))).toBe(true);
    expect(images.find((image) => image.productId === 'p1')!.url).toBe('https://old.example/mousse.webp');
    expect(audit.map((entry) => patchIdOf(entry.details))).toEqual([PATCH_ORDER]);
  });

  it('avec Cloudinary configuré, la nouvelle adresse de la photo est enregistrée et la retouche marquée', async () => {
    process.env.CLOUDINARY_CLOUD_NAME = 'demo';
    process.env.CLOUDINARY_API_KEY = 'key';
    process.env.CLOUDINARY_API_SECRET = 'secret';
    globalThis.fetch = (async () => new Response(JSON.stringify({ secure_url: 'https://res.cloudinary.com/demo/image/upload/v2/boutique/products/mousse-kinky-1.webp' }), { status: 200 })) as typeof fetch;
    const { prisma, images, audit } = fakeDatabase();

    const result = await applyCataloguePatches(prisma);
    expect(result.applied).toContain(PATCH);
    expect(images.find((image) => image.productId === 'p1')!.url).toContain('/v2/boutique/products/mousse-kinky-1.webp');
    expect(audit.map((entry) => patchIdOf(entry.details))).toContain(PATCH);
  });

  it('respecte les photos que la vendeuse a elle-même envoyées : texte réaligné, photos gardées', async () => {
    delete process.env.CLOUDINARY_CLOUD_NAME;
    const { prisma, products, images } = fakeDatabase({ sellerPhoto: true });
    expect((await applyCataloguePatches(prisma)).applied).toEqual([PATCH, PATCH_DUO, PATCH_ORDER]);
    expect(products.get('mousse-kinky')!.characteristics.some((line) => line.includes('300 ml'))).toBe(true);
    expect(images.find((image) => image.productId === 'p1')!.publicId).toBe('boutique/products/photo-de-la-vendeuse');
  });
});

describe('branchement au déploiement et à la ligne de commande', () => {
  const read = (file: string) => readFileSync(file, 'utf8');

  it('le seed applique les retouches en production (ou si CATALOGUE_PATCHES=1), après le catalogue, sans resynchroniser à chaque déploiement', () => {
    const seed = read('prisma/seed.ts');
    expect(seed).toContain("process.env.VERCEL_ENV === 'production' || process.env.CATALOGUE_PATCHES === '1'");
    expect(seed).toContain('await applyCataloguePatches(prisma);');
    expect(seed).not.toContain('syncSlugs'); // l'ancien réalignement à CHAQUE déploiement écrasait les prix retouchés par la vendeuse
    expect(seed.indexOf('await seedCatalogue(')).toBeLessThan(seed.indexOf('await applyCataloguePatches('));
  });

  it('la production lance bien le seed au déploiement, et une commande manuelle existe', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    expect(pkg.scripts['build:vercel']).toContain('prisma migrate deploy');
    expect(pkg.scripts['build:vercel']).toContain('prisma db seed');
    expect(pkg.scripts['db:patch:catalogue']).toBe('tsx prisma/seed-catalogue.ts --patches');
    expect(read('prisma/seed-catalogue.ts')).toContain("process.argv.includes('--patches')");
  });
});

