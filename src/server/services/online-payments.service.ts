import type { Prisma } from '@prisma/client';
import { ORDER_REFERENCE_PATTERN } from '@/lib/constants/order';
import { isOutsideAfrica } from '@/lib/shop/destination-region';
import type { DeliveryStatusValue, PaymentStatusValue } from '@/lib/constants/order-status';
import { PAYMENT_KIND_LABELS, type PaymentKindValue } from '@/lib/constants/payment';
import { ONLINE_ATTEMPT_PREPARING_SECONDS, ONLINE_ATTEMPT_TTL_MINUTES, ONLINE_CURRENCY, ONLINE_PROVIDER, SASPAY_EVENTS } from '@/lib/constants/saspay';
import { STORE_SETTINGS_ID } from '@/lib/constants/store';
import { getServerEnv } from '@/lib/env';
import { formatFcfa } from '@/lib/money';
import { extractHints, onlinePaymentOffer, paidAmountAcceptable, parseProviderAmount, toDecimalAmount, type OnlinePaymentKind, type OnlinePaymentOffer, type OnlinePaymentState, type WebhookHints } from '@/lib/shop/online-payment';
import { checkNewPayment, derivePaymentStatus } from '@/lib/shop/order-admin';
import { isEmailOnlyPhone } from '@/lib/shop/phone';
import type { PaymentLine } from '@/lib/shop/payments';
import { prisma } from '@/server/db';
import { HttpError } from '@/server/http';
import { createCheckoutSession, getSaspayConfig, SaspayError, verifyPayment, type SaspayConfig, type VerifiedPayment } from '@/server/integrations/saspay';
import { logError, logInfo } from '@/server/logger';
import { auditEntry } from '@/server/services/audit.service';
import { sendOrderEmailsNow } from '@/server/services/notifications.service';

// Paiement en ligne (SasPay). Principe : la commande enregistrée fait foi pour le MONTANT ; le prestataire fait foi pour le PAIEMENT, et
// seulement après vérification (`GET /payments/{id}/verify/`). Une redirection de retour ne prouve rien : rien n'est enregistré ni annoncé
// « reçu » avant que le webhook signé, puis la vérification, aient confirmé un paiement `SUCCESS` du bon montant, en FCFA, rattaché à une
// de NOS tentatives. Tout le reste (montant différent, commande annulée, déjà payée…) est mis « à vérifier » : l'argent n'est jamais
// enregistré au hasard et la vendeuse est alertée.

const TX_OPTIONS = { maxWait: 5_000, timeout: 15_000 } as const;
const MAX_CREDIT_TRIES = 3;

const unavailable = () => new HttpError(503, 'SERVICE_UNAVAILABLE', 'Le paiement en ligne n’est pas disponible pour le moment. Notre équipe vous indiquera comment régler.');
const notFound = () => new HttpError(404, 'NOT_FOUND', 'Cette commande est introuvable.');

const PAYMENT_LINE_SELECT = { kind: true, amount: true, voidedAt: true } satisfies Prisma.PaymentSelect;

const ORDER_SELECT = {
  id: true,
  reference: true,
  deliveryStatus: true,
  paymentStatus: true,
  updatedAt: true,
  zoneType: true,
  shippingCountry: true,
  total: true,
  upfrontAmount: true,
  customer: { select: { fullName: true, phone: true, email: true } },
  payments: { select: { ...PAYMENT_LINE_SELECT, method: true } },
} satisfies Prisma.OrderSelect;
type OrderRow = Prisma.OrderGetPayload<{ select: typeof ORDER_SELECT }>;

const paymentLines = (order: Pick<OrderRow, 'payments'>): PaymentLine[] => order.payments.map(({ kind, amount, voidedAt }) => ({ kind, amount, voidedAt }));

const offerContext = (order: OrderRow) => ({
  deliveryStatus: order.deliveryStatus as DeliveryStatusValue,
  zoneType: order.zoneType,
  total: order.total,
  upfrontAmount: order.upfrontAmount,
  payments: paymentLines(order),
  outsideAfrica: isOutsideAfrica(order.zoneType, order.shippingCountry),
});

// ---------------------------------------------------------------------------
// État affiché sur la page de confirmation
// ---------------------------------------------------------------------------

export async function getOnlinePaymentState(reference: string): Promise<OnlinePaymentState> {
  if (!ORDER_REFERENCE_PATTERN.test(reference)) throw notFound();
  const order = await prisma.order.findUnique({ where: { reference }, select: ORDER_SELECT });
  if (!order) throw notFound();

  const online = order.payments.filter((payment) => payment.method === 'ONLINE' && !payment.voidedAt && payment.kind !== 'REFUND');
  const receivedAmount = online.reduce((sum, payment) => sum + payment.amount, 0);
  const received = receivedAmount > 0 ? { amount: receivedAmount } : null;
  if (!getSaspayConfig()) return { enabled: false, offer: null, received };

  const offer = onlinePaymentOffer(offerContext(order));
  return { enabled: true, offer: offer ? { amount: offer.amount, kind: offer.kind } : null, received };
}

// ---------------------------------------------------------------------------
// Démarrer un paiement : ouvrir (ou réutiliser) une session de paiement hébergée
// ---------------------------------------------------------------------------

export interface StartedPayment {
  checkoutUrl: string;
  amount: number;
  kind: OnlinePaymentKind;
}

const siteUrl = (): string | null => getServerEnv().NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '') ?? null;

/**
 * Réserve la tentative de paiement : sous verrou (un clic ou deux onglets ne créent pas deux sessions), on reprend la session déjà ouverte
 * pour le même montant, sinon on en prépare une nouvelle. Le montant est figé ici, calculé par le serveur.
 */
async function reserveAttempt(orderId: string, offer: OnlinePaymentOffer, now: Date) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${orderId}))`;
    const open = await tx.paymentAttempt.findFirst({
      where: { orderId, status: 'PENDING', kind: offer.kind, amount: offer.amount, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, checkoutUrl: true, createdAt: true },
    });
    if (open) return { ...open, reused: true };
    const created = await tx.paymentAttempt.create({
      data: { orderId, provider: ONLINE_PROVIDER, kind: offer.kind, amount: offer.amount, expiresAt: new Date(now.getTime() + ONLINE_ATTEMPT_TTL_MINUTES * 60_000) },
      select: { id: true, checkoutUrl: true, createdAt: true },
    });
    return { ...created, reused: false };
  }, TX_OPTIONS);
}

export async function startOnlinePayment(reference: string, now: Date = new Date()): Promise<StartedPayment> {
  const config = getSaspayConfig();
  if (!config) throw unavailable();
  if (!ORDER_REFERENCE_PATTERN.test(reference)) throw notFound();

  const [order, settings] = await Promise.all([
    prisma.order.findUnique({ where: { reference }, select: ORDER_SELECT }),
    prisma.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { storeName: true, notificationEmail: true, contactEmail: true } }),
  ]);
  if (!order) throw notFound();

  const offer = onlinePaymentOffer(offerContext(order));
  if (!offer) throw new HttpError(409, 'CONFLICT', 'Aucun paiement en ligne n’est attendu pour cette commande.');

  const attempt = await reserveAttempt(order.id, offer, now);
  if (attempt.checkoutUrl) return { checkoutUrl: attempt.checkoutUrl, amount: offer.amount, kind: offer.kind };
  if (attempt.reused && now.getTime() - attempt.createdAt.getTime() < ONLINE_ATTEMPT_PREPARING_SECONDS * 1000) {
    throw new HttpError(409, 'CONFLICT', 'Votre paiement est en cours de préparation. Réessayez dans un instant.', { retryable: true });
  }

  const site = siteUrl();
  // SasPay exige un e-mail client : à défaut, celui de la boutique (le client « WhatsApp » n'en a pas forcément laissé).
  const customerEmail = order.customer.email ?? settings?.contactEmail ?? settings?.notificationEmail;
  if (!customerEmail) {
    logError('online_payment.no_customer_email', { reference });
    throw unavailable();
  }
  try {
    const session = await createCheckoutSession(config, {
      amount: toDecimalAmount(offer.amount),
      description: `Commande ${order.reference}${settings?.storeName ? ` — ${settings.storeName}` : ''}`,
      customerEmail,
      customerName: order.customer.fullName,
      customerPhone: isEmailOnlyPhone(order.customer.phone) ? undefined : order.customer.phone,
      returnUrl: site ? `${site}/commande/confirmation?ref=${encodeURIComponent(order.reference)}&paiement=retour` : undefined,
      metadata: { order_reference: order.reference, attempt_id: attempt.id },
    });
    await prisma.paymentAttempt.update({ where: { id: attempt.id }, data: { sessionId: session.id, checkoutUrl: session.checkoutUrl }, select: { id: true } });
    return { checkoutUrl: session.checkoutUrl, amount: offer.amount, kind: offer.kind };
  } catch (error) {
    // Ni la clé ni le corps envoyé ne sont journalisés : seulement le code HTTP et le code d'erreur du prestataire.
    logError('online_payment.session_failed', { reference, status: error instanceof SaspayError ? error.status : null, code: error instanceof SaspayError ? error.code : null }, error instanceof SaspayError ? undefined : error);
    throw new HttpError(503, 'SERVICE_UNAVAILABLE', 'Le paiement en ligne est momentanément indisponible. Réessayez dans quelques minutes, ou réglez selon les indications de notre équipe.', { retryable: true });
  }
}

// ---------------------------------------------------------------------------
// Événements du prestataire (webhook déjà authentifié par sa signature)
// ---------------------------------------------------------------------------

export type WebhookOutcome = 'ignored' | 'unmatched' | 'pending' | 'failed' | 'credited' | 'duplicate' | 'review';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const keysOf = (value: unknown): string[] => (isRecord(value) ? Object.keys(value).slice(0, 30) : []);

const ATTEMPT_SELECT = { id: true, orderId: true, kind: true, amount: true, status: true, order: { select: { reference: true } } } satisfies Prisma.PaymentAttemptSelect;
type AttemptRow = Prisma.PaymentAttemptGetPayload<{ select: typeof ATTEMPT_SELECT }>;

/**
 * Retrouve NOTRE tentative à partir de ce que dit l'événement : d'abord l'identifiant qu'on a glissé dans `metadata`, puis la session, puis
 * la référence de commande. `pick` départage plusieurs tentatives ouvertes d'une même commande (montants différents).
 */
async function findAttempt(hints: WebhookHints, pick?: (candidates: AttemptRow[]) => AttemptRow | undefined): Promise<AttemptRow | null> {
  if (hints.attemptIds.length > 0) {
    const found = await prisma.paymentAttempt.findFirst({ where: { id: { in: hints.attemptIds } }, select: ATTEMPT_SELECT });
    if (found) return found;
  }
  if (hints.sessionIds.length > 0) {
    const found = await prisma.paymentAttempt.findFirst({ where: { sessionId: { in: hints.sessionIds } }, select: ATTEMPT_SELECT });
    if (found) return found;
  }
  if (hints.references.length > 0) {
    const candidates = await prisma.paymentAttempt.findMany({
      where: { order: { reference: { in: hints.references } }, status: { in: ['PENDING', 'FAILED'] } },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: ATTEMPT_SELECT,
    });
    return (pick ? pick(candidates) : undefined) ?? candidates[0] ?? null;
  }
  return null;
}

/**
 * Parmi plusieurs tentatives d'une même commande, celle que le paiement vérifié règle : le montant exactement égal d'abord ; sinon (frais
 * prélevés, le net est un peu plus bas) la plus petite dont le montant reste compatible, donc la plus proche, jamais une plus grosse au hasard.
 */
function pickByPaidAmount(verified: VerifiedPayment, feeMode: SaspayConfig['feeMode']) {
  return (candidates: AttemptRow[]): AttemptRow | undefined => {
    const paid = parseProviderAmount(verified.amount) ?? parseProviderAmount(verified.netAmount);
    const exact = candidates.find((attempt) => attempt.amount === paid);
    if (exact) return exact;
    return [...candidates].sort((a, b) => a.amount - b.amount).find((attempt) => paidAmountAcceptable({ expected: attempt.amount, feeMode, amount: verified.amount, netAmount: verified.netAmount }));
  };
}

export async function handleSaspayEvent(input: { event: string; data: unknown }, config: SaspayConfig | null = getSaspayConfig()): Promise<WebhookOutcome> {
  if (!config) throw unavailable();
  if (input.event === SASPAY_EVENTS.test) return 'ignored';
  if (input.event === SASPAY_EVENTS.failed) return markFailed(extractHints(input.data));
  if (input.event !== SASPAY_EVENTS.success) return 'ignored'; // règlements, transferts… : accusés de réception, sans rien faire
  return settleSuccess(input.data, config);
}

async function markFailed(hints: WebhookHints): Promise<WebhookOutcome> {
  const attempt = await findAttempt(hints);
  if (!attempt) return 'unmatched';
  await prisma.paymentAttempt.updateMany({ where: { id: attempt.id, status: 'PENDING' }, data: { status: 'FAILED' } });
  return 'failed';
}

async function settleSuccess(data: unknown, config: SaspayConfig): Promise<WebhookOutcome> {
  const hints = extractHints(data);
  const paymentId = hints.paymentId;
  if (!paymentId) {
    logInfo('saspay.webhook.unmatched', { reason: 'no_payment_id', keys: keysOf(data) });
    return 'unmatched';
  }

  // Déjà traité (rejeu du même événement) : rien à refaire.
  const [knownAttempt, knownPayment] = await Promise.all([
    prisma.paymentAttempt.findUnique({ where: { providerPaymentId: paymentId }, select: { status: true } }),
    prisma.payment.findUnique({ where: { providerRef: paymentId }, select: { id: true } }),
  ]);
  if (knownPayment || (knownAttempt && (knownAttempt.status === 'SUCCEEDED' || knownAttempt.status === 'REVIEW'))) return 'duplicate';

  // Jamais sur la seule foi du webhook : on redemande le statut réel. Une panne ici LÈVE (la route répond 5xx, le prestataire réessaiera).
  let verified: VerifiedPayment;
  try {
    verified = await verifyPayment(config, paymentId);
  } catch (error) {
    // Identifiant inconnu ou refusé (404, 400, 422) : ce n'est pas une transaction qu'on peut vérifier, la renvoyer ne changerait rien.
    if (error instanceof SaspayError && (error.status === 400 || error.status === 404 || error.status === 422)) {
      logInfo('saspay.webhook.unverifiable', { status: error.status, code: error.code, keys: keysOf(data) });
      return 'unmatched';
    }
    throw error; // panne passagère, clé refusée, limite de débit… : la route répond 5xx, le prestataire réessaiera
  }
  if (verified.status === 'FAILED') return markFailed(extractHints(data, verified.raw));
  if (verified.status !== 'SUCCESS') {
    logInfo('saspay.webhook.not_final', { status: verified.status });
    return 'pending';
  }

  const merged = extractHints(data, verified.raw);
  const attempt = await findAttempt(merged, pickByPaidAmount(verified, config.feeMode));
  if (!attempt) {
    // Normal pour un paiement qui ne vient pas d'une commande du site (lien de paiement MeeraCash, par exemple). Les NOMS des champs reçus
    // sont journalisés (jamais leurs valeurs) : ils servent à calibrer le rattachement au premier essai en sandbox.
    logInfo('saspay.webhook.unmatched', { reason: 'no_attempt', keys: keysOf(data), verifyKeys: keysOf(verified.raw) });
    return 'unmatched';
  }
  return creditAttempt({ attempt, paymentId, verified, config });
}

// ---------------------------------------------------------------------------
// Enregistrement du paiement vérifié
// ---------------------------------------------------------------------------

class StaleOrderError extends Error {}

const isUniqueViolation = (error: unknown): boolean => typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';

async function creditAttempt(input: { attempt: AttemptRow; paymentId: string; verified: VerifiedPayment; config: SaspayConfig }): Promise<WebhookOutcome> {
  let outcome: WebhookOutcome | null = null;
  for (let attemptNo = 1; outcome === null; attemptNo += 1) {
    try {
      outcome = await creditOnce(input);
    } catch (error) {
      if (isUniqueViolation(error)) return 'duplicate'; // deux webhooks simultanés pour la même transaction : l'autre a gagné
      if (error instanceof StaleOrderError && attemptNo < MAX_CREDIT_TRIES) continue; // la commande a bougé pendant l'écriture (vendeuse, autre onglet) : on relit
      throw error;
    }
  }
  // Tentative immédiate d'envoi (ne lève jamais) : le cron quotidien reprend ce qui échoue.
  if (outcome === 'credited' || outcome === 'review') await sendOrderEmailsNow(input.attempt.order.reference);
  return outcome;
}

/** Pourquoi cet argent ne peut pas être enregistré tout seul ; null si tout est en règle. */
function reviewReason(input: { attempt: AttemptRow; verified: VerifiedPayment; config: SaspayConfig; order: OrderRow }): string | null {
  const { attempt, verified, config, order } = input;
  if (verified.currency !== ONLINE_CURRENCY) return `Devise reçue : ${verified.currency ?? 'inconnue'} (attendu : ${ONLINE_CURRENCY}).`;
  if (!paidAmountAcceptable({ expected: attempt.amount, feeMode: config.feeMode, amount: verified.amount, netAmount: verified.netAmount })) {
    return `Le montant confirmé par SasPay ne correspond pas au montant attendu (${formatFcfa(attempt.amount)}).`;
  }
  const check = checkNewPayment({ deliveryStatus: order.deliveryStatus as DeliveryStatusValue, zoneType: order.zoneType, total: order.total, payments: paymentLines(order) }, { kind: attempt.kind, amount: attempt.amount });
  return check.ok ? null : check.message;
}

async function creditOnce(input: { attempt: AttemptRow; paymentId: string; verified: VerifiedPayment; config: SaspayConfig }): Promise<WebhookOutcome> {
  const { attempt, paymentId, verified } = input;
  const reference = attempt.order.reference;
  return prisma.$transaction(async (tx) => {
    const fresh = await tx.paymentAttempt.findUnique({ where: { id: attempt.id }, select: { status: true, providerPaymentId: true } });
    if (fresh?.providerPaymentId === paymentId && (fresh.status === 'SUCCEEDED' || fresh.status === 'REVIEW')) return 'duplicate';
    const order = await tx.order.findUnique({ where: { id: attempt.orderId }, select: ORDER_SELECT });
    if (!order) return 'unmatched';
    const settings = await tx.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { notificationEmail: true } });

    // Cette tentative a DÉJÀ été réglée par une autre transaction (la cliente a payé deux fois) : ce second paiement n'est jamais
    // enregistré tout seul. Il garde sa propre ligne « à vérifier » (la tentative d'origine est prise) pour que la vendeuse soit alertée.
    const settledByAnother = fresh !== null && (fresh.status === 'SUCCEEDED' || fresh.status === 'REVIEW');
    const reason = settledByAnother
      ? 'Un autre paiement en ligne a déjà été traité pour cette commande : celui-ci est un doublon, à rembourser depuis SasPay.'
      : reviewReason({ attempt, verified, config: input.config, order });

    if (reason !== null) {
      if (settledByAnother) {
        await tx.paymentAttempt.create({
          data: { orderId: order.id, provider: ONLINE_PROVIDER, kind: attempt.kind, amount: attempt.amount, status: 'REVIEW', providerPaymentId: paymentId, reviewReason: reason, expiresAt: new Date() },
          select: { id: true },
        });
      } else {
        await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: 'REVIEW', providerPaymentId: paymentId, reviewReason: reason }, select: { id: true } });
      }
      if (settings?.notificationEmail) {
        await tx.emailNotification.create({ data: { type: 'PAYMENT_ALERT_SELLER', toEmail: settings.notificationEmail, orderId: order.id, dedupeKey: `${reference}:PAYMENT_ALERT_SELLER:${paymentId}` }, select: { id: true } });
      }
      await auditEntry({ action: 'ONLINE_PAYMENT_REVIEW', adminUserId: null, details: { reference, reason, providerRef: paymentId } }, tx);
      return 'review';
    }

    const net = parseProviderAmount(verified.netAmount);
    const note = `SasPay${net !== null && net !== attempt.amount ? ` · net reçu ${formatFcfa(net)}` : ''}`;
    await tx.payment.create({
      data: { orderId: order.id, kind: attempt.kind, method: 'ONLINE', amount: attempt.amount, receivedAt: new Date(), providerRef: paymentId, recordedById: null, note },
      select: { id: true },
    });
    const nextStatus: PaymentStatusValue = derivePaymentStatus({
      deliveryStatus: order.deliveryStatus as DeliveryStatusValue,
      zoneType: order.zoneType,
      total: order.total,
      upfrontAmount: order.upfrontAmount,
      payments: [...paymentLines(order), { kind: attempt.kind, amount: attempt.amount, voidedAt: null }],
    });
    // Écrit seulement si la commande n'a pas bougé depuis sa lecture (même garde que le back-office) : sinon on relit et on recommence.
    const updated = await tx.order.updateMany({ where: { id: order.id, updatedAt: order.updatedAt }, data: { paymentStatus: nextStatus } });
    if (updated.count !== 1) throw new StaleOrderError();
    if (order.paymentStatus !== nextStatus) {
      await tx.orderStatusHistory.create({
        data: { orderId: order.id, kind: 'PAYMENT', previousValue: order.paymentStatus, newValue: nextStatus, changedById: null, note: `${PAYMENT_KIND_LABELS[attempt.kind as PaymentKindValue]} en ligne de ${formatFcfa(attempt.amount)} (SasPay)` },
        select: { id: true },
      });
    }
    await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: 'SUCCEEDED', providerPaymentId: paymentId }, select: { id: true } });
    await auditEntry({ action: 'ONLINE_PAYMENT_RECEIVED', adminUserId: null, details: { reference, kind: attempt.kind, amount: attempt.amount, providerRef: paymentId } }, tx);

    if (order.customer.email) {
      await tx.emailNotification.create({ data: { type: 'PAYMENT_RECEIVED_CUSTOMER', toEmail: order.customer.email, orderId: order.id, dedupeKey: `${reference}:PAYMENT_RECEIVED_CUSTOMER:${paymentId}` }, select: { id: true } });
    }
    if (settings?.notificationEmail) {
      await tx.emailNotification.create({ data: { type: 'PAYMENT_ALERT_SELLER', toEmail: settings.notificationEmail, orderId: order.id, dedupeKey: `${reference}:PAYMENT_ALERT_SELLER:${paymentId}` }, select: { id: true } });
    }
    return 'credited';
  }, TX_OPTIONS);
}
