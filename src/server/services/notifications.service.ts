import type { EmailType, Prisma } from '@prisma/client';
import { formatAbidjanDateTime, sourceLabel } from '@/lib/analytics/classify';
import { parseBackupAlertKey } from '@/lib/backup/alert-key';
import { adminOrigin } from '@/lib/constants/admin-host';
import { FEEDBACK_ADMIN_PATH, FEEDBACK_ENABLED, FEEDBACK_ORDER_PARAM, FEEDBACK_LOW_RATING_MAX, FEEDBACK_TOPIC_LABELS, feedbackIdFromDedupeKey } from '@/lib/constants/feedback';
import { MONITORING_PATH } from '@/lib/constants/service-limits';
import { STORE_SETTINGS_ID } from '@/lib/constants/store';
import { getServerEnv } from '@/lib/env';
import { formatUsage } from '@/lib/monitoring/format';
import { displayPercent, parseAlertDedupeKey, usagePercent } from '@/lib/monitoring/levels';
import { limitFor, metricDefinition, SERVICE_SHORT_LABELS } from '@/lib/monitoring/metrics';
import { prisma } from '@/server/db';
import { createResendTransport, getEmailConfig, EmailSendError, scrubError, type EmailConfig, type EmailFailureReason, type EmailTransport, type OutgoingEmail } from '@/server/integrations/resend';
import { renderReceiptPdf } from '@/server/integrations/pdf';
import { renderReceiptPng } from '@/server/integrations/receipt-image';
import { receiptFilename } from '@/lib/shop/receipt-ticket';
import { ticketModelFromReceiptData } from '@/server/services/receipt-recap';
import { logError, logInfo } from '@/server/logger';
import { buildBackupAlertEmail, buildCustomerReceivedEmail, buildFeedbackAlertEmail, buildMonitorAlertEmail, buildNewVisitorEmail, buildPaymentAlertEmail, buildPaymentReceivedEmail, buildSellerNewOrderEmail, buildStatusChangedEmail, type EmailContent } from '@/server/services/email-templates';
import { netPaid } from '@/lib/shop/payments';
import { sessionIdFromDedupeKey } from '@/server/services/analytics.service';
import { confirmationUrl } from '@/lib/shop/newsletter-links';
import { findOrderConfirmationToken, getSiteUrl } from '@/server/services/newsletter.service';
import { loadOrderDocument } from '@/server/services/receipt-pdf.service';
import { parseReceiptData } from '@/server/services/receipt.service';

// Envoi des emails par « boîte d'envoi » (RM-34, RM-35). Une commande ne dépend JAMAIS d'un email : la ligne
// `EmailNotification` naît dans la transaction de la commande, l'envoi se fait après (tentative immédiate), et le cron
// reprend ce qui a échoué. Chaque ligne est « réservée » par une mise à jour conditionnelle : deux exécutions
// simultanées (tentative immédiate + cron) ne peuvent pas envoyer deux fois le même email.

export const EMAIL_MAX_ATTEMPTS = 6;
/** Délai avant la tentative n+1 après l'échec de la tentative n. Après la 6e tentative : abandon (statut FAILED). */
export const EMAIL_RETRY_DELAYS_MINUTES: readonly [number, ...number[]] = [1, 5, 15, 60, 180];
/** Une ligne « en cours » dont l'exécution a été interrompue redevient disponible après ce délai. */
export const EMAIL_LEASE_MINUTES = 10;

const CRON_LIMIT = 20;
const CRON_TIME_BUDGET_MS = 25_000;
const CRON_TIMEOUT_MS = 10_000;
/** Tentative immédiate, pendant la requête du client : courte, pour ne jamais le faire attendre longtemps. */
const IMMEDIATE_LIMIT = 5;
const IMMEDIATE_CONCURRENCY = 2;
const IMMEDIATE_TIMEOUT_MS = 4_000;
const IMMEDIATE_TIME_BUDGET_MS = 6_000;
const MAX_STORED_ERROR_LENGTH = 500;

/** Délai avant la tentative suivante, selon le numéro de la tentative qui vient d'échouer (1 = la première). */
export function retryDelayMinutes(failedAttempt: number): number {
  const index = Math.min(Math.max(failedAttempt, 1), EMAIL_RETRY_DELAYS_MINUTES.length) - 1;
  return EMAIL_RETRY_DELAYS_MINUTES[index] ?? EMAIL_RETRY_DELAYS_MINUTES[0];
}

export interface OutboxOptions {
  limit?: number;
  timeBudgetMs?: number;
  timeoutMs?: number;
  concurrency?: number;
  /** Se limiter aux emails d'une commande (tentative immédiate). */
  orderReference?: string;
  /** Se limiter à une ligne précise (alerte « Nouvelle visite » : tentative immédiate). */
  dedupeKey?: string;
  now?: () => Date;
  transport?: EmailTransport;
}

export interface OutboxSummary {
  /** false : RESEND_API_KEY ou EMAIL_FROM manquant ; rien n'a été touché, les emails attendent. */
  configured: boolean;
  claimed: number;
  sent: number;
  retrying: number;
  failed: number;
  skipped: number;
}

const emptySummary = (): OutboxSummary => ({ configured: false, claimed: 0, sent: 0, retrying: 0, failed: 0, skipped: 0 });

const DUE_SELECT = { id: true, type: true, toEmail: true, dedupeKey: true, status: true, attempts: true, nextAttemptAt: true, orderId: true } satisfies Prisma.EmailNotificationSelect;
type DueRow = Prisma.EmailNotificationGetPayload<{ select: typeof DUE_SELECT }>;

/** Erreur définitive : réessayer ne servirait à rien. */
class PermanentEmailError extends Error {}

interface ComposedEmail extends EmailContent {
  replyTo?: string;
  attachments?: OutgoingEmail['attachments'];
}

/** Adresse de la commande dans le back-office, pour le bouton « Ouvrir la commande » de l'alerte ; null sans NEXT_PUBLIC_SITE_URL (pas de bouton). */
function adminOrderUrl(orderId: string): string | null {
  const origin = adminOrigin(getServerEnv().NEXT_PUBLIC_SITE_URL);
  return origin ? new URL(`/admin/commandes/${encodeURIComponent(orderId)}`, origin).toString() : null;
}

/** Page Infrastructure du back-office, pour le bouton de l'alerte de surveillance ; null sans NEXT_PUBLIC_SITE_URL (pas de bouton). */
function adminUrl(path: string): string | null {
  const origin = adminOrigin(getServerEnv().NEXT_PUBLIC_SITE_URL);
  return origin ? new URL(path, origin).toString() : null;
}
/** Lien « donner mon avis » du courriel de livraison : la page d'accueil, qui ouvre la fenêtre avec la référence. null si les avis sont désactivés ou sans adresse de site. */
function feedbackLink(reference: string): string | null {
  const site = FEEDBACK_ENABLED ? getServerEnv().NEXT_PUBLIC_SITE_URL : undefined;
  if (!site) return null;
  const url = new URL('/', site);
  url.searchParams.set(FEEDBACK_ORDER_PARAM, reference);
  return url.toString();
}
const adminInfrastructureUrl = (): string | null => adminUrl(MONITORING_PATH);

/** Construit l'email d'une ligne. Le reçu PDF n'est joint qu'à l'alerte de la vendeuse. */
async function composeEmail(row: DueRow): Promise<ComposedEmail> {
  if (row.type === 'NEW_VISITOR') {
    // La visite est retrouvée par la clé de déduplication (`NEW_VISITOR:<id de visite>`). Visite déjà purgée ou effacée
    // (refus du visiteur entre-temps) : rien à envoyer, et réessayer ne servirait à rien.
    const sessionId = sessionIdFromDedupeKey(row.dedupeKey);
    const [settings, session] = await Promise.all([
      prisma.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { storeName: true } }),
      sessionId
        ? prisma.visitorSession.findUnique({ where: { id: sessionId }, select: { country: true, region: true, city: true, source: true, landingPath: true, device: true, browser: true, firstSeenAt: true } })
        : Promise.resolve(null),
    ]);
    if (!session) throw new PermanentEmailError('Visite introuvable (effacée ou purgée).');
    return buildNewVisitorEmail({
      storeName: settings?.storeName ?? 'Meëra Kinks',
      sourceLabel: sourceLabel(session.source),
      landingPath: session.landingPath,
      country: session.country,
      region: session.region,
      city: session.city,
      device: session.device,
      browser: session.browser,
      arrivedAt: formatAbidjanDateTime(session.firstSeenAt),
    });
  }
  if (row.type === 'MONITOR_ALERT') {
    // Le service, la mesure et le niveau sont dans la clé de déduplication (`monitor:SERVICE:MESURE:NIVEAU:AAAA-MM`) ; les chiffres
    // sont ceux du dernier relevé. Relevé déjà purgé ou clé illisible : rien à envoyer, et réessayer ne servirait à rien.
    const key = parseAlertDedupeKey(row.dedupeKey);
    if (!key) throw new PermanentEmailError('Alerte de surveillance illisible.');
    const [settings, snapshot] = await Promise.all([
      prisma.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { storeName: true } }),
      prisma.serviceUsageSnapshot.findFirst({ where: { service: key.service, metric: key.metric }, orderBy: { takenAt: 'desc' }, select: { used: true, limit: true, unit: true, takenAt: true } }),
    ]);
    const definition = metricDefinition(key.service, key.metric);
    if (!snapshot || !definition) throw new PermanentEmailError('Relevé de consommation introuvable (purgé).');
    const limit = snapshot.limit ?? limitFor(key.service, key.metric);
    return buildMonitorAlertEmail({
      storeName: settings?.storeName ?? 'Meëra Kinks',
      serviceLabel: SERVICE_SHORT_LABELS[key.service],
      metricLabel: definition.label,
      level: key.level,
      usedLabel: formatUsage(snapshot.used, definition.unit),
      limitLabel: limit === null ? '—' : formatUsage(limit, definition.unit),
      percent: displayPercent(usagePercent(snapshot.used, limit) ?? 0),
      measuredAt: formatAbidjanDateTime(snapshot.takenAt),
      adminUrl: adminInfrastructureUrl(),
    });
  }
  if (row.type === 'BACKUP_ALERT_SELLER') {
    // Le motif est dans la clé de déduplication (`backup-alert:<MOTIF>:<jeton>`) ; la date de la dernière sauvegarde réussie est relue ici.
    const key = parseBackupAlertKey(row.dedupeKey);
    if (!key) throw new PermanentEmailError('Alerte de sauvegarde illisible.');
    const [settings, lastOk] = await Promise.all([
      prisma.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { storeName: true } }),
      prisma.backupRun.findFirst({ where: { status: 'OK' }, orderBy: { finishedAt: 'desc' }, select: { finishedAt: true } }),
    ]);
    return buildBackupAlertEmail({ storeName: settings?.storeName ?? 'Meëra Kinks', reason: key.kind, lastSuccess: lastOk ? formatAbidjanDateTime(lastOk.finishedAt) : null, adminUrl: adminInfrastructureUrl() });
  }
  if (row.type === 'FEEDBACK_ALERT_SELLER') {
    // Le retour est retrouvé par la clé de déduplication (`feedback:<id>`). Retour supprimé entre-temps : plus rien à annoncer, pas de nouvel essai.
    const feedbackId = feedbackIdFromDedupeKey(row.dedupeKey);
    if (!feedbackId) throw new PermanentEmailError('Alerte de retour illisible.');
    const [settings, feedback] = await Promise.all([
      prisma.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { storeName: true } }),
      prisma.feedback.findUnique({ where: { id: feedbackId }, select: { siteRating: true, serviceRating: true, topics: true, message: true, orderId: true, wantsReply: true, createdAt: true } }),
    ]);
    if (!feedback) throw new PermanentEmailError('Retour supprimé : alerte abandonnée.');
    const low = feedback.siteRating <= FEEDBACK_LOW_RATING_MAX || (feedback.serviceRating !== null && feedback.serviceRating <= FEEDBACK_LOW_RATING_MAX);
    return buildFeedbackAlertEmail({
      storeName: settings?.storeName ?? 'Meëra Kinks',
      siteRating: feedback.siteRating,
      serviceRating: feedback.serviceRating,
      topicLabels: feedback.topics.map((topic) => FEEDBACK_TOPIC_LABELS[topic]),
      message: feedback.message,
      verified: feedback.orderId !== null,
      wantsReply: feedback.wantsReply,
      low,
      receivedAt: formatAbidjanDateTime(feedback.createdAt),
      adminUrl: adminUrl(FEEDBACK_ADMIN_PATH),
    });
  }
  if (!row.orderId) throw new PermanentEmailError('Email sans commande associée.');
  const order = await loadOrderDocument({ id: row.orderId });
  if (!order?.receipt) throw new PermanentEmailError('Commande ou reçu introuvable.');

  let receipt;
  try {
    receipt = parseReceiptData(order.receipt.data);
  } catch {
    throw new PermanentEmailError('Les données figées du reçu sont illisibles.');
  }
  const settings = await prisma.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { storeName: true, contactEmail: true } });
  const storeName = settings?.storeName ?? receipt.shop.name;

  const type: EmailType = row.type;
  switch (type) {
    case 'NEW_ORDER_SELLER': {
      // Le reçu joint est LE MÊME ticket (PNG, format POS-58) que celui téléchargé par la cliente. Si le dessin serveur échoue (moteur
      // d'images indisponible…), on joint l'ancien PDF A4 : l'e-mail de la vendeuse ne doit jamais rester bloqué pour un souci d'image.
      let attachment: { filename: string; content: string };
      let receiptFormat: 'png' | 'pdf' = 'png';
      try {
        const png = await renderReceiptPng(ticketModelFromReceiptData(order.reference, receipt, storeName));
        attachment = { filename: receiptFilename(order.reference), content: png.toString('base64') };
      } catch (error) {
        logError('receipt.png_failed', { reference: order.reference, message: scrubError(error instanceof Error ? error.message : String(error)) });
        const pdf = await renderReceiptPdf({ number: order.receipt.number, reference: order.reference, receipt, payments: order.payments });
        attachment = { filename: `${order.receipt.number}.pdf`, content: Buffer.from(pdf).toString('base64') };
        receiptFormat = 'pdf';
      }
      return {
        ...buildSellerNewOrderEmail({ reference: order.reference, receipt, customerNote: order.customerNote, storeName, adminUrl: adminOrderUrl(order.id), receiptFormat }),
        ...(receipt.customer.email ? { replyTo: receipt.customer.email } : {}),
        attachments: [attachment],
      };
    }
    case 'ORDER_RECEIVED_CUSTOMER': {
      // Case « recevoir les offres » cochée à la commande : le bouton de confirmation est ajouté à CET accusé de réception (aucun e-mail en
      // plus). Meilleur effort : un souci de lecture de l'inscription ne doit jamais bloquer l'accusé de réception.
      const token = await findOrderConfirmationToken(receipt.customer.email).catch(() => null);
      const site = getSiteUrl();
      return {
        ...buildCustomerReceivedEmail({ reference: order.reference, receipt, storeName, newsletterConfirmUrl: token && site ? confirmationUrl(site, token) : null }),
        ...(settings?.contactEmail ? { replyTo: settings.contactEmail } : {}),
      };
    }
    case 'STATUS_CHANGED_CUSTOMER':
      return { ...buildStatusChangedEmail({ reference: order.reference, receipt, storeName, deliveryStatus: order.deliveryStatus, feedbackUrl: feedbackLink(order.reference) }), ...(settings?.contactEmail ? { replyTo: settings.contactEmail } : {}) };
    case 'PAYMENT_RECEIVED_CUSTOMER': {
      // Le paiement est retrouvé par son identifiant de transaction, porté par la clé de déduplication (`<réf>:PAYMENT_RECEIVED_CUSTOMER:<id>`).
      const providerRef = paymentIdFromDedupeKey(row.dedupeKey);
      const payment = providerRef ? await prisma.payment.findUnique({ where: { providerRef }, select: { amount: true } }) : null;
      if (!payment) throw new PermanentEmailError('Paiement introuvable.');
      const remaining = receipt.amounts.total === null ? null : Math.max(receipt.amounts.total - netPaid(order.payments), 0);
      return { ...buildPaymentReceivedEmail({ reference: order.reference, receipt, storeName, amount: payment.amount, remaining }), ...(settings?.contactEmail ? { replyTo: settings.contactEmail } : {}) };
    }
    case 'PAYMENT_ALERT_SELLER': {
      const providerPaymentId = paymentIdFromDedupeKey(row.dedupeKey);
      const attempt = providerPaymentId ? await prisma.paymentAttempt.findUnique({ where: { providerPaymentId }, select: { status: true, amount: true, reviewReason: true } }) : null;
      if (!attempt) throw new PermanentEmailError('Tentative de paiement introuvable.');
      return {
        ...buildPaymentAlertEmail({ reference: order.reference, storeName, customerName: receipt.customer.fullName, outcome: attempt.status === 'REVIEW' ? 'REVIEW' : 'RECEIVED', amount: attempt.amount, reason: attempt.reviewReason, adminUrl: adminOrderUrl(order.id) }),
        ...(receipt.customer.email ? { replyTo: receipt.customer.email } : {}),
      };
    }
  }
}

/** Identifiant de transaction du prestataire, dernier morceau de la clé de déduplication des emails de paiement (`<réf>:<TYPE>:<id>`). */
export function paymentIdFromDedupeKey(dedupeKey: string): string | null {
  const parts = dedupeKey.split(':');
  return parts.length >= 3 && parts[2] ? parts.slice(2).join(':') : null;
}

function describeFailure(error: unknown): { message: string; retryable: boolean; status: number | null; code: string | null; reason: EmailFailureReason } {
  if (error instanceof EmailSendError) return { message: error.message, retryable: error.retryable, status: error.status, code: error.code, reason: error.reason };
  if (error instanceof PermanentEmailError) return { message: error.message, retryable: false, status: null, code: null, reason: 'other' };
  return { message: scrubError(error instanceof Error ? error.message : String(error)), retryable: true, status: null, code: null, reason: 'other' };
}

interface RowContext {
  config: EmailConfig;
  transport: EmailTransport;
  clock: () => Date;
  timeoutMs: number;
}

async function settle(id: string, data: Prisma.EmailNotificationUpdateManyMutationInput): Promise<void> {
  // Seulement si la ligne est toujours « en cours » : un renvoi manuel entre-temps ne doit pas être écrasé.
  await prisma.emailNotification.updateMany({ where: { id, status: 'PROCESSING' }, data });
}

async function processRow(row: DueRow, context: RowContext): Promise<'sent' | 'retrying' | 'failed' | 'skipped'> {
  const now = context.clock();
  // Réservation atomique : réussit pour UNE seule exécution (les valeurs lues doivent être encore celles de la base).
  const claim = await prisma.emailNotification.updateMany({
    where: { id: row.id, status: row.status, nextAttemptAt: row.nextAttemptAt },
    data: { status: 'PROCESSING', attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + EMAIL_LEASE_MINUTES * 60_000) },
  });
  if (claim.count !== 1) return 'skipped';

  const attempt = row.attempts + 1;
  try {
    const email = await composeEmail(row);
    // Une clé par tentative : une réponse d'échec mise en cache par le prestataire ne doit pas bloquer la suivante.
    const sent = await context.transport.send(
      { ...email, from: context.config.from, to: row.toEmail, idempotencyKey: `${row.dedupeKey}:a${attempt}` },
      { timeoutMs: context.timeoutMs },
    );
    await settle(row.id, { status: 'SENT', sentAt: context.clock(), providerMessageId: sent.id, lastError: null });
    logInfo('email.sent', { type: row.type, attempt });
    return 'sent';
  } catch (error) {
    const failure = describeFailure(error);
    const giveUp = !failure.retryable || attempt >= EMAIL_MAX_ATTEMPTS;
    await settle(row.id, {
      status: giveUp ? 'FAILED' : 'PENDING',
      nextAttemptAt: new Date(context.clock().getTime() + (giveUp ? 0 : retryDelayMinutes(attempt)) * 60_000),
      lastError: failure.message.slice(0, MAX_STORED_ERROR_LENGTH),
    });
    // Jamais d'adresse ni de contenu dans le journal : le type, le numéro de tentative, le code HTTP et la cause classée
    // (`reason`, sans donnée personnelle) suffisent. `reason` distingue un 403 « domaine non vérifié » d'un 403 « clé » ou « mode test ».
    logError('email.failed', { type: row.type, attempt, status: failure.status, code: failure.code, reason: failure.reason, retryable: failure.retryable, abandoned: giveUp });
    return giveUp ? 'failed' : 'retrying';
  }
}

async function runWithConcurrency<T>(items: readonly T[], concurrency: number, task: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await task(item as T);
    }
  });
  await Promise.all(workers);
}

/**
 * Traite les emails en attente dont l'heure est venue : réserve, construit, envoie, puis marque envoyé, à réessayer ou
 * abandonné. Sans clé Resend ni expéditeur valide, ne touche à rien (les emails attendent la configuration).
 */
export async function processOutbox(options: OutboxOptions = {}): Promise<OutboxSummary> {
  const summary = emptySummary();
  const config = getEmailConfig();
  if (!config) {
    logInfo('email.not_configured');
    return summary;
  }
  summary.configured = true;

  const clock = options.now ?? (() => new Date());
  const context: RowContext = {
    config,
    transport: options.transport ?? createResendTransport(config.apiKey),
    clock,
    timeoutMs: options.timeoutMs ?? CRON_TIMEOUT_MS,
  };
  const started = Date.now();
  const budget = options.timeBudgetMs ?? CRON_TIME_BUDGET_MS;

  // « Disponible » = en attente, ou « en cours » mais dont la réservation a expiré (exécution interrompue).
  const due = await prisma.emailNotification.findMany({
    where: {
      status: { in: ['PENDING', 'PROCESSING'] },
      nextAttemptAt: { lte: clock() },
      ...(options.orderReference ? { order: { reference: options.orderReference } } : {}),
      ...(options.dedupeKey ? { dedupeKey: options.dedupeKey } : {}),
    },
    orderBy: { nextAttemptAt: 'asc' },
    take: options.limit ?? CRON_LIMIT,
    select: DUE_SELECT,
  });

  await runWithConcurrency(due, options.concurrency ?? 1, async (row) => {
    if (Date.now() - started > budget) return; // pas de nouvelle ligne : elle sera reprise à la prochaine exécution
    const outcome = await processRow(row, context);
    if (outcome === 'skipped') {
      summary.skipped += 1;
      return;
    }
    summary.claimed += 1;
    if (outcome === 'sent') summary.sent += 1;
    else if (outcome === 'retrying') summary.retrying += 1;
    else summary.failed += 1;
  });

  return summary;
}

/**
 * Tentative immédiate après la création d'une commande (cahier §6.3, point 4). Ne lève JAMAIS : la commande est déjà
 * enregistrée, un échec ici laisse simplement les lignes en attente pour le cron.
 */
export async function sendOrderEmailsNow(reference: string): Promise<OutboxSummary | null> {
  try {
    return await processOutbox({
      orderReference: reference,
      limit: IMMEDIATE_LIMIT,
      concurrency: IMMEDIATE_CONCURRENCY,
      timeoutMs: IMMEDIATE_TIMEOUT_MS,
      timeBudgetMs: IMMEDIATE_TIME_BUDGET_MS,
    });
  } catch (error) {
    logError('email.immediate_failed', { reference }, error);
    return null;
  }
}

/** Tentative immédiate de l'alerte « Nouvelle visite ». Ne lève JAMAIS : sans clé Resend, la ligne attend le cron. */
export async function sendVisitorAlertNow(dedupeKey: string): Promise<OutboxSummary | null> {
  try {
    return await processOutbox({ dedupeKey, limit: 1, concurrency: 1, timeoutMs: IMMEDIATE_TIMEOUT_MS, timeBudgetMs: IMMEDIATE_TIME_BUDGET_MS });
  } catch (error) {
    logError('email.visitor_alert_failed', {}, error);
    return null;
  }
}

/** Tentative immédiate de l'alerte « Nouveau retour client ». Ne lève JAMAIS : sans clé Resend, la ligne attend le cron. */
export async function sendFeedbackAlertNow(dedupeKey: string): Promise<OutboxSummary | null> {
  try {
    return await processOutbox({ dedupeKey, limit: 1, concurrency: 1, timeoutMs: IMMEDIATE_TIMEOUT_MS, timeBudgetMs: IMMEDIATE_TIME_BUDGET_MS });
  } catch (error) {
    logError('email.feedback_alert_failed', {}, error);
    return null;
  }
}

/** Tentative immédiate d'une alerte de surveillance (bouton « Actualiser »). Ne lève JAMAIS : sans clé Resend, la ligne attend le cron. */
export async function sendMonitorAlertNow(dedupeKey: string): Promise<OutboxSummary | null> {
  try {
    return await processOutbox({ dedupeKey, limit: 1, concurrency: 1, timeoutMs: IMMEDIATE_TIMEOUT_MS, timeBudgetMs: IMMEDIATE_TIME_BUDGET_MS });
  } catch (error) {
    logError('email.monitor_alert_failed', {}, error);
    return null;
  }
}

/** Relance un email abandonné (bouton « Renvoyer » du back-office, étape 10). Vrai si la ligne était bien à l'état FAILED. */
export async function requeueEmail(id: string): Promise<boolean> {
  const result = await prisma.emailNotification.updateMany({
    where: { id, status: 'FAILED' },
    data: { status: 'PENDING', attempts: 0, nextAttemptAt: new Date(), lastError: null },
  });
  return result.count === 1;
}
