import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmailTransport, OutgoingEmail } from '@/server/integrations/resend';

// Alerte « nouvel avis » (type FEEDBACK_ALERT_SELLER) dans la boîte d'envoi : le retour est retrouvé par la clé `feedback:<id>`.
const { prismaMock, getEmailConfig, logInfo, logError } = vi.hoisted(() => ({
  prismaMock: { emailNotification: { findMany: vi.fn(), updateMany: vi.fn() }, storeSettings: { findUnique: vi.fn() }, feedback: { findUnique: vi.fn() } },
  getEmailConfig: vi.fn(),
  logInfo: vi.fn(),
  logError: vi.fn(),
}));
vi.mock('@/server/db', () => ({ prisma: prismaMock }));
vi.mock('@/server/logger', () => ({ logInfo, logError }));
vi.mock('@/server/services/receipt-pdf.service', () => ({ loadOrderDocument: vi.fn() }));
vi.mock('@/server/integrations/resend', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/server/integrations/resend')>()), getEmailConfig }));

const { processOutbox } = await import('@/server/services/notifications.service');

const NOW = new Date('2026-12-08T12:00:00.000Z');
const CONFIG = { apiKey: 're_test', from: 'Meëra Kinks <commandes@meera.example>' };
const row = (overrides: Record<string, unknown> = {}) => ({ id: 'mail_1', type: 'FEEDBACK_ALERT_SELLER', toEmail: 'vendeuse@example.com', dedupeKey: 'feedback:cm9feedback0001', status: 'PENDING', attempts: 0, nextAttemptAt: new Date('2026-12-08T11:00:00.000Z'), orderId: null, ...overrides });
const feedback = (overrides: Record<string, unknown> = {}) => ({ siteRating: 5, serviceRating: null, topics: ['PRICES'], message: 'Très beau site', orderId: 'ord_1', wantsReply: true, createdAt: new Date('2026-12-08T11:30:00Z'), ...overrides });
const transportReturning = () => {
  const send = vi.fn(async (_email: OutgoingEmail) => ({ id: 'msg_1' }));
  return { send } satisfies EmailTransport & { send: typeof send };
};
const settle = () => prismaMock.emailNotification.updateMany.mock.calls[1]![0] as { data: Record<string, any> };

beforeEach(() => {
  vi.clearAllMocks();
  getEmailConfig.mockReturnValue(CONFIG);
  prismaMock.emailNotification.findMany.mockResolvedValue([row()]);
  prismaMock.emailNotification.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.storeSettings.findUnique.mockResolvedValue({ storeName: 'Meëra Kinks' });
  prismaMock.feedback.findUnique.mockResolvedValue(feedback());
});

describe('processOutbox — alerte de retour client', () => {
  it('envoie l’avis (notes, sujets, message) à la vendeuse, sans pièce jointe et sans coordonnées', async () => {
    const transport = transportReturning();
    expect(await processOutbox({ now: () => NOW, transport })).toMatchObject({ claimed: 1, sent: 1, failed: 0 });
    const sent = transport.send.mock.calls[0]![0];
    expect(prismaMock.feedback.findUnique.mock.calls[0]![0].where).toEqual({ id: 'cm9feedback0001' });
    expect(sent.to).toBe('vendeuse@example.com');
    expect(sent.subject).toBe('Nouvel avis de cliente — Meëra Kinks');
    expect(sent.text).toContain('Très beau site');
    expect(sent.text).toContain('Prix');
    expect(sent.text).toContain('vérifiée');
    expect(sent.attachments).toBeUndefined();
    expect(sent.idempotencyKey).toBe('feedback:cm9feedback0001:a1');
    expect(JSON.stringify(prismaMock.feedback.findUnique.mock.calls[0]![0].select)).not.toMatch(/contact|firstName/);
  });

  it('une note basse (site OU service ≤ 2) met « ⚠️ » dans le sujet', async () => {
    for (const over of [{ siteRating: 2 }, { serviceRating: 1 }]) {
      prismaMock.feedback.findUnique.mockResolvedValue(feedback(over));
      const transport = transportReturning();
      await processOutbox({ now: () => NOW, transport });
      expect(transport.send.mock.calls[0]![0].subject.startsWith('⚠️')).toBe(true);
    }
  });

  it('retour supprimé entre-temps : abandon définitif, aucun envoi, aucun nouvel essai', async () => {
    prismaMock.feedback.findUnique.mockResolvedValue(null);
    const transport = transportReturning();
    expect(await processOutbox({ now: () => NOW, transport })).toMatchObject({ sent: 0, failed: 1 });
    expect(transport.send).not.toHaveBeenCalled();
    expect(settle().data).toMatchObject({ status: 'FAILED' });
  });

  it('clé illisible : abandon définitif', async () => {
    prismaMock.emailNotification.findMany.mockResolvedValue([row({ dedupeKey: 'feedback:../x' })]);
    const transport = transportReturning();
    expect(await processOutbox({ now: () => NOW, transport })).toMatchObject({ sent: 0, failed: 1 });
    expect(transport.send).not.toHaveBeenCalled();
  });
});
