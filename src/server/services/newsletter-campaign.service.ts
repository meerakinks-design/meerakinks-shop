import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { NEWSLETTER_TEXT } from '@/content/newsletter';
import { promoScopeLabel } from '@/content/promotions';
import { NEWSLETTER_DAILY_CAP } from '@/lib/constants/service-limits';
import {
  NEWSLETTER_BATCH_SIZE,
  NEWSLETTER_CRON_TIME_BUDGET_MS,
  NEWSLETTER_LEASE_MINUTES,
  NEWSLETTER_MAX_ATTEMPTS,
  NEWSLETTER_REQUEST_TIMEOUT_MS,
  NEWSLETTER_RETRY_DELAYS_MINUTES,
  NEWSLETTER_TIME_BUDGET_MS,
  PROMO_EMAIL_MAX_PRODUCTS,
} from '@/lib/constants/newsletter';
import { productPath } from '@/lib/constants/routes';
import { emailProductImageUrl } from '@/lib/shop/email-assets';
import { offersUrl, unsubscribeHeaders, unsubscribePageUrl } from '@/lib/shop/newsletter-links';
import { isOutOfStock } from '@/lib/shop/product-display';
import { resolvePrice, type PromotionRule } from '@/lib/shop/promotion-pricing';
import { STORE_SETTINGS_ID } from '@/lib/constants/store';
import { prisma } from '@/server/db';
import { HttpError } from '@/server/http';
import { createResendTransport, EmailSendError, getEmailConfig, scrubError, type BatchEmail, type EmailTransport } from '@/server/integrations/resend';
import { logError, logInfo } from '@/server/logger';
import { auditEntry } from '@/server/services/audit.service';
import { buildPromoAnnouncementEmail, type PromoEmailProduct } from '@/server/services/email-templates';
import { getSiteUrl, purgePendingSubscribers } from '@/server/services/newsletter.service';

// Annonces de promotion aux abonnées. File d'envoi SÉPARÉE de celle des e-mails de commande (EmailNotification) : une campagne ne retarde
// jamais une alerte de commande. Garanties :
//  - une seule campagne par promotion (NewsletterCampaign.promotionId unique + Promotion.notifiedAt posé une fois) : prolonger ou relancer
//    une promotion n'envoie jamais une seconde annonce ;
//  - jamais deux fois le même e-mail à la même personne (clé unique campagne + abonnée) ;
//  - plafond quotidien = limite du jour − réserve pour les commandes (lib/constants/service-limits.ts) ; le reste part le lendemain ;
//  - chaque envoi est « réservé » par une mise à jour conditionnelle : l'écran d'administration et la tâche planifiée ne peuvent pas envoyer
//    le même e-mail en même temps ;
//  - une abonnée désinscrite entre-temps, ou une promotion terminée, n'est plus servie.
// Journaux : jamais d'adresse ni de jeton.

const MAX_STORED_ERROR_LENGTH = 500;

const startOfUtcDay = (date: Date): Date => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

/** Attente avant la tentative n+1 après l'échec de la tentative n. */
export function newsletterRetryDelayMinutes(failedAttempt: number): number {
  const index = Math.min(Math.max(failedAttempt, 1), NEWSLETTER_RETRY_DELAYS_MINUTES.length) - 1;
  return NEWSLETTER_RETRY_DELAYS_MINUTES[index] ?? NEWSLETTER_RETRY_DELAYS_MINUTES[0];
}

// ---------------------------------------------------------------------------
// Création d'une campagne
// ---------------------------------------------------------------------------

const PROMOTION_SELECT = {
  id: true,
  name: true,
  percent: true,
  scope: true,
  startsAt: true,
  endsAt: true,
  stoppedAt: true,
  notifiedAt: true,
  campaign: { select: { id: true } },
  categories: { select: { categoryId: true, category: { select: { name: true, position: true } } } },
} satisfies Prisma.PromotionSelect;

type PromotionRecord = Prisma.PromotionGetPayload<{ select: typeof PROMOTION_SELECT }>;

const scopeLabelOf = (promotion: Pick<PromotionRecord, 'scope' | 'categories'>): string =>
  promoScopeLabel(
    promotion.scope,
    [...promotion.categories].sort((a, b) => a.category.position - b.category.position).map((item) => item.category.name),
  );

/**
 * Les produits que la promotion met en avant dans l'e-mail : publiés, couverts par la promotion (tout le site ou les catégories cochées),
 * non épuisés, et dont le prix baisse VRAIMENT (même calcul que le site, le devis et la commande : `resolvePrice`). Mis en avant d'abord,
 * puis dans l'ordre de la boutique ; plafonnés (PROMO_EMAIL_MAX_PRODUCTS). Lus UNE fois par appel d'envoi, pas une fois par abonnée.
 * Si la lecture échoue, l'annonce part quand même, sans cartes : une panne de lecture ne doit jamais bloquer une campagne.
 */
export async function loadPromoEmailProducts(promotion: PromotionRecord, site: string, now: Date): Promise<PromoEmailProduct[]> {
  const categoryIds = promotion.categories.map((item) => item.categoryId);
  if (promotion.scope === 'CATEGORIES' && categoryIds.length === 0) return [];
  const rule: PromotionRule = { id: promotion.id, percent: promotion.percent, scope: promotion.scope, categoryIds, startsAt: promotion.startsAt, endsAt: promotion.endsAt, stoppedAt: promotion.stoppedAt };
  try {
    const rows = await prisma.product.findMany({
      where: { status: 'PUBLISHED', ...(promotion.scope === 'CATEGORIES' ? { categoryId: { in: categoryIds } } : {}) },
      orderBy: [{ isFeatured: 'desc' }, { sortOrder: 'asc' }, { name: 'asc' }],
      select: { name: true, slug: true, price: true, salePrice: true, stock: true, categoryId: true, images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true } } },
    });
    const products: PromoEmailProduct[] = [];
    for (const row of rows) {
      if (isOutOfStock(row.stock)) continue;
      const resolved = resolvePrice({ price: row.price, salePrice: row.salePrice }, row.categoryId, [rule], now);
      if (resolved.promotionId === null || resolved.salePrice === null) continue;
      const image = row.images[0];
      products.push({
        name: row.name,
        url: new URL(productPath(row.slug), site).toString(),
        imageUrl: image ? emailProductImageUrl(image.url, 520, site) : null,
        imageAlt: image?.alt?.trim() || row.name,
        regularPrice: row.price,
        promoPrice: resolved.salePrice,
      });
      if (products.length >= PROMO_EMAIL_MAX_PRODUCTS) break;
    }
    return products;
  } catch {
    logError('newsletter.products_unavailable', { promotionId: promotion.id });
    return [];
  }
}

export interface CreatedCampaign {
  id: string;
  totalRecipients: number;
  /** false : les abonnées avaient déjà été prévenues (ou le sont en ce moment) : rien de nouveau n'a été créé. */
  created: boolean;
}

/**
 * Prépare l'annonce d'une promotion : une ligne d'envoi par abonnée ACTIVE (les « en attente » ne reçoivent rien). N'envoie rien : l'envoi
 * se fait par lots (écran « Campagnes » ou tâche planifiée). Idempotent : une promotion n'a jamais qu'une campagne.
 */
export async function createCampaignForPromotion(promotionId: string, now: Date = new Date()): Promise<CreatedCampaign> {
  const promotion = await prisma.promotion.findUnique({ where: { id: promotionId }, select: PROMOTION_SELECT });
  if (!promotion) throw new HttpError(404, 'NOT_FOUND', 'Promotion introuvable.');
  if (promotion.campaign) {
    const existing = await prisma.newsletterCampaign.findUnique({ where: { id: promotion.campaign.id }, select: { id: true, totalRecipients: true } });
    return { id: promotion.campaign.id, totalRecipients: existing?.totalRecipients ?? 0, created: false };
  }
  if (promotion.stoppedAt || promotion.endsAt.getTime() <= now.getTime()) {
    throw new HttpError(409, 'CONFLICT', 'Cette promotion est terminée : inutile de prévenir les abonnées.');
  }

  const subscribers = await prisma.newsletterSubscriber.findMany({ where: { status: 'ACTIVE' }, select: { id: true } });
  const subject = NEWSLETTER_TEXT.announceEmail.subject(promotion.percent, scopeLabelOf(promotion), promotion.endsAt);

  const outcome = await prisma.$transaction(async (tx) => {
    // « Une seule annonce par promotion » : la réservation réussit pour UNE seule exécution.
    const claim = await tx.promotion.updateMany({ where: { id: promotionId, notifiedAt: null }, data: { notifiedAt: now } });
    if (claim.count !== 1) return null;
    const campaign = await tx.newsletterCampaign.create({
      data: {
        promotionId,
        subject,
        totalRecipients: subscribers.length,
        status: subscribers.length === 0 ? 'DONE' : 'QUEUED',
        ...(subscribers.length === 0 ? { startedAt: now, finishedAt: now } : {}),
      },
      select: { id: true },
    });
    if (subscribers.length > 0) {
      await tx.newsletterDelivery.createMany({ data: subscribers.map((subscriber) => ({ campaignId: campaign.id, subscriberId: subscriber.id })), skipDuplicates: true });
    }
    return campaign;
  });

  if (!outcome) {
    const raced = await prisma.newsletterCampaign.findUnique({ where: { promotionId }, select: { id: true, totalRecipients: true } });
    if (raced) return { id: raced.id, totalRecipients: raced.totalRecipients, created: false };
    throw new HttpError(409, 'CONFLICT', 'Les abonnées ont déjà été prévenues pour cette promotion.');
  }
  logInfo('newsletter.campaign_created', { campaignId: outcome.id, recipients: subscribers.length });
  return { id: outcome.id, totalRecipients: subscribers.length, created: true };
}

// ---------------------------------------------------------------------------
// Envoi par lots
// ---------------------------------------------------------------------------

export interface SendBatchOptions {
  now?: () => Date;
  transport?: EmailTransport;
  timeBudgetMs?: number;
  batchSize?: number;
  timeoutMs?: number;
}

export type StopReason = 'done' | 'cancelled' | 'quota' | 'not_configured' | 'budget' | 'error' | 'nothing_due';

export interface BatchSummary {
  campaignId: string;
  status: 'QUEUED' | 'SENDING' | 'DONE' | 'CANCELLED';
  /** false : clé Resend, expéditeur ou adresse du site manquants ; rien n'a été touché. */
  configured: boolean;
  sent: number;
  failed: number;
  skipped: number;
  retrying: number;
  /** Envois pas encore partis (y compris ceux qui attendent une nouvelle tentative). */
  remaining: number;
  /** Ce qu'il reste du plafond du jour. */
  quotaLeft: number;
  reason: StopReason;
}

interface DueDelivery {
  id: string;
  attempts: number;
  nextAttemptAt: Date;
  subscriber: { id: string; email: string; token: string; status: 'PENDING' | 'ACTIVE' | 'UNSUBSCRIBED' };
}

async function remainingFor(campaignId: string): Promise<number> {
  return prisma.newsletterDelivery.count({ where: { campaignId, status: 'PENDING' } });
}

async function sentToday(now: Date): Promise<number> {
  return prisma.newsletterDelivery.count({ where: { status: 'SENT', sentAt: { gte: startOfUtcDay(now) } } });
}

/** Un envoi qui échoue : nouvelle tentative plus tard (attente croissante), ou abandon définitif. */
function failureData(attempt: number, error: unknown, now: Date): Prisma.NewsletterDeliveryUpdateManyMutationInput {
  const retryable = error instanceof EmailSendError ? error.retryable : true;
  const giveUp = !retryable || attempt >= NEWSLETTER_MAX_ATTEMPTS;
  const message = scrubError(error instanceof Error ? error.message : String(error)).slice(0, MAX_STORED_ERROR_LENGTH);
  return { status: giveUp ? 'FAILED' : 'PENDING', nextAttemptAt: new Date(now.getTime() + (giveUp ? 0 : newsletterRetryDelayMinutes(attempt)) * 60_000), lastError: message };
}

/** Clé d'idempotence du lot : tirée des identifiants des envois (PAS du numéro de tentative) : rejouer le même lot ne l'envoie jamais deux fois. */
const batchKey = (campaignId: string, ids: readonly string[]): string => `nl:${campaignId}:${createHash('sha256').update([...ids].sort().join(',')).digest('hex').slice(0, 32)}`;

/** Annule une campagne : les e-mails pas encore partis ne partiront pas. */
async function cancelInternal(campaignId: string, now: Date): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.newsletterDelivery.updateMany({ where: { campaignId, status: 'PENDING' }, data: { status: 'SKIPPED' } });
    await tx.newsletterCampaign.updateMany({ where: { id: campaignId, status: { in: ['QUEUED', 'SENDING'] } }, data: { status: 'CANCELLED', finishedAt: now } });
  });
}

/**
 * Envoie des lots de la campagne dans la limite du temps, du plafond du jour et du nombre d'envois dus. Appelée en boucle par l'écran
 * « Campagnes » (la vendeuse voit la jauge) et par la tâche planifiée. Ne lève pas d'erreur d'envoi : le résultat dit pourquoi elle s'arrête.
 */
export async function sendCampaignBatch(campaignId: string, options: SendBatchOptions = {}): Promise<BatchSummary> {
  const clock = options.now ?? (() => new Date());
  const campaign = await prisma.newsletterCampaign.findUnique({
    where: { id: campaignId },
    select: {
      id: true,
      status: true,
      promotion: { select: PROMOTION_SELECT },
    },
  });
  if (!campaign) throw new HttpError(404, 'NOT_FOUND', 'Campagne introuvable.');

  const summary: BatchSummary = { campaignId, status: campaign.status, configured: true, sent: 0, failed: 0, skipped: 0, retrying: 0, remaining: 0, quotaLeft: 0, reason: 'nothing_due' };
  const start = clock();
  summary.quotaLeft = Math.max(0, NEWSLETTER_DAILY_CAP - (await sentToday(start)));
  summary.remaining = await remainingFor(campaignId);

  if (campaign.status === 'CANCELLED' || campaign.status === 'DONE') {
    summary.reason = campaign.status === 'DONE' ? 'done' : 'cancelled';
    return summary;
  }

  // Une promotion terminée, arrêtée ou supprimée ne s'annonce plus : on annule plutôt que d'envoyer une offre périmée.
  const promotion = campaign.promotion;
  if (!promotion || promotion.stoppedAt || promotion.endsAt.getTime() <= start.getTime()) {
    await cancelInternal(campaignId, start);
    logInfo('newsletter.campaign_cancelled', { campaignId, reason: 'promotion_ended' });
    return { ...summary, status: 'CANCELLED', remaining: 0, reason: 'cancelled' };
  }

  const config = getEmailConfig();
  const site = getSiteUrl();
  if (!config || !site) {
    logInfo('newsletter.not_configured', { emailConfigured: Boolean(config), siteUrlConfigured: Boolean(site) });
    return { ...summary, configured: false, reason: 'not_configured' };
  }
  const transport = options.transport ?? createResendTransport(config.apiKey);
  const budget = options.timeBudgetMs ?? NEWSLETTER_TIME_BUDGET_MS;
  const batchSize = Math.min(options.batchSize ?? NEWSLETTER_BATCH_SIZE, 100);
  const timeoutMs = options.timeoutMs ?? NEWSLETTER_REQUEST_TIMEOUT_MS;
  const startedAt = Date.now();

  const settings = await prisma.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { storeName: true } });
  const storeName = settings?.storeName ?? 'Meëra Kinks';
  const scopeLabel = scopeLabelOf(promotion);
  const promoProducts = await loadPromoEmailProducts(promotion, site, start);

  if (campaign.status === 'QUEUED') {
    await prisma.newsletterCampaign.updateMany({ where: { id: campaignId, status: 'QUEUED' }, data: { status: 'SENDING', startedAt: start } });
    summary.status = 'SENDING';
  }

  while (true) {
    if (Date.now() - startedAt > budget) {
      summary.reason = 'budget';
      break;
    }
    if (summary.quotaLeft <= 0) {
      summary.reason = 'quota';
      break;
    }
    const now = clock();
    const due = (await prisma.newsletterDelivery.findMany({
      where: { campaignId, status: 'PENDING', nextAttemptAt: { lte: now } },
      orderBy: { id: 'asc' },
      take: Math.min(batchSize, summary.quotaLeft),
      select: { id: true, attempts: true, nextAttemptAt: true, subscriber: { select: { id: true, email: true, token: true, status: true } } },
    })) as DueDelivery[];
    if (due.length === 0) {
      summary.reason = 'nothing_due';
      break;
    }

    // Réservation : réussit pour UNE seule exécution (les valeurs lues doivent être encore celles de la base).
    const claimed: DueDelivery[] = [];
    await Promise.all(
      due.map(async (row) => {
        const claim = await prisma.newsletterDelivery.updateMany({
          where: { id: row.id, status: 'PENDING', nextAttemptAt: row.nextAttemptAt },
          data: { attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + NEWSLETTER_LEASE_MINUTES * 60_000) },
        });
        if (claim.count === 1) claimed.push(row);
      }),
    );
    if (claimed.length === 0) {
      summary.reason = 'nothing_due';
      break;
    }

    // Désinscrite (ou pas encore confirmée) depuis la création de la campagne : on ne lui envoie rien.
    const ignored = claimed.filter((row) => row.subscriber.status !== 'ACTIVE');
    if (ignored.length > 0) {
      await prisma.newsletterDelivery.updateMany({ where: { id: { in: ignored.map((row) => row.id) } }, data: { status: 'SKIPPED' } });
      summary.skipped += ignored.length;
    }
    const toSend = claimed.filter((row) => row.subscriber.status === 'ACTIVE');
    if (toSend.length === 0) continue;

    const emails: BatchEmail[] = toSend.map((row) => {
      const content = buildPromoAnnouncementEmail({
        storeName,
        percent: promotion.percent,
        scopeLabel,
        endsAt: promotion.endsAt,
        shopUrl: offersUrl(site),
        unsubscribeUrl: unsubscribePageUrl(site, row.subscriber.token),
        products: promoProducts,
      });
      return { ...content, from: config.from, to: row.subscriber.email, headers: unsubscribeHeaders(site, row.subscriber.token) };
    });

    const outcome = await deliver(transport, emails, toSend, campaignId, timeoutMs, now);
    summary.sent += outcome.sent;
    summary.failed += outcome.failed;
    summary.retrying += outcome.retrying;
    summary.quotaLeft = Math.max(0, summary.quotaLeft - outcome.sent);
    if (outcome.serviceDown) {
      summary.reason = 'error';
      break;
    }
  }

  summary.remaining = await remainingFor(campaignId);
  const finished = clock();
  if (summary.remaining === 0) {
    await prisma.newsletterCampaign.updateMany({ where: { id: campaignId, status: { in: ['QUEUED', 'SENDING'] } }, data: { status: 'DONE', finishedAt: finished } });
    summary.status = 'DONE';
    summary.reason = 'done';
  }
  logInfo('newsletter.batch', { campaignId, sent: summary.sent, failed: summary.failed, skipped: summary.skipped, retrying: summary.retrying, remaining: summary.remaining, reason: summary.reason });
  return summary;
}

interface DeliverOutcome {
  sent: number;
  failed: number;
  retrying: number;
  /** Resend ne répond pas, ou refuse la configuration : inutile d'insister dans cette exécution. */
  serviceDown: boolean;
}

async function markSent(row: DueDelivery, providerMessageId: string, now: Date): Promise<void> {
  await prisma.newsletterDelivery.updateMany({ where: { id: row.id }, data: { status: 'SENT', sentAt: now, providerMessageId, lastError: null } });
}

async function markFailure(row: DueDelivery, error: unknown, now: Date): Promise<'failed' | 'retrying'> {
  const data = failureData(row.attempts + 1, error, now);
  await prisma.newsletterDelivery.updateMany({ where: { id: row.id }, data });
  logError('newsletter.delivery_failed', { attempt: row.attempts + 1, status: error instanceof EmailSendError ? error.status : null, abandoned: data.status === 'FAILED' });
  return data.status === 'FAILED' ? 'failed' : 'retrying';
}

/**
 * Envoie un lot par `sendBatch` quand le transport le propose. Si Resend refuse le lot pour une raison définitive (par exemple une adresse
 * invalide, 422), on bascule sur des envois UN À UN pour isoler la mauvaise adresse au lieu de bloquer tout le lot. Panne passagère (réseau,
 * 429, 5xx, clé ou domaine à corriger) : toutes les lignes sont reprogrammées avec une attente croissante.
 */
async function deliver(transport: EmailTransport, emails: BatchEmail[], rows: DueDelivery[], campaignId: string, timeoutMs: number, now: Date): Promise<DeliverOutcome> {
  const outcome: DeliverOutcome = { sent: 0, failed: 0, retrying: 0, serviceDown: false };

  const oneByOne = async () => {
    for (const [index, row] of rows.entries()) {
      try {
        const result = await transport.send({ ...(emails[index] as BatchEmail), idempotencyKey: `nl:${row.id}` }, { timeoutMs });
        await markSent(row, result.id, now);
        outcome.sent += 1;
      } catch (error) {
        const kind = await markFailure(row, error, now);
        outcome[kind] += 1;
        if (error instanceof EmailSendError && error.retryable) {
          outcome.serviceDown = true;
          // Le reste du lot attend la prochaine exécution : on remet les lignes non traitées à disposition tout de suite.
          const untouched = rows.slice(index + 1).map((item) => item.id);
          if (untouched.length > 0) await prisma.newsletterDelivery.updateMany({ where: { id: { in: untouched }, status: 'PENDING' }, data: { nextAttemptAt: now } });
          return;
        }
      }
    }
  };

  if (!transport.sendBatch) {
    await oneByOne();
    return outcome;
  }

  try {
    const { ids } = await transport.sendBatch(emails, { idempotencyKey: batchKey(campaignId, rows.map((row) => row.id)), timeoutMs });
    await Promise.all(rows.map((row, index) => markSent(row, ids[index] as string, now)));
    outcome.sent += rows.length;
    return outcome;
  } catch (error) {
    if (error instanceof EmailSendError && !error.retryable) {
      logInfo('newsletter.batch_rejected', { status: error.status, fallback: 'one_by_one' });
      await oneByOne();
      return outcome;
    }
    await Promise.all(rows.map(async (row) => outcome[await markFailure(row, error, now)]++));
    outcome.serviceDown = true;
    return outcome;
  }
}

// ---------------------------------------------------------------------------
// Annulation, lecture, tâche planifiée
// ---------------------------------------------------------------------------

/** Annulation par la vendeuse : les e-mails pas encore partis ne partiront pas. */
export async function cancelCampaign(campaignId: string, adminId: string | null, now: Date = new Date()): Promise<{ id: string }> {
  const campaign = await prisma.newsletterCampaign.findUnique({ where: { id: campaignId }, select: { id: true, status: true } });
  if (!campaign) throw new HttpError(404, 'NOT_FOUND', 'Campagne introuvable.');
  if (campaign.status === 'DONE' || campaign.status === 'CANCELLED') throw new HttpError(409, 'CONFLICT', 'Cette campagne est déjà terminée.');
  await cancelInternal(campaignId, now);
  await auditEntry({ action: 'CAMPAIGN_CANCELLED', adminUserId: adminId, details: { campaignId } });
  return { id: campaignId };
}

/** Promotion arrêtée : son annonce, si elle n'est pas finie, est annulée (on ne prévient pas d'une offre qui n'existe plus). */
export async function cancelCampaignForPromotion(promotionId: string, now: Date = new Date()): Promise<void> {
  const campaign = await prisma.newsletterCampaign.findUnique({ where: { promotionId }, select: { id: true, status: true } });
  if (campaign && (campaign.status === 'QUEUED' || campaign.status === 'SENDING')) await cancelInternal(campaign.id, now);
}

export interface CampaignCounts {
  pending: number;
  sent: number;
  failed: number;
  skipped: number;
}

export interface CampaignSummary {
  id: string;
  subject: string;
  status: 'QUEUED' | 'SENDING' | 'DONE' | 'CANCELLED';
  totalRecipients: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  promotion: { id: string; name: string } | null;
  counts: CampaignCounts;
  /** Dernières erreurs d'envoi (messages de Resend, sans adresse). */
  errors: string[];
}

const CAMPAIGN_SELECT = {
  id: true,
  subject: true,
  status: true,
  totalRecipients: true,
  createdAt: true,
  startedAt: true,
  finishedAt: true,
  promotion: { select: { id: true, name: true } },
} satisfies Prisma.NewsletterCampaignSelect;

async function countsFor(campaignId: string): Promise<CampaignCounts> {
  const [pending, sent, failed, skipped] = await Promise.all([
    prisma.newsletterDelivery.count({ where: { campaignId, status: 'PENDING' } }),
    prisma.newsletterDelivery.count({ where: { campaignId, status: 'SENT' } }),
    prisma.newsletterDelivery.count({ where: { campaignId, status: 'FAILED' } }),
    prisma.newsletterDelivery.count({ where: { campaignId, status: 'SKIPPED' } }),
  ]);
  return { pending, sent, failed, skipped };
}

async function toSummary(row: Prisma.NewsletterCampaignGetPayload<{ select: typeof CAMPAIGN_SELECT }>, withErrors: boolean): Promise<CampaignSummary> {
  const errors = withErrors
    ? (await prisma.newsletterDelivery.findMany({ where: { campaignId: row.id, lastError: { not: null } }, orderBy: { id: 'desc' }, take: 20, select: { lastError: true } }))
        .map((item) => item.lastError)
        .filter((message): message is string => Boolean(message))
    : [];
  return {
    id: row.id,
    subject: row.subject,
    status: row.status,
    totalRecipients: row.totalRecipients,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    promotion: row.promotion,
    counts: await countsFor(row.id),
    // Les mêmes erreurs reviennent sur chaque ligne : on n'en affiche qu'un exemplaire de chaque.
    errors: [...new Set(errors)].slice(0, 5),
  };
}

export async function listCampaigns(): Promise<CampaignSummary[]> {
  const rows = await prisma.newsletterCampaign.findMany({ orderBy: { createdAt: 'desc' }, take: 100, select: CAMPAIGN_SELECT });
  return Promise.all(rows.map((row) => toSummary(row, false)));
}

export async function getCampaign(id: string): Promise<CampaignSummary | null> {
  const row = await prisma.newsletterCampaign.findUnique({ where: { id }, select: CAMPAIGN_SELECT });
  return row ? toSummary(row, true) : null;
}

export interface CronSummary {
  started: number;
  campaigns: number;
  sent: number;
  pendingPurged: number;
}

/**
 * Tâche planifiée quotidienne : (1) lance les annonces « au début de la promotion » dont l'heure est venue, (2) reprend les campagnes qui
 * ne sont pas finies (plafond du jour, nouvelles tentatives), (3) supprime les inscriptions jamais confirmées. Ne lève jamais pour un
 * envoi qui échoue : les e-mails de commande, traités par `processOutbox`, ne doivent pas en dépendre.
 */
export async function processNewsletterCron(options: SendBatchOptions = {}): Promise<CronSummary> {
  const clock = options.now ?? (() => new Date());
  const now = clock();
  const summary: CronSummary = { started: 0, campaigns: 0, sent: 0, pendingPurged: 0 };

  const due = await prisma.promotion.findMany({
    where: { notify: 'AT_START', notifiedAt: null, stoppedAt: null, startsAt: { lte: now }, endsAt: { gt: now } },
    orderBy: { startsAt: 'asc' },
    take: 5,
    select: { id: true },
  });
  for (const promotion of due) {
    try {
      const created = await createCampaignForPromotion(promotion.id, now);
      if (created.created) summary.started += 1;
    } catch (error) {
      logError('newsletter.cron_start_failed', { promotionId: promotion.id }, error);
    }
  }

  const startedAt = Date.now();
  // Budget total du passage : la tâche quotidienne unique partage ses 60 s avec la collecte, les e-mails de commande et la rétention.
  const totalBudget = options.timeBudgetMs ?? NEWSLETTER_CRON_TIME_BUDGET_MS;
  const campaigns = await prisma.newsletterCampaign.findMany({ where: { status: { in: ['QUEUED', 'SENDING'] } }, orderBy: { createdAt: 'asc' }, take: 5, select: { id: true } });
  for (const campaign of campaigns) {
    const remainingBudget = totalBudget - (Date.now() - startedAt);
    if (remainingBudget <= 1_000) break;
    try {
      const result = await sendCampaignBatch(campaign.id, { ...options, timeBudgetMs: remainingBudget });
      summary.campaigns += 1;
      summary.sent += result.sent;
      if (result.reason === 'quota' || result.reason === 'not_configured') break;
    } catch (error) {
      logError('newsletter.cron_batch_failed', { campaignId: campaign.id }, error);
    }
  }

  try {
    summary.pendingPurged = await purgePendingSubscribers(now);
  } catch (error) {
    logError('newsletter.cron_purge_failed', {}, error);
  }
  return summary;
}

/** Ce qui reste du plafond d'envoi de la newsletter aujourd'hui (affiché sur l'écran « Campagnes »). */
export async function newsletterQuotaLeft(now: Date = new Date()): Promise<{ cap: number; sentToday: number; left: number }> {
  const sent = await sentToday(now);
  return { cap: NEWSLETTER_DAILY_CAP, sentToday: sent, left: Math.max(0, NEWSLETTER_DAILY_CAP - sent) };
}
