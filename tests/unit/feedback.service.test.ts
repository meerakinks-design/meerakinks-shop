import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock, logInfo, logError, revalidateTestimonials } = vi.hoisted(() => ({
  prismaMock: {
    feedback: { create: vi.fn(), aggregate: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn(), delete: vi.fn(), count: vi.fn() },
    order: { findUnique: vi.fn() },
    storeSettings: { findUnique: vi.fn() },
    emailNotification: { createMany: vi.fn() },
  },
  logInfo: vi.fn(),
  logError: vi.fn(),
  revalidateTestimonials: vi.fn(),
}));
vi.mock('@/server/db', () => ({ prisma: prismaMock }));
vi.mock('@/server/logger', () => ({ logInfo, logError }));
vi.mock('@/server/services/catalog-cache', () => ({ revalidateTestimonials }));

const { submitFeedback, getPublicFeedbackSummary, updateFeedback, deleteFeedback, purgeFeedbackContacts, anonymizeFeedbackOfCustomer, enqueueFeedbackAlert } = await import('@/server/services/feedback.service');
const { feedbackInputSchema } = await import('@/lib/validation/feedback.schema');

const NOW = new Date('2026-12-08T12:00:00Z');
const KEY = 'a1b2c3d4-e5f6-4789-8abc-0123456789ab';
const parse = (input: Record<string, unknown>) => feedbackInputSchema.parse({ siteRating: 4, idempotencyKey: KEY, ...input });
const duplicate = () => new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' });

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.feedback.create.mockResolvedValue({ id: 'cm9feedback0001' });
  prismaMock.order.findUnique.mockResolvedValue(null);
  prismaMock.storeSettings.findUnique.mockResolvedValue({ notificationEmail: 'vendeuse@exemple.ci' });
  prismaMock.emailNotification.createMany.mockResolvedValue({ count: 1 });
});

describe('submitFeedback', () => {
  it('enregistre l’avis, met l’alerte dans la boîte d’envoi avec la clé feedback:<id>, et ne journalise ni texte ni coordonnées', async () => {
    const result = await submitFeedback(parse({ message: 'Très beau site', serviceRating: 5, topics: ['PRICES'] }));
    expect(result).toEqual({ id: 'cm9feedback0001', duplicate: false });
    expect(prismaMock.feedback.create.mock.calls[0]![0].data).toMatchObject({ siteRating: 4, serviceRating: 5, topics: ['PRICES'], message: 'Très beau site', orderId: null, customerId: null });
    expect(prismaMock.emailNotification.createMany).toHaveBeenCalledWith({ data: [{ dedupeKey: 'feedback:cm9feedback0001', type: 'FEEDBACK_ALERT_SELLER', toEmail: 'vendeuse@exemple.ci' }], skipDuplicates: true });
    expect(JSON.stringify(logInfo.mock.calls)).not.toContain('Très beau site');
  });

  it('les coordonnées ne sont gardées que si « on me répond » est coché ; le prénom que si l’accord d’affichage est donné', async () => {
    await submitFeedback(parse({ email: 'awa@exemple.ci', phone: '07 00 00 00 00', firstName: 'Awa' }));
    expect(prismaMock.feedback.create.mock.calls[0]![0].data).toMatchObject({ wantsReply: false, contactEmail: null, contactPhone: null, firstName: null, publishConsent: false });
    await submitFeedback(parse({ wantsReply: true, email: 'awa@exemple.ci', phone: '07 00 00 00 00', publishConsent: true, message: 'Bravo', firstName: 'Awa' }));
    expect(prismaMock.feedback.create.mock.calls[1]![0].data).toMatchObject({ wantsReply: true, contactEmail: 'awa@exemple.ci', contactPhone: '+2250700000000', firstName: 'Awa', publishConsent: true });
  });

  it('référence de commande connue : avis « vérifié » (commande et cliente rattachées) ; inconnue : enregistré tel quel, sans erreur', async () => {
    prismaMock.order.findUnique.mockResolvedValueOnce({ id: 'ord_1', customerId: 'cus_1' });
    await submitFeedback(parse({ orderReference: 'CMD-7K3M9QXP' }));
    expect(prismaMock.feedback.create.mock.calls[0]![0].data).toMatchObject({ orderId: 'ord_1', customerId: 'cus_1' });
    await expect(submitFeedback(parse({ orderReference: 'CMD-00000000' }))).resolves.toMatchObject({ duplicate: false });
    expect(prismaMock.feedback.create.mock.calls[1]![0].data).toMatchObject({ orderId: null, customerId: null });
  });

  it('même clé rejouée : rien de recréé, pas de seconde alerte', async () => {
    prismaMock.feedback.create.mockRejectedValue(duplicate());
    expect(await submitFeedback(parse({}))).toEqual({ id: null, duplicate: true });
    expect(prismaMock.emailNotification.createMany).not.toHaveBeenCalled();
  });

  it('une panne de base remonte (l’internaute doit pouvoir réessayer) ; une panne de l’alerte n’annule jamais l’avis', async () => {
    prismaMock.feedback.create.mockRejectedValueOnce(new Error('base'));
    await expect(submitFeedback(parse({}))).rejects.toThrow('base');
    prismaMock.emailNotification.createMany.mockRejectedValue(new Error('boîte d’envoi'));
    await expect(submitFeedback(parse({}))).resolves.toMatchObject({ duplicate: false });
    expect(logError).toHaveBeenCalledWith('feedback.alert_enqueue_failed', {}, expect.any(Error));
  });

  it('sans adresse de notification : pas d’alerte', async () => {
    prismaMock.storeSettings.findUnique.mockResolvedValue({ notificationEmail: null });
    expect(await enqueueFeedbackAlert('cm9feedback0001')).toBe(false);
    expect(prismaMock.emailNotification.createMany).not.toHaveBeenCalled();
  });
});

describe('getPublicFeedbackSummary', () => {
  const quote = (over: Record<string, unknown> = {}) => ({ id: 'q1', firstName: 'Awa', message: 'Superbe', siteRating: 5, orderId: 'ord_1', createdAt: new Date('2026-12-01T10:00:00Z'), ...over });

  it('sous le seuil (5 avis) : ni étoiles ni moyenne, même s’il y a des notes', async () => {
    prismaMock.feedback.aggregate.mockResolvedValue({ _avg: { siteRating: 5 }, _count: { siteRating: 4 } });
    prismaMock.feedback.findMany.mockResolvedValue([]);
    expect(await getPublicFeedbackSummary()).toEqual({ count: 4, average: null, showStars: false, comments: [] });
  });

  it('au seuil : moyenne de TOUTES les notes, arrondie au dixième ; le calcul n’est filtré par aucune note', async () => {
    prismaMock.feedback.aggregate.mockResolvedValue({ _avg: { siteRating: 4.5714 }, _count: { siteRating: 7 } });
    prismaMock.feedback.findMany.mockResolvedValue([]);
    expect(await getPublicFeedbackSummary()).toMatchObject({ count: 7, average: 4.6, showStars: true });
    expect(prismaMock.feedback.aggregate.mock.calls[0]![0]).not.toHaveProperty('where');
  });

  it('les citations ne viennent que des retours publiés, avec accord, prénom, texte et bonne note (filtre en base) ; date au format AAAA-MM-JJ', async () => {
    prismaMock.feedback.aggregate.mockResolvedValue({ _avg: { siteRating: 5 }, _count: { siteRating: 9 } });
    prismaMock.feedback.findMany.mockResolvedValue([quote(), quote({ id: 'q2', firstName: null })]);
    const summary = await getPublicFeedbackSummary();
    const where = prismaMock.feedback.findMany.mock.calls[0]![0].where;
    expect(where).toMatchObject({ isPublished: true, publishConsent: true, siteRating: { gte: 4 }, message: { not: null }, firstName: { not: null } });
    expect(summary.comments).toEqual([{ id: 'q1', firstName: 'Awa', message: 'Superbe', rating: 5, verified: true, date: '2026-12-01' }]);
  });

  it('panne de base : la landing s’affiche sans étoiles, sans erreur', async () => {
    prismaMock.feedback.aggregate.mockRejectedValue(new Error('base'));
    expect(await getPublicFeedbackSummary()).toEqual({ count: 0, average: null, showStars: false, comments: [] });
  });
});

describe('updateFeedback', () => {
  const current = (over: Record<string, unknown> = {}) => ({ publishConsent: true, message: 'Bravo', firstName: 'Awa', isPublished: false, status: 'NEW', treatedAt: null, ...over });

  it('publication refusée (409) sans accord, sans texte ou sans prénom : rien n’est modifié', async () => {
    for (const over of [{ publishConsent: false }, { message: null }, { firstName: null }]) {
      prismaMock.feedback.findUnique.mockResolvedValue(current(over));
      await expect(updateFeedback('x', { isPublished: true }, NOW)).rejects.toMatchObject({ status: 409 });
    }
    expect(prismaMock.feedback.update).not.toHaveBeenCalled();
  });

  it('publication acceptée avec accord complet : la landing est rafraîchie ; le retrait est toujours possible', async () => {
    prismaMock.feedback.findUnique.mockResolvedValue(current());
    prismaMock.feedback.update.mockResolvedValue({ isPublished: true });
    await updateFeedback('x', { isPublished: true }, NOW);
    expect(revalidateTestimonials).toHaveBeenCalledTimes(1);
    prismaMock.feedback.findUnique.mockResolvedValue(current({ publishConsent: false, isPublished: true }));
    prismaMock.feedback.update.mockResolvedValue({ isPublished: false });
    await expect(updateFeedback('x', { isPublished: false }, NOW)).resolves.toEqual({ isPublished: false });
  });

  it('« traité » date le début des 90 jours (et garde la première date) ; rouvrir la remet à zéro', async () => {
    prismaMock.feedback.findUnique.mockResolvedValue(current());
    prismaMock.feedback.update.mockResolvedValue({ isPublished: false });
    await updateFeedback('x', { status: 'TREATED' }, NOW);
    expect(prismaMock.feedback.update.mock.calls[0]![0].data).toEqual({ status: 'TREATED', treatedAt: NOW });
    const first = new Date('2026-11-01T00:00:00Z');
    prismaMock.feedback.findUnique.mockResolvedValue(current({ status: 'TREATED', treatedAt: first }));
    await updateFeedback('x', { status: 'TREATED' }, NOW);
    expect(prismaMock.feedback.update.mock.calls[1]![0].data.treatedAt).toEqual(first);
    await updateFeedback('x', { status: 'SEEN' }, NOW);
    expect(prismaMock.feedback.update.mock.calls[2]![0].data).toEqual({ status: 'SEEN', treatedAt: null });
  });

  it('retour introuvable : 404 ; suppression d’un retour absent : 404', async () => {
    prismaMock.feedback.findUnique.mockResolvedValue(null);
    await expect(updateFeedback('x', { status: 'SEEN' })).rejects.toMatchObject({ status: 404 });
    prismaMock.feedback.delete.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('absent', { code: 'P2025', clientVersion: 'test' }));
    await expect(deleteFeedback('x')).rejects.toMatchObject({ status: 404 });
  });
});

describe('conservation et effacement', () => {
  it('purge : 90 jours après « traité » OU 24 mois après réception, seulement ce qui a encore des coordonnées ; ne touche ni notes ni messages', async () => {
    prismaMock.feedback.updateMany.mockResolvedValue({ count: 3 });
    expect(await purgeFeedbackContacts(NOW)).toBe(3);
    const { where, data } = prismaMock.feedback.updateMany.mock.calls[0]![0] as { where: any; data: Record<string, unknown> };
    const [treated, created] = where.AND[0].OR;
    expect(Math.round((NOW.getTime() - treated.treatedAt.lt.getTime()) / 86_400_000)).toBe(90);
    expect(created.createdAt.lt.toISOString().slice(0, 10)).toBe('2024-12-08');
    expect(where.contactPurgedAt).toBeNull();
    expect(data).toEqual({ contactEmail: null, contactPhone: null, wantsReply: false, contactPurgedAt: NOW });
  });

  it('effacement d’une cliente : coordonnées, prénom, texte et affichage effacés ; les notes ne sont pas touchées', async () => {
    prismaMock.feedback.updateMany.mockResolvedValue({ count: 2 });
    expect(await anonymizeFeedbackOfCustomer(prismaMock as never, 'cus_1', NOW)).toBe(2);
    const { where, data } = prismaMock.feedback.updateMany.mock.calls[0]![0] as { where: unknown; data: Record<string, unknown> };
    expect(where).toEqual({ customerId: 'cus_1' });
    expect(data).toMatchObject({ contactEmail: null, contactPhone: null, firstName: null, message: null, isPublished: false, publishConsent: false });
    expect(data).not.toHaveProperty('siteRating');
  });
});
