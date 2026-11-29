import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Testimonials } from '@/components/shop/LandingSections';
import { LANDING } from '@/content/landing';
import { MAX_TESTIMONIALS } from '@/lib/constants/images';
import { AUTOPLAY_INTERVAL_MS, fitsWithoutScrolling, slideTarget } from '@/lib/shop/slider';
import { DEFAULT_TESTIMONIAL_ALT, testimonialCreateSchema, testimonialOrderSchema, testimonialUpdateSchema } from '@/lib/validation/testimonial.schema';

const GOOD = { url: 'https://res.cloudinary.com/demo/image/upload/v1/boutique/testimonials/a1.png', publicId: 'boutique/testimonials/a1' };

describe('validation des témoignages', () => {
  it('accepte une capture déposée chez Cloudinary et lui donne une description par défaut', () => {
    expect(testimonialCreateSchema.parse(GOOD)).toEqual({ ...GOOD, alt: DEFAULT_TESTIMONIAL_ALT });
  });
  it('refuse une adresse invalide, une description trop courte ou trop longue, et tout champ inattendu', () => {
    expect(testimonialCreateSchema.safeParse({ ...GOOD, url: 'pas-une-adresse' }).success).toBe(false);
    expect(testimonialCreateSchema.safeParse({ ...GOOD, alt: 'a' }).success).toBe(false);
    expect(testimonialCreateSchema.safeParse({ ...GOOD, alt: 'x'.repeat(126) }).success).toBe(false);
    expect(testimonialCreateSchema.safeParse({ ...GOOD, isPublished: true }).success).toBe(false);
  });
  it('la modification demande la description et l’affichage', () => {
    expect(testimonialUpdateSchema.parse({ alt: '  Message de Awa  ', isPublished: false })).toEqual({ alt: 'Message de Awa', isPublished: false });
    expect(testimonialUpdateSchema.safeParse({ alt: 'Message' }).success).toBe(false);
  });
  it('le rangement refuse une liste vide ou un identifiant en double', () => {
    expect(testimonialOrderSchema.parse({ ids: ['a', 'b'] }).ids).toEqual(['a', 'b']);
    expect(testimonialOrderSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(testimonialOrderSchema.safeParse({ ids: ['a', 'a'] }).success).toBe(false);
  });
});

describe('défilement du slide', () => {
  const metrics = { clientWidth: 300, scrollWidth: 1000, step: 200 };
  it('avance d’une diapositive à la fois, sans dépasser la fin', () => {
    expect(slideTarget({ ...metrics, scrollLeft: 0 }, 1)).toBe(200);
    expect(slideTarget({ ...metrics, scrollLeft: 600 }, 1)).toBe(700);
  });
  it('boucle : « suivant » à la fin revient au début, « précédent » au début saute à la fin', () => {
    expect(slideTarget({ ...metrics, scrollLeft: 700 }, 1)).toBe(0);
    expect(slideTarget({ ...metrics, scrollLeft: 698 }, 1)).toBe(0); // tolérance d'arrondi du navigateur
    expect(slideTarget({ ...metrics, scrollLeft: 0 }, -1)).toBe(700);
    expect(slideTarget({ ...metrics, scrollLeft: 300 }, -1)).toBe(100);
    expect(slideTarget({ ...metrics, scrollLeft: 100 }, -1)).toBe(0);
  });
  it('sait quand tout tient dans la largeur (ni flèches ni lecture automatique)', () => {
    expect(fitsWithoutScrolling({ clientWidth: 600, scrollWidth: 600 })).toBe(true);
    expect(fitsWithoutScrolling({ clientWidth: 300, scrollWidth: 1000 })).toBe(false);
  });
  it('avance toutes les quelques secondes, ni trop vite ni trop lentement', () => {
    expect(AUTOPLAY_INTERVAL_MS).toBeGreaterThanOrEqual(3000);
    expect(AUTOPLAY_INTERVAL_MS).toBeLessThanOrEqual(8000);
  });
});

describe('section Témoignages de la landing', () => {
  const items = [1, 2, 3, 4].map((n) => ({ id: `t${n}`, url: `https://res.cloudinary.com/demo/image/upload/v1/boutique/testimonials/c${n}.png`, alt: `Capture ${n}` }));

  it('n’affiche rien tant qu’aucune capture n’est publiée ET qu’aucun retour écrit n’existe', () => {
    expect(renderToStaticMarkup(<Testimonials items={[]} feedback={[]} />)).toBe('');
  });

  it('affiche les retours écrits même sans aucune capture publiée (ils ne dépendent pas de l’envoi des captures)', () => {
    const html = renderToStaticMarkup(<Testimonials items={[]} />);
    expect(html).toContain('id="temoignages"');
    expect(html).toContain('class="voice-card"');
    expect(html).not.toContain('testi-track');
  });

  it('affiche un titre, un slide accessible avec une diapositive par capture, et les flèches gauche et droite', () => {
    const html = renderToStaticMarkup(<Testimonials items={items} />);
    expect(html).toContain('id="temoignages"');
    expect(html).toContain('Les retours de nos clientes.');
    expect(html).toContain('aria-roledescription="carrousel"');
    expect(html.match(/class="testi-slide"/g)).toHaveLength(4);
    expect(html).toContain('aria-label="Témoignage 1 sur 4"');
    expect(html).toContain('aria-label="Témoignage précédent"');
    expect(html).toContain('aria-label="Témoignage suivant"');
    expect(html.indexOf('testi-prev')).toBeLessThan(html.indexOf('testi-track'));
    expect(html.indexOf('testi-next')).toBeGreaterThan(html.indexOf('testi-track'));
  });

  it('décrit chaque capture pour les lecteurs d’écran et la charge à la demande, adaptée à la largeur', () => {
    const html = renderToStaticMarkup(<Testimonials items={items} />);
    expect(html).toContain('alt="Capture 2"');
    expect(html.match(/loading="lazy"/g)).toHaveLength(4);
    expect(html).toContain('f_auto,q_auto,w_540');
  });

  it('ne passe que des textes au composant client : une fonction ne traverse pas la frontière serveur / client', () => {
    expect(Object.values(LANDING.testimonials).filter((value) => typeof value !== 'string' && !Array.isArray(value))).toEqual([]);
    expect(LANDING.testimonials.slide).toContain('{position}');
  });

  it('rend la liste des diapositives atteignable au clavier', () => {
    expect(renderToStaticMarkup(<Testimonials items={items} />)).toMatch(/<ul[^>]*class="testi-track"[^>]*tabindex="0"|<ul[^>]*tabindex="0"[^>]*class="testi-track"/);
  });
});

// ---------------------------------------------------------------------------
// Service : mêmes règles que les photos de produits (compte Cloudinary, dossier à part), plafond, ordre exact
// ---------------------------------------------------------------------------
const db = {
  testimonial: { count: vi.fn(), aggregate: vi.fn(), create: vi.fn(), update: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), delete: vi.fn() },
  $transaction: vi.fn(),
};
const revalidate = vi.fn();
const deleteAssets = vi.fn();
vi.mock('@/server/db', () => ({ prisma: db }));
vi.mock('@/server/services/catalog-cache', () => ({ revalidateTestimonials: () => revalidate() }));
vi.mock('@/server/integrations/cloudinary', async () => {
  const actual = await vi.importActual<typeof import('@/server/integrations/cloudinary')>('@/server/integrations/cloudinary');
  return { ...actual, getCloudinaryConfig: () => ({ cloudName: 'demo' }), deleteCloudinaryAssets: (...args: unknown[]) => deleteAssets(...args) };
});
const service = await import('@/server/services/testimonials.service');

describe('testimonials.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.testimonial.count.mockResolvedValue(2);
    db.testimonial.aggregate.mockResolvedValue({ _max: { position: 4 } });
    db.testimonial.create.mockResolvedValue({ id: 'new' });
    db.$transaction.mockImplementation(async (operations: unknown[]) => operations);
  });

  it('ajoute une capture à la fin (publiée) et rafraîchit la landing', async () => {
    const result = await service.createTestimonial(testimonialCreateSchema.parse(GOOD));
    expect(result).toEqual({ id: 'new' });
    expect(db.testimonial.create.mock.calls[0]![0].data).toMatchObject({ imageUrl: GOOD.url, imagePublicId: GOOD.publicId, position: 5, isPublished: true });
    expect(revalidate).toHaveBeenCalledOnce();
  });

  it('refuse une capture qui ne vient pas de notre dossier Cloudinary (par exemple une photo de produit)', async () => {
    const foreign = testimonialCreateSchema.parse({ url: 'https://res.cloudinary.com/demo/image/upload/v1/boutique/products/p.png', publicId: 'boutique/products/p' });
    await expect(service.createTestimonial(foreign)).rejects.toMatchObject({ status: 422 });
    const stranger = testimonialCreateSchema.parse({ url: 'https://res.cloudinary.com/autre/image/upload/v1/boutique/testimonials/a.png', publicId: 'boutique/testimonials/a' });
    await expect(service.createTestimonial(stranger)).rejects.toMatchObject({ status: 422 });
    expect(db.testimonial.create).not.toHaveBeenCalled();
  });

  it(`refuse au-delà de ${MAX_TESTIMONIALS} témoignages`, async () => {
    db.testimonial.count.mockResolvedValue(MAX_TESTIMONIALS);
    await expect(service.createTestimonial(testimonialCreateSchema.parse(GOOD))).rejects.toMatchObject({ status: 409 });
  });

  it('commence à la position 0 quand la liste est vide', async () => {
    db.testimonial.aggregate.mockResolvedValue({ _max: { position: null } });
    await service.createTestimonial(testimonialCreateSchema.parse(GOOD));
    expect(db.testimonial.create.mock.calls[0]![0].data.position).toBe(0);
  });

  it('range exactement les identifiants connus, dans l’ordre reçu', async () => {
    db.testimonial.findMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    await service.reorderTestimonials(['c', 'a', 'b']);
    expect(db.testimonial.update.mock.calls.map((call) => [call[0].where.id, call[0].data.position])).toEqual([['c', 0], ['a', 1], ['b', 2]]);
    expect(revalidate).toHaveBeenCalledOnce();
  });

  it('refuse (409) un rangement fait sur une liste périmée : oubli ou identifiant inconnu', async () => {
    db.testimonial.findMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
    await expect(service.reorderTestimonials(['a'])).rejects.toMatchObject({ status: 409 });
    await expect(service.reorderTestimonials(['a', 'z'])).rejects.toMatchObject({ status: 409 });
    expect(db.testimonial.update).not.toHaveBeenCalled();
  });

  it('supprime la ligne puis la capture chez Cloudinary ; 404 si elle n’existe pas', async () => {
    db.testimonial.findUnique.mockResolvedValue({ imagePublicId: 'boutique/testimonials/a1' });
    await service.deleteTestimonial('t1');
    expect(db.testimonial.delete).toHaveBeenCalledWith({ where: { id: 't1' } });
    expect(deleteAssets).toHaveBeenCalledWith(['boutique/testimonials/a1']);
    db.testimonial.findUnique.mockResolvedValue(null);
    await expect(service.deleteTestimonial('absent')).rejects.toMatchObject({ status: 404 });
  });
});
