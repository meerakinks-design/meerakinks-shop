import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formatFcfa } from '@/lib/money';

const h = vi.hoisted(() => {
  const tx = {
    $executeRaw: vi.fn(),
    paymentAttempt: { findFirst: vi.fn(), create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    order: { findUnique: vi.fn(), updateMany: vi.fn() },
    storeSettings: { findUnique: vi.fn() },
    payment: { create: vi.fn() },
    orderStatusHistory: { create: vi.fn() },
    emailNotification: { create: vi.fn() },
  };
  const prisma = {
    order: { findUnique: vi.fn() },
    storeSettings: { findUnique: vi.fn() },
    paymentAttempt: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    payment: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  };
  return {
    tx,
    prisma,
    getSaspayConfig: vi.fn(),
    createCheckoutSession: vi.fn(),
    verifyPayment: vi.fn(),
    sendOrderEmailsNow: vi.fn(),
    auditEntry: vi.fn(),
    logInfo: vi.fn(),
    logError: vi.fn(),
    env: { NEXT_PUBLIC_SITE_URL: 'https://boutique.example/' } as Record<string, string | undefined>,
  };
});

vi.mock('@/server/db', () => ({ prisma: h.prisma }));
vi.mock('@/lib/env', () => ({ getServerEnv: () => h.env }));
vi.mock('@/server/logger', () => ({ logInfo: h.logInfo, logError: h.logError }));
vi.mock('@/server/services/audit.service', () => ({ auditEntry: h.auditEntry }));
vi.mock('@/server/services/notifications.service', () => ({ sendOrderEmailsNow: h.sendOrderEmailsNow }));
vi.mock('@/server/integrations/saspay', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/integrations/saspay')>()),
  getSaspayConfig: h.getSaspayConfig,
  createCheckoutSession: h.createCheckoutSession,
  verifyPayment: h.verifyPayment,
}));

const { SaspayError } = await import('@/server/integrations/saspay');
const { getOnlinePaymentState, handleSaspayEvent, startOnlinePayment } = await import('@/server/services/online-payments.service');

const REF = 'CMD-7K3M9QXP';
const CONFIG = { apiKey: 'sk_test_x', webhookSecret: 'whsec', apiBase: 'https://api.saspay.me/api/v1', feeMode: 'DEDUCTED' as const };
const UPDATED_AT = new Date('2026-12-04T10:00:00Z');
const NOW = new Date('2026-12-04T12:00:00Z');

const order = (overrides: Record<string, unknown> = {}) => ({
  id: 'o1',
  reference: REF,
  deliveryStatus: 'PENDING',
  paymentStatus: 'DEPOSIT_DUE',
  updatedAt: UPDATED_AT,
  zoneType: 'ABIDJAN',
  total: 17000,
  upfrontAmount: 2000,
  customer: { fullName: 'Awa Koné', phone: '+2250700000000', email: 'awa@example.com' },
  payments: [] as { kind: string; method: string; amount: number; voidedAt: Date | null }[],
  ...overrides,
});
const attemptRow = (overrides: Record<string, unknown> = {}) => ({ id: 'att_1', orderId: 'o1', kind: 'DEPOSIT', amount: 2000, status: 'PENDING', order: { reference: REF }, ...overrides });
const settings = { storeName: 'Meëra Kinks', notificationEmail: 'vendeuse@example.com', contactEmail: 'contact@example.com' };
const verified = (overrides: Record<string, unknown> = {}) => ({ id: 'pay_1', status: 'SUCCESS', netAmount: '2000.00', amount: undefined, currency: 'XOF', raw: { id: 'pay_1', metadata: { attempt_id: 'att_1' } }, ...overrides });
const successEvent = (data: Record<string, unknown> = { id: 'pay_1', metadata: { attempt_id: 'att_1', order_reference: REF } }) => ({ event: 'transaction.success', data });

beforeEach(() => {
  vi.resetAllMocks();
  h.getSaspayConfig.mockReturnValue(CONFIG);
  h.env['NEXT_PUBLIC_SITE_URL'] = 'https://boutique.example/';
  h.prisma.$transaction.mockImplementation(async (callback: (client: typeof h.tx) => unknown) => callback(h.tx));
  h.prisma.storeSettings.findUnique.mockResolvedValue(settings);
  h.sendOrderEmailsNow.mockResolvedValue(undefined);
  h.auditEntry.mockResolvedValue(undefined);
  h.tx.storeSettings.findUnique.mockResolvedValue({ notificationEmail: settings.notificationEmail });
  h.tx.order.updateMany.mockResolvedValue({ count: 1 });
});

describe('getOnlinePaymentState', () => {
  it('référence invalide ou commande inconnue : 404', async () => {
    await expect(getOnlinePaymentState('nimporte')).rejects.toMatchObject({ status: 404 });
    h.prisma.order.findUnique.mockResolvedValue(null);
    await expect(getOnlinePaymentState(REF)).rejects.toMatchObject({ status: 404 });
  });
  it('inactif : rien à proposer, mais un paiement déjà enregistré reste visible', async () => {
    h.getSaspayConfig.mockReturnValue(null);
    h.prisma.order.findUnique.mockResolvedValue(order({ payments: [{ kind: 'DEPOSIT', method: 'ONLINE', amount: 2000, voidedAt: null }] }));
    expect(await getOnlinePaymentState(REF)).toEqual({ enabled: false, offer: null, received: { amount: 2000 } });
  });
  it('actif : propose l’acompte', async () => {
    h.prisma.order.findUnique.mockResolvedValue(order());
    expect(await getOnlinePaymentState(REF)).toEqual({ enabled: true, offer: { amount: 2000, kind: 'DEPOSIT' }, received: null });
  });
  it('« reçu » ne compte que les paiements EN LIGNE non annulés (pas un paiement Wave saisi à la main)', async () => {
    h.prisma.order.findUnique.mockResolvedValue(
      order({ payments: [{ kind: 'DEPOSIT', method: 'WAVE', amount: 2000, voidedAt: null }, { kind: 'DEPOSIT', method: 'ONLINE', amount: 2000, voidedAt: new Date() }] }),
    );
    expect((await getOnlinePaymentState(REF)).received).toBeNull();
  });
});

describe('startOnlinePayment', () => {
  const reserve = (open: unknown = null, created: unknown = { id: 'att_1', checkoutUrl: null, createdAt: NOW }) => {
    h.tx.paymentAttempt.findFirst.mockResolvedValue(open);
    h.tx.paymentAttempt.create.mockResolvedValue(created);
  };
  beforeEach(() => {
    h.prisma.order.findUnique.mockResolvedValue(order());
    h.createCheckoutSession.mockResolvedValue({ id: 'cs_1', checkoutUrl: 'https://pay.saspay.me/c/abc' });
    h.prisma.paymentAttempt.update.mockResolvedValue({ id: 'att_1' });
  });

  it('inactif : 503, aucune écriture', async () => {
    h.getSaspayConfig.mockReturnValue(null);
    await expect(startOnlinePayment(REF, NOW)).rejects.toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
    expect(h.prisma.order.findUnique).not.toHaveBeenCalled();
  });
  it('commande inconnue ou référence invalide : 404', async () => {
    await expect(startOnlinePayment('x', NOW)).rejects.toMatchObject({ status: 404 });
    h.prisma.order.findUnique.mockResolvedValue(null);
    await expect(startOnlinePayment(REF, NOW)).rejects.toMatchObject({ status: 404 });
  });
  it('rien à payer en ligne (acompte déjà pris) : 409', async () => {
    h.prisma.order.findUnique.mockResolvedValue(order({ payments: [{ kind: 'DEPOSIT', method: 'WAVE', amount: 2000, voidedAt: null }] }));
    await expect(startOnlinePayment(REF, NOW)).rejects.toMatchObject({ status: 409 });
    expect(h.createCheckoutSession).not.toHaveBeenCalled();
  });
  it('ouvre la session avec le montant calculé par le serveur, la référence en métadonnées et l’adresse de retour', async () => {
    reserve();
    const result = await startOnlinePayment(REF, NOW);
    expect(result).toEqual({ checkoutUrl: 'https://pay.saspay.me/c/abc', amount: 2000, kind: 'DEPOSIT' });
    expect(h.tx.$executeRaw).toHaveBeenCalledTimes(1); // verrou : un double clic ne crée pas deux sessions
    expect(h.tx.paymentAttempt.create.mock.calls[0]?.[0].data).toMatchObject({ orderId: 'o1', kind: 'DEPOSIT', amount: 2000 });
    expect(h.createCheckoutSession).toHaveBeenCalledWith(CONFIG, {
      amount: '2000.00',
      description: `Commande ${REF} — Meëra Kinks`,
      customerEmail: 'awa@example.com',
      customerName: 'Awa Koné',
      customerPhone: '+2250700000000',
      returnUrl: `https://boutique.example/commande/confirmation?ref=${REF}&paiement=retour`,
      metadata: { order_reference: REF, attempt_id: 'att_1' },
    });
    expect(h.prisma.paymentAttempt.update).toHaveBeenCalledWith({ where: { id: 'att_1' }, data: { sessionId: 'cs_1', checkoutUrl: 'https://pay.saspay.me/c/abc' }, select: { id: true } });
  });
  it('hors Abidjan : propose le paiement intégral', async () => {
    h.prisma.order.findUnique.mockResolvedValue(order({ zoneType: 'INTERIOR', total: 12500, upfrontAmount: 12500, paymentStatus: 'TO_CONFIRM' }));
    reserve(null, { id: 'att_2', checkoutUrl: null, createdAt: NOW });
    expect(await startOnlinePayment(REF, NOW)).toMatchObject({ amount: 12500, kind: 'FULL' });
    expect(h.createCheckoutSession.mock.calls[0]?.[1].amount).toBe('12500.00');
  });
  it('reprend la session déjà ouverte pour le même montant, sans rappeler SasPay', async () => {
    reserve({ id: 'att_1', checkoutUrl: 'https://pay.saspay.me/c/already', createdAt: new Date(NOW.getTime() - 600_000) });
    expect(await startOnlinePayment(REF, NOW)).toEqual({ checkoutUrl: 'https://pay.saspay.me/c/already', amount: 2000, kind: 'DEPOSIT' });
    expect(h.createCheckoutSession).not.toHaveBeenCalled();
  });
  it('session en cours de préparation (double clic) : 409 à réessayer, pas de seconde session', async () => {
    reserve({ id: 'att_1', checkoutUrl: null, createdAt: new Date(NOW.getTime() - 3_000) });
    await expect(startOnlinePayment(REF, NOW)).rejects.toMatchObject({ status: 409, retryable: true });
    expect(h.createCheckoutSession).not.toHaveBeenCalled();
  });
  it('tentative restée sans lien depuis un moment (échec précédent) : on la reprend', async () => {
    reserve({ id: 'att_1', checkoutUrl: null, createdAt: new Date(NOW.getTime() - 120_000) });
    await startOnlinePayment(REF, NOW);
    expect(h.createCheckoutSession).toHaveBeenCalledTimes(1);
    expect(h.tx.paymentAttempt.create).not.toHaveBeenCalled();
  });
  it('client sans e-mail : celui de la boutique ; e-mail seul à la place du téléphone : pas de téléphone envoyé', async () => {
    reserve();
    h.prisma.order.findUnique.mockResolvedValue(order({ customer: { fullName: 'Awa Koné', phone: 'email:awa', email: null } }));
    await startOnlinePayment(REF, NOW);
    expect(h.createCheckoutSession.mock.calls[0]?.[1]).toMatchObject({ customerEmail: 'contact@example.com' });
  });
  it('sans adresse publique du site : pas d’adresse de retour, mais le paiement s’ouvre', async () => {
    h.env['NEXT_PUBLIC_SITE_URL'] = undefined;
    reserve();
    await startOnlinePayment(REF, NOW);
    expect(h.createCheckoutSession.mock.calls[0]?.[1].returnUrl).toBeUndefined();
  });
  it('échec de SasPay : 503 réessayable, rien de secret journalisé, la tentative reste reprenable', async () => {
    reserve();
    h.createCheckoutSession.mockRejectedValue(new SaspayError('SasPay a refusé la requête (HTTP 422, x).', { status: 422, code: 'x' }));
    await expect(startOnlinePayment(REF, NOW)).rejects.toMatchObject({ status: 503, retryable: true });
    expect(h.logError).toHaveBeenCalledWith('online_payment.session_failed', { reference: REF, status: 422, code: 'x' }, undefined);
    expect(JSON.stringify(h.logError.mock.calls)).not.toContain('sk_test_x');
    expect(h.prisma.paymentAttempt.update).not.toHaveBeenCalled();
  });
});

describe('handleSaspayEvent — événements ignorés', () => {
  it('webhook.test et événements inconnus : accusés de réception sans rien faire', async () => {
    expect(await handleSaspayEvent({ event: 'webhook.test', data: {} }, CONFIG)).toBe('ignored');
    expect(await handleSaspayEvent({ event: 'settlement.completed', data: { id: 'x' } }, CONFIG)).toBe('ignored');
    expect(h.verifyPayment).not.toHaveBeenCalled();
  });
  it('inactif : 503', async () => {
    h.getSaspayConfig.mockReturnValue(null);
    await expect(handleSaspayEvent({ event: 'webhook.test', data: {} }, null)).rejects.toMatchObject({ status: 503 });
  });
  it('transaction.failed : marque la tentative reconnue en échec (si elle attendait encore)', async () => {
    h.prisma.paymentAttempt.findFirst.mockResolvedValue(attemptRow());
    expect(await handleSaspayEvent({ event: 'transaction.failed', data: { id: 'pay_1', metadata: { attempt_id: 'att_1' } } }, CONFIG)).toBe('failed');
    expect(h.prisma.paymentAttempt.updateMany).toHaveBeenCalledWith({ where: { id: 'att_1', status: 'PENDING' }, data: { status: 'FAILED' } });
  });
  it('transaction.failed sans tentative reconnue : sans effet', async () => {
    h.prisma.paymentAttempt.findFirst.mockResolvedValue(null);
    expect(await handleSaspayEvent({ event: 'transaction.failed', data: { id: 'pay_1', metadata: { attempt_id: 'inconnue' } } }, CONFIG)).toBe('unmatched');
    expect(h.prisma.paymentAttempt.updateMany).not.toHaveBeenCalled();
  });
});

describe('handleSaspayEvent — transaction.success', () => {
  beforeEach(() => {
    h.prisma.paymentAttempt.findUnique.mockResolvedValue(null);
    h.prisma.payment.findUnique.mockResolvedValue(null);
    h.verifyPayment.mockResolvedValue(verified());
    h.prisma.paymentAttempt.findFirst.mockResolvedValue(attemptRow());
    h.tx.paymentAttempt.findUnique.mockResolvedValue({ status: 'PENDING', providerPaymentId: null });
    h.tx.order.findUnique.mockResolvedValue(order());
    h.tx.payment.create.mockResolvedValue({ id: 'pm_1' });
    h.tx.paymentAttempt.update.mockResolvedValue({ id: 'att_1' });
    h.tx.paymentAttempt.create.mockResolvedValue({ id: 'att_2' });
    h.tx.orderStatusHistory.create.mockResolvedValue({ id: 'h1' });
    h.tx.emailNotification.create.mockResolvedValue({ id: 'e1' });
  });

  it('paiement vérifié du bon montant : inscrit au registre, statut recalculé, historique, audit, deux emails', async () => {
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('credited');

    expect(h.verifyPayment).toHaveBeenCalledWith(CONFIG, 'pay_1'); // jamais sur la seule foi du webhook
    const payment = h.tx.payment.create.mock.calls[0]?.[0].data;
    expect(payment).toMatchObject({ orderId: 'o1', kind: 'DEPOSIT', method: 'ONLINE', amount: 2000, providerRef: 'pay_1', recordedById: null, note: 'SasPay' });
    expect(h.tx.order.updateMany).toHaveBeenCalledWith({ where: { id: 'o1', updatedAt: UPDATED_AT }, data: { paymentStatus: 'DEPOSIT_PAID' } });
    expect(h.tx.orderStatusHistory.create.mock.calls[0]?.[0].data).toMatchObject({ orderId: 'o1', kind: 'PAYMENT', previousValue: 'DEPOSIT_DUE', newValue: 'DEPOSIT_PAID', changedById: null });
    expect(h.tx.paymentAttempt.update).toHaveBeenCalledWith({ where: { id: 'att_1' }, data: { status: 'SUCCEEDED', providerPaymentId: 'pay_1' }, select: { id: true } });
    expect(h.auditEntry).toHaveBeenCalledWith({ action: 'ONLINE_PAYMENT_RECEIVED', adminUserId: null, details: { reference: REF, kind: 'DEPOSIT', amount: 2000, providerRef: 'pay_1' } }, h.tx);
    const emails = h.tx.emailNotification.create.mock.calls.map((call) => call[0].data);
    expect(emails).toEqual([
      { type: 'PAYMENT_RECEIVED_CUSTOMER', toEmail: 'awa@example.com', orderId: 'o1', dedupeKey: `${REF}:PAYMENT_RECEIVED_CUSTOMER:pay_1` },
      { type: 'PAYMENT_ALERT_SELLER', toEmail: 'vendeuse@example.com', orderId: 'o1', dedupeKey: `${REF}:PAYMENT_ALERT_SELLER:pay_1` },
    ]);
    expect(h.sendOrderEmailsNow).toHaveBeenCalledWith(REF);
  });
  it('frais prélevés : le net reçu est noté, mais c’est le montant de la commande qui est crédité', async () => {
    h.verifyPayment.mockResolvedValue(verified({ netAmount: '1950.00' }));
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('credited');
    expect(h.tx.payment.create.mock.calls[0]?.[0].data).toMatchObject({ amount: 2000, note: `SasPay · net reçu ${formatFcfa(1950)}` });
  });
  it('commande sans e-mail client : pas d’email au client, la vendeuse est prévenue', async () => {
    h.tx.order.findUnique.mockResolvedValue(order({ customer: { fullName: 'Awa Koné', phone: '+2250700000000', email: null } }));
    await handleSaspayEvent(successEvent(), CONFIG);
    expect(h.tx.emailNotification.create.mock.calls.map((call) => call[0].data.type)).toEqual(['PAYMENT_ALERT_SELLER']);
  });
  it('hors Abidjan, paiement intégral : commande réglée', async () => {
    h.prisma.paymentAttempt.findFirst.mockResolvedValue(attemptRow({ kind: 'FULL', amount: 12500 }));
    h.tx.order.findUnique.mockResolvedValue(order({ zoneType: 'INTERIOR', total: 12500, upfrontAmount: 12500, paymentStatus: 'TO_CONFIRM' }));
    h.verifyPayment.mockResolvedValue(verified({ netAmount: '12500.00' }));
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('credited');
    expect(h.tx.order.updateMany.mock.calls[0]?.[0].data).toEqual({ paymentStatus: 'PAID' });
  });

  it('rejeu du même événement (paiement déjà au registre) : aucun doublon, SasPay n’est même pas rappelé', async () => {
    h.prisma.payment.findUnique.mockResolvedValue({ id: 'pm_1' });
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('duplicate');
    expect(h.verifyPayment).not.toHaveBeenCalled();
    expect(h.tx.payment.create).not.toHaveBeenCalled();
  });
  it('rejeu après une mise « à vérifier » : toujours traité une seule fois', async () => {
    h.prisma.paymentAttempt.findUnique.mockResolvedValue({ status: 'REVIEW' });
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('duplicate');
    expect(h.sendOrderEmailsNow).not.toHaveBeenCalled();
  });
  it('deux webhooks simultanés : l’unicité de providerRef protège (P2002 → doublon, pas d’erreur)', async () => {
    h.tx.payment.create.mockRejectedValue(Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }));
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('duplicate');
    expect(h.sendOrderEmailsNow).not.toHaveBeenCalled();
  });
  it('commande modifiée pendant l’écriture : relue puis réessayée', async () => {
    h.tx.order.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('credited');
    expect(h.prisma.$transaction).toHaveBeenCalledTimes(2);
  });
  it('commande qui bouge sans cesse : l’erreur remonte (le prestataire réessaiera), rien d’enregistré à moitié', async () => {
    h.tx.order.updateMany.mockResolvedValue({ count: 0 });
    await expect(handleSaspayEvent(successEvent(), CONFIG)).rejects.toThrow();
    expect(h.prisma.$transaction).toHaveBeenCalledTimes(3);
  });

  it('paiement pas encore final : rien d’enregistré', async () => {
    h.verifyPayment.mockResolvedValue(verified({ status: 'PENDING' }));
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('pending');
    h.verifyPayment.mockResolvedValue(verified({ status: 'UNKNOWN' }));
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('pending');
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
  });
  it('webhook qui annonce un succès que SasPay dément (FAILED) : jamais crédité', async () => {
    h.verifyPayment.mockResolvedValue(verified({ status: 'FAILED' }));
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('failed');
    expect(h.tx.payment.create).not.toHaveBeenCalled();
  });
  it('identifiant de transaction inconnu de SasPay (404) : sans suite, on ne renvoie pas en boucle', async () => {
    h.verifyPayment.mockRejectedValue(new SaspayError('introuvable', { status: 404 }));
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('unmatched');
  });
  it('panne de SasPay pendant la vérification : l’erreur remonte (réponse 5xx, nouvel essai du prestataire)', async () => {
    h.verifyPayment.mockRejectedValue(new SaspayError('injoignable', { code: 'network', retryable: true }));
    await expect(handleSaspayEvent(successEvent(), CONFIG)).rejects.toBeInstanceOf(SaspayError);
    h.verifyPayment.mockRejectedValue(new SaspayError('clé refusée', { status: 401 }));
    await expect(handleSaspayEvent(successEvent(), CONFIG)).rejects.toBeInstanceOf(SaspayError);
  });
  it('sans identifiant de transaction : sans suite', async () => {
    expect(await handleSaspayEvent(successEvent({ metadata: { attempt_id: 'att_1' } }), CONFIG)).toBe('unmatched');
    expect(h.verifyPayment).not.toHaveBeenCalled();
  });
  it('paiement qui ne vient d’aucune commande du site (lien MeeraCash…) : sans suite, noms des champs journalisés', async () => {
    h.prisma.paymentAttempt.findFirst.mockResolvedValue(null);
    h.prisma.paymentAttempt.findMany.mockResolvedValue([]);
    expect(await handleSaspayEvent(successEvent({ id: 'pay_1', description: 'Don libre' }), CONFIG)).toBe('unmatched');
    expect(h.logInfo).toHaveBeenCalledWith('saspay.webhook.unmatched', { reason: 'no_attempt', keys: ['id', 'description'], verifyKeys: ['id', 'metadata'] });
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
  });
  it('rattachement de secours par la référence lue dans le libellé : choisit la tentative au bon montant', async () => {
    h.prisma.paymentAttempt.findFirst.mockResolvedValue(null);
    h.prisma.paymentAttempt.findMany.mockResolvedValue([attemptRow({ id: 'att_big', amount: 17000 }), attemptRow({ id: 'att_1', amount: 2000 })]);
    h.verifyPayment.mockResolvedValue(verified({ raw: { id: 'pay_1' } }));
    expect(await handleSaspayEvent(successEvent({ id: 'pay_1', description: `Commande ${REF} — Meëra Kinks` }), CONFIG)).toBe('credited');
    expect(h.tx.paymentAttempt.update.mock.calls.at(-1)?.[0].where).toEqual({ id: 'att_1' });
  });
});

describe('handleSaspayEvent — argent reçu mais NON enregistré (« à vérifier »)', () => {
  beforeEach(() => {
    h.prisma.paymentAttempt.findUnique.mockResolvedValue(null);
    h.prisma.payment.findUnique.mockResolvedValue(null);
    h.verifyPayment.mockResolvedValue(verified());
    h.prisma.paymentAttempt.findFirst.mockResolvedValue(attemptRow());
    h.tx.paymentAttempt.findUnique.mockResolvedValue({ status: 'PENDING', providerPaymentId: null });
    h.tx.order.findUnique.mockResolvedValue(order());
    h.tx.paymentAttempt.update.mockResolvedValue({ id: 'att_1' });
    h.tx.paymentAttempt.create.mockResolvedValue({ id: 'att_2' });
    h.tx.emailNotification.create.mockResolvedValue({ id: 'e1' });
  });

  const expectReview = (reason: RegExp) => {
    expect(h.tx.payment.create).not.toHaveBeenCalled();
    expect(h.tx.order.updateMany).not.toHaveBeenCalled();
    const update = h.tx.paymentAttempt.update.mock.calls[0]?.[0];
    expect(update.data).toMatchObject({ status: 'REVIEW', providerPaymentId: 'pay_1' });
    expect(update.data.reviewReason).toMatch(reason);
    expect(h.tx.emailNotification.create.mock.calls.map((call) => call[0].data)).toEqual([
      { type: 'PAYMENT_ALERT_SELLER', toEmail: 'vendeuse@example.com', orderId: 'o1', dedupeKey: `${REF}:PAYMENT_ALERT_SELLER:pay_1` },
    ]);
    expect(h.auditEntry.mock.calls[0]?.[0]).toMatchObject({ action: 'ONLINE_PAYMENT_REVIEW', adminUserId: null });
    expect(h.sendOrderEmailsNow).toHaveBeenCalledWith(REF);
  };

  it('montant confirmé supérieur à celui attendu', async () => {
    h.verifyPayment.mockResolvedValue(verified({ netAmount: '2500.00' }));
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('review');
    expectReview(new RegExp(`ne correspond pas au montant attendu \\(${formatFcfa(2000)}\\)`));
  });
  it('frais ajoutés : un net inférieur au montant attendu est signalé', async () => {
    h.verifyPayment.mockResolvedValue(verified({ netAmount: '1950.00' }));
    expect(await handleSaspayEvent(successEvent(), { ...CONFIG, feeMode: 'ADD_ON' })).toBe('review');
    expectReview(/ne correspond pas/);
  });
  it('devise autre que le FCFA', async () => {
    h.verifyPayment.mockResolvedValue(verified({ currency: 'EUR' }));
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('review');
    expectReview(/Devise reçue : EUR/);
  });
  it('commande annulée entre-temps : l’argent n’est pas enregistré, la vendeuse est alertée', async () => {
    h.tx.order.findUnique.mockResolvedValue(order({ deliveryStatus: 'CANCELLED' }));
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('review');
    expectReview(/annulée/i);
  });
  it('commande déjà payée par ailleurs (acompte saisi à la main entre-temps)', async () => {
    h.tx.order.findUnique.mockResolvedValue(order({ payments: [{ kind: 'DEPOSIT', method: 'WAVE', amount: 2000, voidedAt: null }] }));
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('review');
    expect(h.tx.payment.create).not.toHaveBeenCalled();
  });
  it('seconde transaction pour une tentative déjà réglée (double paiement) : jamais enregistrée, ligne « à vérifier » dédiée', async () => {
    h.tx.paymentAttempt.findUnique.mockResolvedValue({ status: 'SUCCEEDED', providerPaymentId: 'pay_FIRST' });
    expect(await handleSaspayEvent(successEvent(), CONFIG)).toBe('review');
    expect(h.tx.payment.create).not.toHaveBeenCalled();
    expect(h.tx.paymentAttempt.update).not.toHaveBeenCalled();
    expect(h.tx.paymentAttempt.create.mock.calls[0]?.[0].data).toMatchObject({ orderId: 'o1', status: 'REVIEW', providerPaymentId: 'pay_1', amount: 2000 });
    expect(h.tx.paymentAttempt.create.mock.calls[0]?.[0].data.reviewReason).toMatch(/doublon/);
    expect(h.tx.emailNotification.create.mock.calls[0]?.[0].data.dedupeKey).toBe(`${REF}:PAYMENT_ALERT_SELLER:pay_1`);
  });
});
