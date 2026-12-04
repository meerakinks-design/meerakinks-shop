import { describe, expect, it } from 'vitest';
import { checkPromotionDates, promotionCreateSchema, promotionUpdateSchema } from '@/lib/validation/promotion.schema';
import { defaultPromotionEnd, fromLocalInput, toLocalInput } from '@/lib/promotion-dates';

const base = { name: 'Black Friday', percent: 20, scope: 'ALL', startsAt: null, endsAt: '2026-12-15T23:59:00.000Z' };
const messages = (result: { success: boolean; error?: { issues: Array<{ path: Array<string | number>; message: string }> } }) =>
  Object.fromEntries((result.error?.issues ?? []).map((issue) => [issue.path.join('.'), issue.message]));

describe('promotionCreateSchema', () => {
  it('accepte une promotion valide et lit les dates en UTC', () => {
    const parsed = promotionCreateSchema.parse(base);
    expect(parsed).toMatchObject({ name: 'Black Friday', percent: 20, scope: 'ALL', categoryIds: [], startsAt: null, bannerText: null });
    expect(parsed.endsAt.toISOString()).toBe('2026-12-15T23:59:00.000Z');
  });

  it('borne le pourcentage (1 à 70, entier) avec un message clair', () => {
    expect(messages(promotionCreateSchema.safeParse({ ...base, percent: 200 })).percent).toContain('70');
    expect(messages(promotionCreateSchema.safeParse({ ...base, percent: 0 })).percent).toContain('1');
    expect(messages(promotionCreateSchema.safeParse({ ...base, percent: 12.5 })).percent).toContain('entier');
    expect(messages(promotionCreateSchema.safeParse({ ...base, percent: undefined })).percent).toContain('pourcentage');
    expect(promotionCreateSchema.safeParse({ ...base, percent: 70 }).success).toBe(true);
    expect(promotionCreateSchema.safeParse({ ...base, percent: 1 }).success).toBe(true);
  });

  it('exige un nom de 60 caractères au plus', () => {
    expect(messages(promotionCreateSchema.safeParse({ ...base, name: '   ' })).name).toContain('nom');
    expect(messages(promotionCreateSchema.safeParse({ ...base, name: 'x'.repeat(61) })).name).toContain('trop long');
  });

  it('« certaines catégories » exige au moins une catégorie ; « tout le site » les ignore', () => {
    expect(messages(promotionCreateSchema.safeParse({ ...base, scope: 'CATEGORIES', categoryIds: [] })).categoryIds).toContain('catégorie');
    expect(promotionCreateSchema.parse({ ...base, scope: 'CATEGORIES', categoryIds: ['a', 'a', 'b'] }).categoryIds).toEqual(['a', 'b']);
    expect(promotionCreateSchema.parse({ ...base, scope: 'ALL', categoryIds: ['a'] }).categoryIds).toEqual([]);
  });

  it('exige une date de fin valide ; une portée inconnue est refusée', () => {
    expect(messages(promotionCreateSchema.safeParse({ ...base, endsAt: '' })).endsAt).toContain('fin');
    expect(messages(promotionCreateSchema.safeParse({ ...base, endsAt: 'demain' })).endsAt).toContain('invalide');
    expect(messages(promotionCreateSchema.safeParse({ ...base, scope: 'TOUT' })).scope).toContain('Choisis');
  });

  it('borne le texte du bandeau et ignore une chaîne vide', () => {
    expect(promotionCreateSchema.parse({ ...base, bannerText: '   ' }).bannerText).toBeNull();
    expect(promotionCreateSchema.parse({ ...base, bannerText: ' Offre spéciale ' }).bannerText).toBe('Offre spéciale');
    expect(messages(promotionCreateSchema.safeParse({ ...base, bannerText: 'x'.repeat(141) })).bannerText).toContain('trop long');
  });
});

describe('promotionUpdateSchema', () => {
  it('modifie le nom, le bandeau ou la fin — jamais le pourcentage ni la portée', () => {
    const parsed = promotionUpdateSchema.parse({ name: 'Nouveau nom', percent: 50, scope: 'ALL', categoryIds: ['x'] });
    expect(parsed).toEqual({ name: 'Nouveau nom' });
    expect(promotionUpdateSchema.safeParse({}).success).toBe(false);
    expect(promotionUpdateSchema.parse({ endsAt: '2026-12-20T10:00:00.000Z' }).endsAt?.toISOString()).toBe('2026-12-20T10:00:00.000Z');
    expect(promotionUpdateSchema.parse({ bannerText: '' }).bannerText).toBeNull();
  });
});

describe('checkPromotionDates', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  const at = (iso: string) => new Date(iso);

  it('la fin est dans le futur, après le début, et la durée est de 90 jours au plus', () => {
    expect(checkPromotionDates(null, at('2026-12-15T23:59:00Z'), now)).toBeNull();
    expect(checkPromotionDates(null, at('2026-11-30T00:00:00Z'), now)?.message).toContain('futur');
    expect(checkPromotionDates(at('2026-12-10T00:00:00Z'), at('2026-12-05T00:00:00Z'), now)?.message).toContain('après le début');
    expect(checkPromotionDates(at('2026-12-10T00:00:00Z'), at('2026-12-10T00:00:00Z'), now)?.field).toBe('endsAt');
    expect(checkPromotionDates(null, at('2027-03-01T10:00:00Z'), now)).toBeNull(); // 90 jours exactement
    expect(checkPromotionDates(null, at('2027-03-01T10:00:01Z'), now)?.message).toContain('90 jours');
  });
});

describe('dates du formulaire (heure d’Abidjan = UTC)', () => {
  it('lit et écrit le champ datetime-local en UTC, quel que soit le fuseau de l’appareil', () => {
    expect(fromLocalInput('2026-12-15T23:59')).toBe('2026-12-15T23:59:00.000Z');
    expect(toLocalInput(new Date('2026-12-15T23:59:00Z'))).toBe('2026-12-15T23:59');
    expect(fromLocalInput('')).toBeNull();
    expect(fromLocalInput('15/12/2026')).toBeNull();
    expect(fromLocalInput('2026-13-45T25:61')).toBeNull();
  });
  it('propose une fin dans 7 jours, à 23 h 59', () => {
    expect(defaultPromotionEnd(new Date('2026-12-01T10:00:00Z')).toISOString()).toBe('2026-12-08T23:59:00.000Z');
    expect(defaultPromotionEnd(new Date('2026-12-28T10:00:00Z')).toISOString()).toBe('2027-01-04T23:59:00.000Z');
  });
});
