import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { productInputSchema } from '@/lib/validation/product.schema';
import { heroMediaCreateSchema } from '@/lib/validation/hero-media.schema';
import { embedUrl, embeddedVideo, isLinkPublicId, isTikTokShortLink, linkPublicId, parseVideoLink, type VideoLink } from '@/lib/video-link';
import { resolveVideoLink } from '@/server/integrations/video-link';

const read = (file: string) => readFileSync(path.join(__dirname, '..', '..', file), 'utf8');
const link = (raw: string, context: 'usage' | 'hero' = 'usage'): VideoLink => {
  const parsed = parseVideoLink(raw, context);
  if (!parsed.ok) throw new Error(`${raw} : ${parsed.error}`);
  return parsed.link;
};

describe('liens vidéo : reconnaissance', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s', 'youtube', 'dQw4w9WgXcQ', 'landscape'],
    ['https://youtu.be/dQw4w9WgXcQ?si=abc', 'youtube', 'dQw4w9WgXcQ', 'landscape'],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube', 'dQw4w9WgXcQ', 'landscape'],
    ['https://www.youtube.com/shorts/abcdefghijk', 'youtube', 'abcdefghijk', 'portrait'],
    ['https://www.tiktok.com/@meera.kinks/video/7312345678901234567?is_from_webapp=1', 'tiktok', '7312345678901234567', 'portrait'],
    ['https://www.facebook.com/watch/?v=123456789&fbclid=XYZ', 'facebook', undefined, undefined],
    ['https://www.instagram.com/reel/C1abcDEF_-/?igsh=xyz', 'instagram', 'C1abcDEF_-', 'portrait'],
    ['https://vimeo.com/123456789', 'vimeo', '123456789', 'landscape'],
    ['https://exemple.test/videos/mousse.mp4?x=1', 'file', undefined, undefined],
  ])('%s', (raw, provider, id, orientation) => {
    const parsed = link(raw);
    expect(parsed.provider).toBe(provider);
    if (id) expect(parsed.id).toBe(id);
    if (orientation) expect(parsed.orientation).toBe(orientation);
  });

  it('nettoie l’adresse : plus de suivi publicitaire', () => {
    expect(link('https://www.facebook.com/watch/?v=123456789&fbclid=XYZ').url).not.toContain('fbclid');
    expect(link('https://www.tiktok.com/@a/video/7312345678901234567?is_from_webapp=1').url).not.toContain('is_from_webapp');
    expect(link('https://youtu.be/dQw4w9WgXcQ?si=abc').url).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  });

  it('refuse ce qui n’est pas sûr ou pas pris en charge, avec un message en français', () => {
    for (const raw of ['', 'pas un lien', 'javascript:alert(1)', 'http://youtu.be/dQw4w9WgXcQ', 'https://evil.test/watch?v=dQw4w9WgXcQ', 'https://user:pw@youtube.com/watch?v=dQw4w9WgXcQ']) {
      const parsed = parseVideoLink(raw);
      expect(parsed.ok, raw).toBe(false);
      if (!parsed.ok) expect(parsed.message.length).toBeGreaterThan(10);
    }
    const insecure = parseVideoLink('http://youtu.be/dQw4w9WgXcQ');
    expect(insecure.ok ? '' : insecure.error).toBe('insecure');
  });

  it('un lien court TikTok est reconnu comme tel (à suivre côté serveur)', () => {
    expect(isTikTokShortLink('https://vm.tiktok.com/ZMabc123/')).toBe(true);
    expect(isTikTokShortLink('https://www.tiktok.com/@a/video/7312345678901234567')).toBe(false);
  });

  it('accueil : Instagram refusé (il ne démarre pas tout seul), les autres acceptés', () => {
    const insta = parseVideoLink('https://www.instagram.com/reel/C1abcDEF_-/', 'hero');
    expect(insta.ok ? '' : insta.error).toBe('hero');
    for (const raw of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.tiktok.com/@a/video/7312345678901234567', 'https://vimeo.com/123456789', 'https://exemple.test/a.mp4']) {
      expect(parseVideoLink(raw, 'hero').ok, raw).toBe(true);
    }
  });
});

describe('liens vidéo : adresse intégrée', () => {
  it('YouTube : domaine sans cookie ; l’accueil démarre seul, sans son, en boucle, sans commandes', () => {
    const youtube = link('https://youtu.be/dQw4w9WgXcQ');
    expect(embedUrl(youtube, 'usage')).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
    const hero = embedUrl(youtube, 'hero')!;
    for (const part of ['autoplay=1', 'mute=1', 'loop=1', 'playlist=dQw4w9WgXcQ', 'controls=0']) expect(hero).toContain(part);
    expect(embedUrl(youtube, 'usage')).not.toContain('autoplay');
  });

  it('TikTok, Facebook, Vimeo, Instagram : chacun sur son propre domaine', () => {
    expect(embedUrl(link('https://www.tiktok.com/@a/video/7312345678901234567'))).toMatch(/^https:\/\/www\.tiktok\.com\/player\/v1\/7312345678901234567\?/);
    expect(embedUrl(link('https://www.facebook.com/watch/?v=123456789'))).toMatch(/^https:\/\/www\.facebook\.com\/plugins\/video\.php\?href=/);
    expect(embedUrl(link('https://vimeo.com/123456789'))).toMatch(/^https:\/\/player\.vimeo\.com\/video\/123456789/);
    expect(embedUrl(link('https://www.instagram.com/reel/C1abcDEF_-/'))).toBe('https://www.instagram.com/reel/C1abcDEF_-/embed/');
    expect(embedUrl(link('https://www.tiktok.com/@a/video/7312345678901234567'), 'hero')).toContain('autoplay=1');
  });

  it('un fichier vidéo n’est pas intégré : le lecteur du navigateur s’en charge', () => {
    expect(embedUrl(link('https://exemple.test/a.mp4'))).toBeNull();
    expect(embeddedVideo('https://exemple.test/a.mp4')).toBeNull();
    expect(embeddedVideo('https://res.cloudinary.com/demo/video/upload/v1/boutique/videos/x.mp4')).toBeNull();
    expect(embeddedVideo(null)).toBeNull();
    expect(embeddedVideo('https://youtu.be/dQw4w9WgXcQ')?.provider).toBe('youtube');
  });

  it('toute adresse intégrée appartient à une plateforme autorisée par la politique de sécurité', () => {
    const allowed = /^https:\/\/(www\.youtube-nocookie\.com|www\.tiktok\.com|www\.facebook\.com|www\.instagram\.com|player\.vimeo\.com)\//;
    for (const raw of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.tiktok.com/@a/video/7312345678901234567', 'https://www.facebook.com/watch/?v=1', 'https://www.instagram.com/reel/C1abc/', 'https://vimeo.com/123456789/abcdef1234']) {
      expect(embedUrl(link(raw)), raw).toMatch(allowed);
    }
  });

  it('identifiant « link: » : reconnu, jamais celui d’un fichier Cloudinary', () => {
    const id = linkPublicId(link('https://youtu.be/dQw4w9WgXcQ'));
    expect(id).toBe('link:youtube:dQw4w9WgXcQ');
    expect(isLinkPublicId(id)).toBe(true);
    expect(isLinkPublicId('boutique/hero/abc')).toBe(false);
    expect(isLinkPublicId(null)).toBe(false);
  });
});

describe('liens vidéo : formulaires', () => {
  const heroBase = { kind: 'VIDEO' as const, label: 'Noël 2026' };

  it('héro : un lien est accepté sans identifiant et reçoit un identifiant « link: » calculé ici', () => {
    const parsed = heroMediaCreateSchema.parse({ ...heroBase, url: 'https://youtu.be/dQw4w9WgXcQ?si=abc' });
    expect(parsed.url).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(parsed.publicId).toBe('link:youtube:dQw4w9WgXcQ');
  });

  it('héro : le navigateur ne peut pas fournir un identifiant « link: », ni coller une image, ni Instagram, ni une page quelconque', () => {
    expect(heroMediaCreateSchema.safeParse({ ...heroBase, url: 'https://youtu.be/dQw4w9WgXcQ', publicId: 'link:youtube:x' }).success).toBe(false);
    expect(heroMediaCreateSchema.safeParse({ kind: 'IMAGE', label: 'Noël', url: 'https://exemple.test/a.jpg' }).success).toBe(false);
    expect(heroMediaCreateSchema.safeParse({ ...heroBase, url: 'https://www.instagram.com/reel/C1abc/' }).success).toBe(false);
    expect(heroMediaCreateSchema.safeParse({ ...heroBase, url: 'https://evil.test/page' }).success).toBe(false);
  });

  it('héro : un fichier Cloudinary garde son identifiant', () => {
    const parsed = heroMediaCreateSchema.parse({ ...heroBase, url: 'https://res.cloudinary.com/demo/video/upload/v1/boutique/hero/x.mp4', publicId: 'boutique/hero/x' });
    expect(parsed.publicId).toBe('boutique/hero/x');
  });

  it('produit : la vidéo d’utilisation accepte un lien (sans identifiant), refuse un faux lien ou un identifiant « link: »', () => {
    const base = { name: 'Mousse', description: 'Un soin.', characteristics: [], price: 5000, stock: 30, status: 'DRAFT', images: [] };
    const shape = (usageVideo: unknown) => ({ ...base, usageVideo });
    const ok = productInputSchema.safeParse(shape({ url: 'https://www.tiktok.com/@a/video/7312345678901234567?is_from_webapp=1' }));
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.usageVideo).toEqual({ url: 'https://www.tiktok.com/@a/video/7312345678901234567', publicId: null });
    expect(productInputSchema.safeParse(shape({ url: 'https://evil.test/page' })).success).toBe(false);
    expect(productInputSchema.safeParse(shape({ url: 'https://youtu.be/dQw4w9WgXcQ', publicId: 'link:youtube:x' })).success).toBe(false);
  });
});

describe('liens vidéo : TikTok court suivi côté serveur', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('suit le lien court vers tiktok.com seulement, puis accepte la vidéo', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string | URL) => {
      calls.push(String(url));
      return new Response(null, { status: 301, headers: { location: 'https://www.tiktok.com/@a/video/7312345678901234567?_r=1' } });
    });
    const resolved = await resolveVideoLink('https://vm.tiktok.com/ZMabc123/', 'usage');
    expect(resolved.provider).toBe('tiktok');
    expect(resolved.id).toBe('7312345678901234567');
    expect(calls).toEqual(['https://vm.tiktok.com/ZMabc123/']);
  });

  it('refuse une redirection vers un autre domaine (pas de requête vers un site quelconque)', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string | URL) => {
      calls.push(String(url));
      return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data' } });
    });
    await expect(resolveVideoLink('https://vm.tiktok.com/ZMabc123/', 'usage')).rejects.toMatchObject({ status: 422 });
    expect(calls).toHaveLength(1);
  });

  it('un lien normal n’appelle aucun réseau', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const resolved = await resolveVideoLink('https://youtu.be/dQw4w9WgXcQ', 'usage');
    expect(resolved.provider).toBe('youtube');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('liens vidéo : branchement', () => {
  it('l’admin a la zone de dépôt ET le champ lien pour la vidéo d’utilisation et pour le héro', () => {
    for (const file of ['src/components/admin/VideoUploader.tsx', 'src/components/admin/HeroManager.tsx']) {
      const source = read(file);
      expect(source, file).toContain('<VideoDropZone');
      expect(source, file).toContain('<VideoLinkField');
    }
    expect(read('src/components/admin/VideoDropZone.tsx')).toContain('onDrop');
    expect(read('src/components/admin/VideoLinkField.tsx')).toContain('adminApi.videoLinks.check');
  });

  it('le site lit les liens : fiche produit (cadre) et accueil (cadre sans commandes)', () => {
    expect(read('src/components/shop/FicheSections.tsx')).toContain('<EmbedFrame');
    expect(read('src/components/shop/LandingSections.tsx')).toContain('<HeroEmbed');
  });

  it('la route de vérification est réservée à l’admin, même origine', () => {
    const route = read('src/app/api/v1/admin/video-link/route.ts');
    expect(route).toContain('assertSameOrigin');
    expect(route).toContain('requireAdminApi');
  });
});
