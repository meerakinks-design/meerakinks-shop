import type { Prisma } from '@prisma/client';
import { PROMO_TEXT, formatPromoDay, promoScopeLabel } from '@/content/promotions';
import { MAX_ACTIVE_PROMOTIONS } from '@/lib/constants/promotions';
import { periodsOverlap, pickBannerPromotion, promotionState, type PromotionRule, type PromotionState } from '@/lib/shop/promotion-pricing';
import { checkPromotionDates, type PromotionCreateData, type PromotionUpdateData } from '@/lib/validation/promotion.schema';
import { prisma } from '@/server/db';
import { HttpError } from '@/server/http';
import { auditEntry } from '@/server/services/audit.service';
import { revalidatePromotions } from '@/server/services/catalog-cache';
import { cancelCampaignForPromotion, createCampaignForPromotion } from '@/server/services/newsletter-campaign.service';
import { logError } from '@/server/logger';

// Promotions : lecture (prix, bandeau) et gestion (back-office). Une promotion n'a AUCUN statut stocké : « active » se calcule à partir
// des dates et de l'arrêt manuel. Le prix facturé ne vient jamais du navigateur : il passe par `resolvePrice` (lib/shop/promotion-pricing).

type PromotionDb = Pick<Prisma.TransactionClient, 'promotion'>;

const skipDatabase = () => process.env.SKIP_DB_AT_BUILD === '1';

const notFound = () => new HttpError(404, 'NOT_FOUND', 'Promotion introuvable.');

const RULE_SELECT = {
  id: true,
  percent: true,
  scope: true,
  startsAt: true,
  endsAt: true,
  stoppedAt: true,
  categories: { select: { categoryId: true } },
} satisfies Prisma.PromotionSelect;

type RuleRow = Prisma.PromotionGetPayload<{ select: typeof RULE_SELECT }>;

const toRule = (row: RuleRow): PromotionRule => ({
  id: row.id,
  percent: row.percent,
  scope: row.scope,
  categoryIds: row.categories.map((item) => item.categoryId),
  startsAt: row.startsAt,
  endsAt: row.endsAt,
  stoppedAt: row.stoppedAt,
});

/**
 * Promotions actives à l'instant `now` (non arrêtées, début inclus, fin exclue). Lue SANS cache : le devis et la commande l'appellent
 * avec le `now` capturé une seule fois par requête, donc jamais de prix périmé à la facturation. Fonctionne avec `prisma` comme avec une
 * transaction (`tx`).
 */
export async function loadActivePromotions(db: PromotionDb, now: Date): Promise<PromotionRule[]> {
  const rows = await db.promotion.findMany({
    where: { stoppedAt: null, startsAt: { lte: now }, endsAt: { gt: now } },
    select: RULE_SELECT,
  });
  return rows.map(toRule);
}

/** Lecture publique (pages de la boutique) : liste vide pendant un build sans base de données. */
export async function getActivePromotions(now: Date = new Date()): Promise<PromotionRule[]> {
  if (skipDatabase()) return [];
  return loadActivePromotions(prisma, now);
}

// ---------------------------------------------------------------------------
// Bandeau du site
// ---------------------------------------------------------------------------

export interface BannerPromotion {
  id: string;
  /** Texte affiché (celui de la vendeuse, sinon généré). */
  text: string;
  percent: number;
  /** Fin de la promotion (ISO) : le petit composant client masque le bandeau dès qu'elle est dépassée. */
  endsAt: string;
  cta: string;
  href: string;
}

/** Promotion à annoncer dans le héros de la landing, ou null. Rendue côté serveur : le bandeau est dans le HTML initial (aucun décalage de mise en page). */
export async function getBannerPromotion(now: Date = new Date()): Promise<BannerPromotion | null> {
  if (skipDatabase()) return null;
  const rows = await prisma.promotion.findMany({
    where: { stoppedAt: null, startsAt: { lte: now }, endsAt: { gt: now } },
    select: {
      ...RULE_SELECT,
      bannerText: true,
      categories: { select: { categoryId: true, category: { select: { name: true, position: true } } } },
    },
  });
  const rules = rows.map((row) => ({ ...toRule(row), bannerText: row.bannerText, names: [...row.categories].sort((a, b) => a.category.position - b.category.position).map((item) => item.category.name) }));
  const chosen = pickBannerPromotion(rules, now);
  if (!chosen) return null;
  return {
    id: chosen.id,
    text: chosen.bannerText?.trim() || PROMO_TEXT.banner(chosen.percent, promoScopeLabel(chosen.scope, chosen.names), chosen.endsAt),
    percent: chosen.percent,
    endsAt: chosen.endsAt.toISOString(),
    cta: PROMO_TEXT.bannerCta,
    href: PROMO_TEXT.bannerHref,
  };
}

// ---------------------------------------------------------------------------
// Back-office : liste, détail, statistiques
// ---------------------------------------------------------------------------

export interface PromotionStats {
  orders: number;
  items: number;
  revenue: number;
}

export interface PromotionSummary {
  id: string;
  name: string;
  percent: number;
  scope: 'ALL' | 'CATEGORIES';
  categoryNames: string[];
  startsAt: string;
  endsAt: string;
  stoppedAt: string | null;
  bannerText: string | null;
  state: PromotionState;
  stats: PromotionStats;
  /** Annonce aux abonnées : quand elle part, si elle est déjà partie, et sa campagne. */
  notify: 'NONE' | 'NOW' | 'AT_START';
  notifiedAt: string | null;
  campaign: { id: string; status: 'QUEUED' | 'SENDING' | 'DONE' | 'CANCELLED' } | null;
}

const SUMMARY_SELECT = {
  id: true,
  name: true,
  percent: true,
  scope: true,
  startsAt: true,
  endsAt: true,
  stoppedAt: true,
  bannerText: true,
  notify: true,
  notifiedAt: true,
  campaign: { select: { id: true, status: true } },
  categories: { select: { category: { select: { name: true, position: true } } } },
} satisfies Prisma.PromotionSelect;

type SummaryRow = Prisma.PromotionGetPayload<{ select: typeof SUMMARY_SELECT }>;

const EMPTY_STATS: PromotionStats = { orders: 0, items: 0, revenue: 0 };

/**
 * Commandes, articles vendus et chiffre d'affaires de chaque promotion (via OrderItem.promotionId). Une commande annulée ne compte pas.
 * Le volume d'une boutique de cette taille reste petit : on additionne ici plutôt que de multiplier les requêtes groupées.
 */
async function loadStats(ids: readonly string[]): Promise<Map<string, PromotionStats>> {
  const stats = new Map<string, PromotionStats>();
  if (ids.length === 0) return stats;
  const items = await prisma.orderItem.findMany({
    where: { promotionId: { in: [...ids] }, order: { deliveryStatus: { not: 'CANCELLED' } } },
    select: { promotionId: true, orderId: true, quantity: true, lineTotal: true },
  });
  const orderIds = new Map<string, Set<string>>();
  for (const item of items) {
    if (!item.promotionId) continue;
    const current = stats.get(item.promotionId) ?? { ...EMPTY_STATS };
    current.items += item.quantity;
    current.revenue += item.lineTotal;
    stats.set(item.promotionId, current);
    const seen = orderIds.get(item.promotionId) ?? new Set<string>();
    seen.add(item.orderId);
    orderIds.set(item.promotionId, seen);
  }
  for (const [id, seen] of orderIds) {
    const current = stats.get(id);
    if (current) current.orders = seen.size;
  }
  return stats;
}

function toSummary(row: SummaryRow, stats: PromotionStats, now: Date): PromotionSummary {
  return {
    id: row.id,
    name: row.name,
    percent: row.percent,
    scope: row.scope,
    categoryNames: [...row.categories].sort((a, b) => a.category.position - b.category.position).map((item) => item.category.name),
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    stoppedAt: row.stoppedAt ? row.stoppedAt.toISOString() : null,
    bannerText: row.bannerText,
    state: promotionState(row, now),
    stats,
    notify: row.notify ?? 'NONE',
    notifiedAt: row.notifiedAt ? row.notifiedAt.toISOString() : null,
    campaign: row.campaign ?? null,
  };
}

/** Toutes les promotions, avec leur état à l'instant `now` : l'écran les range en « En cours », « Programmées » et « Terminées ». */
export async function listPromotions(now: Date = new Date()): Promise<PromotionSummary[]> {
  const rows = await prisma.promotion.findMany({ orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }], take: 200, select: SUMMARY_SELECT });
  const stats = await loadStats(rows.map((row) => row.id));
  return rows.map((row) => toSummary(row, stats.get(row.id) ?? { ...EMPTY_STATS }, now));
}

export async function getPromotion(id: string, now: Date = new Date()): Promise<PromotionSummary | null> {
  const row = await prisma.promotion.findUnique({ where: { id }, select: SUMMARY_SELECT });
  if (!row) return null;
  const stats = await loadStats([row.id]);
  return toSummary(row, stats.get(row.id) ?? { ...EMPTY_STATS }, now);
}

/** Ce que le formulaire lit pour l'aperçu des prix en direct : les produits publiés (prix normal, prix permanent) et leur catégorie. */
export interface PreviewProduct {
  id: string;
  name: string;
  price: number;
  salePrice: number | null;
  categoryId: string | null;
}

export async function listPreviewProducts(): Promise<PreviewProduct[]> {
  return prisma.product.findMany({
    where: { status: 'PUBLISHED' },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    take: 500,
    select: { id: true, name: true, price: true, salePrice: true, categoryId: true },
  });
}

export async function listPromotableCategories(): Promise<Array<{ id: string; name: string }>> {
  return prisma.category.findMany({ where: { isArchived: false }, orderBy: [{ position: 'asc' }, { name: 'asc' }], select: { id: true, name: true } });
}

// ---------------------------------------------------------------------------
// Back-office : création, modification, arrêt
// ---------------------------------------------------------------------------

function validationError(field: string, message: string): HttpError {
  return new HttpError(422, 'VALIDATION_ERROR', 'Certaines informations sont invalides.', { fields: { [field]: [message] } });
}

/**
 * Une autre promotion (active ou programmée, non arrêtée) occupe déjà la période : refusé tant que MAX_ACTIVE_PROMOTIONS = 1.
 * `excludeId` : la promotion qu'on est en train de modifier.
 */
async function assertNoOverlap(period: { startsAt: Date; endsAt: Date }, now: Date, excludeId?: string): Promise<void> {
  const others = await prisma.promotion.findMany({
    where: { stoppedAt: null, endsAt: { gt: now }, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
    select: { id: true, startsAt: true, endsAt: true },
  });
  const clashing = others.filter((other) => periodsOverlap(period, other));
  if (clashing.length < MAX_ACTIVE_PROMOTIONS) return;
  const first = [...clashing].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0] as (typeof clashing)[number];
  const message = `Une promotion est déjà prévue du ${formatPromoDay(first.startsAt)} au ${formatPromoDay(first.endsAt)} : arrête-la ou choisis d’autres dates.`;
  throw new HttpError(409, 'CONFLICT', message, { fields: { endsAt: [message] } });
}

export async function createPromotion(data: PromotionCreateData, adminId: string | null, now: Date = new Date()): Promise<{ id: string; campaignId: string | null }> {
  // Un début déjà passé (ou absent) veut dire « maintenant ».
  const startsAt = data.startsAt && data.startsAt.getTime() > now.getTime() ? data.startsAt : now;
  const problem = checkPromotionDates(startsAt, data.endsAt, now);
  if (problem) throw validationError(problem.field, problem.message);
  // « Au début de la promotion » n'a de sens que pour une promotion programmée.
  if (data.notify === 'AT_START' && startsAt.getTime() <= now.getTime()) {
    throw validationError('notify', 'Pour prévenir au début de la promotion, programme un début dans le futur (ou choisis « Tout de suite »).');
  }

  if (data.scope === 'CATEGORIES') {
    const found = await prisma.category.findMany({ where: { id: { in: data.categoryIds }, isArchived: false }, select: { id: true } });
    if (found.length !== data.categoryIds.length) throw validationError('categoryIds', 'Une des catégories choisies n’existe plus. Recharge la page.');
  }

  await assertNoOverlap({ startsAt, endsAt: data.endsAt }, now);

  const created = await prisma.$transaction(async (tx) => {
    const promotion = await tx.promotion.create({
      data: {
        name: data.name,
        percent: data.percent,
        scope: data.scope,
        startsAt,
        endsAt: data.endsAt,
        bannerText: data.bannerText,
        notify: data.notify,
        createdById: adminId,
        ...(data.scope === 'CATEGORIES' ? { categories: { create: data.categoryIds.map((categoryId) => ({ categoryId })) } } : {}),
      },
      select: { id: true },
    });
    await auditEntry(
      {
        action: 'PROMOTION_CREATED',
        adminUserId: adminId,
        details: { promotionId: promotion.id, name: data.name, percent: data.percent, scope: data.scope, startsAt: startsAt.toISOString(), endsAt: data.endsAt.toISOString(), notify: data.notify },
      },
      tx,
    );
    return promotion;
  });
  revalidatePromotions();

  // Annonce « tout de suite » : on PRÉPARE la campagne (une ligne par abonnée active) ; l'envoi se fait par lots depuis l'écran « Campagnes ».
  // Un échec ici ne fait jamais échouer la promotion, déjà enregistrée : la vendeuse peut relancer l'annonce depuis la fiche de la promotion.
  let campaignId: string | null = null;
  if (data.notify === 'NOW') {
    try {
      campaignId = (await createCampaignForPromotion(created.id, now)).id;
    } catch (error) {
      logError('promotion.announce_failed', { promotionId: created.id }, error);
    }
  }
  return { id: created.id, campaignId };
}

/**
 * Prévient les abonnées d'une promotion (bouton de la fiche, ou rattrapage d'une annonce « au début » que la tâche quotidienne n'a pas encore
 * envoyée). Une seule annonce par promotion : un second appel renvoie la campagne existante.
 */
export async function announcePromotion(id: string, now: Date = new Date()): Promise<{ campaignId: string; created: boolean }> {
  const result = await createCampaignForPromotion(id, now);
  return { campaignId: result.id, created: result.created };
}

/** Nom, texte du bandeau, date de fin. Le pourcentage et la portée ne changent plus après la création : on arrête et on recrée. */
export async function updatePromotion(id: string, data: PromotionUpdateData, adminId: string | null, now: Date = new Date()): Promise<{ id: string }> {
  const current = await prisma.promotion.findUnique({ where: { id }, select: { id: true, startsAt: true, endsAt: true, stoppedAt: true } });
  if (!current) throw notFound();

  const changed: string[] = [];
  const patch: Prisma.PromotionUpdateInput = {};
  if (data.name !== undefined) {
    patch.name = data.name;
    changed.push('name');
  }
  if (data.bannerText !== undefined) {
    patch.bannerText = data.bannerText;
    changed.push('bannerText');
  }
  if (data.endsAt !== undefined) {
    const state = promotionState(current, now);
    if (state === 'ended' || state === 'stopped') {
      throw new HttpError(409, 'CONFLICT', 'Cette promotion est terminée : crée-en une nouvelle.', { fields: { endsAt: ['Cette promotion est terminée : crée-en une nouvelle.'] } });
    }
    const problem = checkPromotionDates(current.startsAt, data.endsAt, now);
    if (problem) throw validationError(problem.field, problem.message);
    await assertNoOverlap({ startsAt: current.startsAt, endsAt: data.endsAt }, now, id);
    patch.endsAt = data.endsAt;
    changed.push('endsAt');
  }

  await prisma.$transaction(async (tx) => {
    await tx.promotion.update({ where: { id }, data: patch, select: { id: true } });
    await auditEntry({ action: 'PROMOTION_UPDATED', adminUserId: adminId, details: { promotionId: id, fields: changed.join(',') } }, tx);
  });
  revalidatePromotions();
  return { id };
}

/** Arrêt immédiat : les prix reviennent à la normale tout de suite, la commande suivante est déjà facturée au prix normal. */
export async function stopPromotion(id: string, adminId: string | null, now: Date = new Date()): Promise<{ id: string }> {
  const current = await prisma.promotion.findUnique({ where: { id }, select: { id: true, name: true, startsAt: true, endsAt: true, stoppedAt: true } });
  if (!current) throw notFound();
  const state = promotionState(current, now);
  if (state === 'ended' || state === 'stopped') throw new HttpError(409, 'CONFLICT', 'Cette promotion est déjà terminée.');

  await prisma.$transaction(async (tx) => {
    await tx.promotion.update({ where: { id }, data: { stoppedAt: now }, select: { id: true } });
    await auditEntry({ action: 'PROMOTION_STOPPED', adminUserId: adminId, details: { promotionId: id, name: current.name } }, tx);
  });
  // On ne prévient pas d'une offre qui n'existe plus : l'annonce, si elle n'est pas finie, est annulée.
  try {
    await cancelCampaignForPromotion(id, now);
  } catch (error) {
    logError('promotion.cancel_campaign_failed', { promotionId: id }, error);
  }
  revalidatePromotions();
  return { id };
}
