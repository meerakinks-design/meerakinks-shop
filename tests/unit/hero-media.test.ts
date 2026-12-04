import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLOUDINARY_HERO_FOLDER, UPLOAD_KINDS, UPLOAD_RESOURCE_TYPES, UPLOAD_SETTINGS } from '@/lib/constants/images';
import { DEFAULT_HERO_POSTER, HERO_STATUS_LABELS, heroMediaStatus, parseHeroDay, pickHeroMedia, toHeroDay } from '@/lib/shop/hero-media';
import { heroMediaCreateSchema, heroMediaUpdateSchema } from '@/lib/validation/hero-media.schema';

const read = (file: string) => readFileSync(path.join(__dirname, '..', '..', file), 'utf8');
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const media = (over: Partial<{ isActive: boolean; startsOn: Date | null; endsOn: Date | null; createdAt: Date; id: string }> = {}) => ({
  id: 'a',
  isActive: true,
  startsOn: null,
  endsOn: null,
  createdAt: day('2026-11-01'),
  ...over,
});

describe('héro modifiable : quel média s’affiche', () => {
  it('désactivé, programmé, en cours, terminé', () => {
    const now = new Date('2026-12-20T10:00:00Z');
    expect(heroMediaStatus(media({ isActive: false }), now)).toBe('off');
    expect(heroMediaStatus(media({ startsOn: day('2026-12-24') }), now)).toBe('scheduled');
    expect(heroMediaStatus(media({ startsOn: day('2026-12-15'), endsOn: day('2026-12-26') }), now)).toBe('live');
    expect(heroMediaStatus(media({ endsOn: day('2026-12-19') }), now)).toBe('ended');
    expect(heroMediaStatus(media(), now)).toBe('live');
  });

  it('le dernier jour est inclus, le lendemain non', () => {
    const range = media({ startsOn: day('2026-12-24'), endsOn: day('2026-12-26') });
    expect(heroMediaStatus(range, new Date('2026-12-26T23:59:59Z'))).toBe('live');
    expect(heroMediaStatus(range, new Date('2026-12-27T00:00:00Z'))).toBe('ended');
    expect(heroMediaStatus(range, new Date('2026-12-23T23:59:59Z'))).toBe('scheduled');
    expect(heroMediaStatus(range, new Date('2026-12-24T00:00:00Z'))).toBe('live');
  });

  it('plusieurs médias : le plus récent parmi ceux qui sont en cours ; aucun en cours = l’affiche d’origine (null)', () => {
    const now = new Date('2026-12-28T10:00:00Z');
    const noel = media({ id: 'noel', startsOn: day('2026-12-15'), endsOn: day('2026-12-26'), createdAt: day('2026-11-20') });
    const nouvelAn = media({ id: 'an', startsOn: day('2026-12-27'), endsOn: day('2027-01-02'), createdAt: day('2026-11-25') });
    const saintValentin = media({ id: 'sv', startsOn: day('2027-02-10'), endsOn: day('2027-02-14'), createdAt: day('2026-11-30') });
    expect(pickHeroMedia([noel, nouvelAn, saintValentin], now)?.id).toBe('an');
    expect(pickHeroMedia([noel, saintValentin], now)).toBeNull();
    expect(pickHeroMedia([], now)).toBeNull();
    expect(pickHeroMedia([media({ id: 'x', isActive: false })], now)).toBeNull();
    const both = [media({ id: 'vieux', createdAt: day('2026-10-01') }), media({ id: 'recent', createdAt: day('2026-11-10') })];
    expect(pickHeroMedia(both, now)?.id).toBe('recent');
  });

  it('libellés de statut et jour de saisie', () => {
    expect(HERO_STATUS_LABELS).toEqual({ live: 'Affiché maintenant', scheduled: 'Programmé', ended: 'Terminé', off: 'Désactivé' });
    expect(parseHeroDay('')).toBeNull();
    expect(parseHeroDay(null)).toBeNull();
    expect(parseHeroDay('2026-12-24')?.toISOString()).toBe('2026-12-24T00:00:00.000Z');
    expect(parseHeroDay('2026-02-30')).toBeUndefined();
    expect(parseHeroDay('24/12/2026')).toBeUndefined();
    expect(toHeroDay(day('2026-12-24'))).toBe('2026-12-24');
    expect(toHeroDay(null)).toBe('');
  });

  it('l’affiche d’origine est conservée', () => {
    expect(DEFAULT_HERO_POSTER.src).toBe('/stage/hero2.webp');
    expect(read('src/components/shop/LandingSections.tsx')).toContain('DEFAULT_HERO_POSTER.src');
  });
});

describe('héro : ce que le serveur accepte', () => {
  it('création : image ou vidéo, un nom d’événement obligatoire', () => {
    const ok = heroMediaCreateSchema.safeParse({ kind: 'VIDEO', url: 'https://res.cloudinary.com/demo/video/upload/v1/boutique/hero/noel.mp4', publicId: 'boutique/hero/noel', label: 'Noël 2026' });
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data.alt).toBeTruthy();
    expect(heroMediaCreateSchema.safeParse({ kind: 'GIF', url: 'https://x.test/a.gif', publicId: 'a', label: 'Noël' }).success).toBe(false);
    expect(heroMediaCreateSchema.safeParse({ kind: 'IMAGE', url: 'https://x.test/a.png', publicId: 'a', label: '' }).success).toBe(false);
  });

  it('mise à jour : dates en texte, fin pas avant le début, date impossible refusée', () => {
    const base = { label: 'Noël', alt: 'Visuel de Noël', isActive: true };
    const ok = heroMediaUpdateSchema.parse({ ...base, startsOn: '2026-12-15', endsOn: '2026-12-26' });
    expect(ok.startsOn?.toISOString()).toBe('2026-12-15T00:00:00.000Z');
    expect(heroMediaUpdateSchema.parse({ ...base, startsOn: null, endsOn: '' }).endsOn).toBeNull();
    expect(heroMediaUpdateSchema.safeParse({ ...base, startsOn: '2026-12-26', endsOn: '2026-12-15' }).success).toBe(false);
    expect(heroMediaUpdateSchema.safeParse({ ...base, startsOn: '2026-02-30', endsOn: null }).success).toBe(false);
  });
});

describe('héro : envoi chez Cloudinary', () => {
  it('deux types d’envoi à part, dans le dossier du héro : image/GIF et vidéo', () => {
    expect(UPLOAD_KINDS).toContain('hero');
    expect(UPLOAD_KINDS).toContain('hero-video');
    expect(UPLOAD_SETTINGS.hero.folder).toBe(CLOUDINARY_HERO_FOLDER);
    expect(UPLOAD_SETTINGS['hero-video'].folder).toBe(CLOUDINARY_HERO_FOLDER);
    expect(UPLOAD_SETTINGS.hero.allowedFormats).toContain('gif');
    expect(UPLOAD_SETTINGS['hero-video'].allowedFormats).toBe('webm,mp4,mov');
    expect(UPLOAD_RESOURCE_TYPES.hero).toBe('image');
    expect(UPLOAD_RESOURCE_TYPES['hero-video']).toBe('video');
  });

  it('le service vérifie que le média vient de NOTRE Cloudinary, supprime le fichier avec la ligne et rafraîchit la landing', () => {
    const service = read('src/server/services/hero-media.service.ts');
    expect(service).toContain('isOwnCloudinaryVideo');
    expect(service).toContain('isOwnCloudinaryImage');
    expect(service).toContain("row.kind === 'VIDEO' ? 'video' : 'image'");
    expect(service).toContain('refreshLanding()');
    expect(service).toContain('isActive: false'); // un média ajouté n'est pas publié tout seul
  });

  it('routes réservées au back-office, même origine exigée', () => {
    for (const file of ['src/app/api/v1/admin/hero/route.ts', 'src/app/api/v1/admin/hero/[id]/route.ts']) {
      const route = read(file);
      expect(route, file).toContain('requireAdminApi');
      expect(route, file).toContain('assertSameOrigin');
    }
  });
});

describe('héro : écran et page publique', () => {
  it('l’écran propose le téléversement avec progression, succès et erreur, les dates, l’activation et la suppression', () => {
    const manager = read('src/components/admin/HeroManager.tsx');
    for (const expected of ['uploadMediaWithProgress', '<progress', 'role="status"', 'role="alert"', 'type="date"', 'Afficher sur l’accueil', 'Affiche d’origine', 'Toujours là', 'adminApi.hero.remove']) {
      expect(manager, expected).toContain(expected);
    }
    expect(read('src/components/admin/AdminNav.tsx')).toContain("href: '/admin/hero'");
  });

  it('la landing lit le média en cours ; la vidéo démarre sans son, en boucle, et respecte « réduire les animations »', () => {
    expect(read('src/app/(boutique)/page.tsx')).toContain('media={heroMedia}');
    const video = read('src/components/shop/HeroVideo.tsx');
    for (const expected of ['autoPlay', 'muted', 'loop', 'playsInline', 'prefers-reduced-motion']) expect(video, expected).toContain(expected);
    expect(read('src/styles/stage.css')).toMatch(/\.hero-poster-video \{[^}]*aspect-ratio: 3 \/ 4/);
  });

  it('migration : deux colonnes de vidéo, le type et la table du héro', () => {
    const sql = read('prisma/migrations/20261201000000_usage_video_and_hero_media/migration.sql');
    for (const expected of ['"usageVideoUrl"', '"usageVideoPublicId"', 'CREATE TYPE "HeroMediaKind"', 'CREATE TABLE "HeroMedia"', 'HeroMedia_publicId_key']) expect(sql, expected).toContain(expected);
    expect(sql).not.toMatch(/\b(DROP|DELETE|UPDATE)\b/i);
  });
});
