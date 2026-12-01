import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { BundleSections, UsageVideo } from '@/components/shop/FicheSections';
import { ProductFiche, type FicheProduct } from '@/components/shop/ProductFiche';
import { cloudinaryVideoPoster, cloudinaryVideoSrc, cloudinaryVideoTransform } from '@/lib/cloudinary-url';
import { CLOUDINARY_VIDEO_FOLDER } from '@/lib/constants/images';
import { SEED_ROWS, findEntry, relatedOfferSlugs, type FicheCardRow } from '@/lib/shop/catalogue';
import { parseSheet } from '@/lib/shop/product-sheet';
import { productInputSchema } from '@/lib/validation/product.schema';

process.env.DATABASE_URL = 'postgresql://u:p@localhost:5432/db';
process.env.CLOUDINARY_CLOUD_NAME = 'demo';
process.env.CLOUDINARY_API_KEY = '123456789012345';
process.env.CLOUDINARY_API_SECRET = 'secret-de-test';

const read = (file: string) => readFileSync(path.join(__dirname, '..', '..', file), 'utf8');
const VIDEO = 'https://res.cloudinary.com/demo/video/upload/v1700000000/boutique/videos/mousse.mp4';
const seedRow = (slug: string) => SEED_ROWS.find((row) => row.slug === slug)!;
const cardRow = (slug: string, extra: Partial<FicheCardRow> = {}): FicheCardRow => {
  const row = seedRow(slug);
  return { id: `id-${slug}`, slug, name: row.name, price: row.price, salePrice: row.salePrice, characteristics: row.characteristics, image: null, ...extra };
};
const product = (slug: string, extra: Partial<FicheProduct> = {}): FicheProduct => {
  const row = seedRow(slug);
  return { slug, name: row.name, description: row.description, price: row.price, salePrice: row.salePrice, characteristics: row.characteristics, usageAdvice: row.usageAdvice, images: [], ...extra };
};
const soon = <p>Commande bientôt disponible.</p>;

describe('vidéo d’utilisation : adresses Cloudinary', () => {
  it('insère la transformation dans une adresse /video/upload/, jamais dans une autre', () => {
    expect(cloudinaryVideoTransform(VIDEO, 'q_auto')).toBe('https://res.cloudinary.com/demo/video/upload/q_auto/v1700000000/boutique/videos/mousse.mp4');
    expect(cloudinaryVideoTransform('https://exemple.test/a.mp4', 'q_auto')).toBe('https://exemple.test/a.mp4');
  });
  it('vidéo allégée et image d’attente en JPG', () => {
    expect(cloudinaryVideoSrc(VIDEO, 640)).toContain('/video/upload/f_auto,q_auto,c_limit,w_640/');
    const poster = cloudinaryVideoPoster(VIDEO, 640);
    expect(poster).toContain('so_0,f_jpg');
    expect(poster.endsWith('/mousse.jpg')).toBe(true);
  });
});

describe('vidéo d’utilisation : formulaire et serveur', () => {
  it('le schéma produit accepte une vidéo (ou aucune)', () => {
    const base = { name: 'Mousse', description: 'Un soin.', characteristics: [], price: 5000, stock: 30, status: 'DRAFT', images: [] };
    const withVideo = productInputSchema.parse({ ...base, usageVideo: { url: VIDEO, publicId: 'boutique/videos/mousse' } });
    expect(withVideo.usageVideo).toEqual({ url: VIDEO, publicId: 'boutique/videos/mousse' });
    expect(productInputSchema.parse(base).usageVideo).toBeNull();
    expect(productInputSchema.parse({ ...base, usageVideo: null }).usageVideo).toBeNull();
    expect(productInputSchema.safeParse({ ...base, usageVideo: { url: 'pas une adresse', publicId: 'x' } }).success).toBe(false);
  });

  describe('contrôle d’appartenance', () => {
    let cloudinary: typeof import('@/server/integrations/cloudinary');
    beforeAll(async () => {
      cloudinary = await import('@/server/integrations/cloudinary');
    });
    it('n’accepte qu’une vidéo de NOTRE compte, dans le dossier des vidéos', () => {
      const ok = { url: VIDEO, publicId: 'boutique/videos/mousse' };
      expect(cloudinary.isOwnCloudinaryVideo(ok, 'demo', CLOUDINARY_VIDEO_FOLDER)).toBe(true);
      expect(cloudinary.isOwnCloudinaryVideo(ok, 'autre-compte', CLOUDINARY_VIDEO_FOLDER)).toBe(false);
      expect(cloudinary.isOwnCloudinaryVideo({ ...ok, publicId: 'boutique/products/mousse' }, 'demo', CLOUDINARY_VIDEO_FOLDER)).toBe(false);
      expect(cloudinary.isOwnCloudinaryVideo({ url: VIDEO.replace('/video/', '/image/'), publicId: ok.publicId }, 'demo', CLOUDINARY_VIDEO_FOLDER)).toBe(false);
      expect(cloudinary.isOwnCloudinaryVideo({ url: 'https://evil.test/demo/video/upload/boutique/videos/mousse.mp4', publicId: ok.publicId }, 'demo', CLOUDINARY_VIDEO_FOLDER)).toBe(false);
      // une photo n'est pas une vidéo
      expect(cloudinary.isOwnCloudinaryImage({ url: VIDEO, publicId: ok.publicId }, 'demo', CLOUDINARY_VIDEO_FOLDER)).toBe(false);
    });
  });

  it('le service enregistre la vidéo, supprime l’ancienne quand elle change et celle d’un produit supprimé', () => {
    const service = read('src/server/services/products.service.ts');
    expect(service).toContain('assertVideoIsOurs(data.usageVideo)');
    expect(service).toContain('usageVideoUrl: data.usageVideo?.url ?? null');
    expect(service).toContain("deleteCloudinaryAssets([existing.usageVideoPublicId], 'video')");
    expect(service).toContain("deleteCloudinaryAssets([product.usageVideoPublicId], 'video')");
  });

  it('l’envoi montre la progression, le succès et l’erreur, et vérifie format et taille avant d’envoyer', () => {
    const uploader = read('src/components/admin/VideoUploader.tsx');
    for (const expected of ['uploadMediaWithProgress', '<progress', '✓ Vidéo envoyée', 'role="alert"', 'MAX_VIDEO_BYTES', 'format refusé', 'Retirer la vidéo']) expect(uploader, expected).toContain(expected);
    expect(read('src/components/admin/ProductForm.tsx')).toContain('<VideoUploader');
    expect(read('src/lib/cloudinary-client.ts')).toContain('request.upload.onprogress');
  });
});

describe('vidéo d’utilisation : la fiche', () => {
  it('un soin sans vidéo n’affiche rien de plus', () => {
    expect(renderToStaticMarkup(<ProductFiche product={product('mousse-kinky')} order={soon} />)).not.toContain('fiche-video');
  });

  it('un soin avec vidéo : section « Voir comment l’utiliser » en bas, vidéo à la demande avec image d’attente', () => {
    const page = renderToStaticMarkup(<ProductFiche product={product('mousse-kinky', { usageVideoUrl: VIDEO })} order={soon} />);
    expect(page).toContain('fiche-video');
    expect(page).toContain('Voir comment l’utiliser');
    expect(page).toContain('preload="none"');
    expect(page).toContain('poster="https://res.cloudinary.com/demo/video/upload/so_0,f_jpg');
    expect(page).toContain('controls');
    expect(page.indexOf('fiche-video')).toBeGreaterThan(page.indexOf('fiche-steps'));
    expect(page.indexOf('fiche-video')).toBeGreaterThan(page.indexOf('fiche-about'));
  });

  it('une offre avec sa propre vidéo l’affiche', () => {
    const entry = findEntry('duo-jaune')!;
    const components = ['mousse-kinky', 'elixir-wunter'].map((slug) => cardRow(slug));
    const page = renderToStaticMarkup(<ProductFiche product={product('duo-jaune', { usageVideoUrl: VIDEO })} components={components} offers={relatedOfferSlugs(entry).map((slug) => cardRow(slug))} order={soon} />);
    expect(page).toContain('Voir comment utiliser cette offre');
    expect(page).toContain(VIDEO.replace('/upload/', '/upload/f_auto,q_auto,c_limit,w_960/'));
  });

  it('UsageVideo : une vidéo accessible (nom lu par les lecteurs d’écran)', () => {
    const html = renderToStaticMarkup(<UsageVideo url={VIDEO} name="Mousse Kinky" title="Voir comment l’utiliser" />);
    expect(html).toContain('aria-label="Vidéo d’utilisation : Mousse Kinky"');
  });
});

describe('duos et gamme complète : le mode d’emploi de chaque soin', () => {
  const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

  it('un duo affiche le mode d’emploi de ses deux soins (étapes numérotées), avec un lien vers chaque fiche', () => {
    const entry = findEntry('duo-orange')!;
    const slugs = 'contains' in entry ? entry.contains : [];
    expect(slugs).toHaveLength(2);
    const sheet = parseSheet(seedRow('duo-orange').characteristics, null);
    const html = renderToStaticMarkup(<BundleSections components={slugs.map((slug) => cardRow(slug))} sheet={sheet} entry={entry} />);
    expect(html).toContain('Comment utiliser chaque soin');
    expect((html.match(/class="fiche-howto-item"/g) ?? []).length).toBe(2);
    for (const slug of slugs) {
      expect(html).toContain(`href="/produit/${slug}"`);
      const steps = parseSheet(seedRow(slug).characteristics, seedRow(slug).usageAdvice).usage;
      expect(steps.length).toBeGreaterThan(0);
      expect(html).toContain(escape(steps[0]!));
    }
  });

  it('la gamme complète affiche les six', () => {
    const entry = findEntry('gamme-kinks-complete')!;
    const slugs = 'contains' in entry ? entry.contains : [];
    const sheet = parseSheet(seedRow('gamme-kinks-complete').characteristics, null);
    const html = renderToStaticMarkup(<BundleSections components={slugs.map((slug) => cardRow(slug))} sheet={sheet} entry={entry} />);
    expect((html.match(/class="fiche-howto-item"/g) ?? []).length).toBe(6);
  });

  it('le mode d’emploi modifié dans l’admin prime sur celui du dossier, et la vidéo du soin est proposée', () => {
    const entry = findEntry('duo-jaune')!;
    const sheet = parseSheet(seedRow('duo-jaune').characteristics, null);
    const edited = cardRow('mousse-kinky', { usageAdvice: 'Étape modifiée par la vendeuse.', usageVideoUrl: VIDEO });
    const html = renderToStaticMarkup(<BundleSections components={[edited, cardRow('elixir-wunter')]} sheet={sheet} entry={entry} />);
    expect(html).toContain('Étape modifiée par la vendeuse.');
    expect(html).toContain('Voir la vidéo');
    expect(html).toContain('fiche-howto-video');
  });
});
