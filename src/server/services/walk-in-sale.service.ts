import type { Prisma } from '@prisma/client';
import { deliveryFeeFor } from '@/content/livraison';
import { HOME_COUNTRY } from '@/lib/constants/order';
import type { DeliveryStatusValue } from '@/lib/constants/order-status';
import type { ManualPaymentMethodValue } from '@/lib/constants/payment';
import { WALK_IN_HISTORY_NOTE, WALK_IN_PLACE_LABEL } from '@/lib/constants/walk-in';
import { effectiveDelay } from '@/lib/shop/delivery-delay';
import { computeUpfrontAmount } from '@/lib/shop/order-amounts';
import { derivePaymentStatus } from '@/lib/shop/order-admin';
import { formatPlaceLabel, type OrderRecap } from '@/lib/shop/order-types';
import { effectivePrice, isOutOfStock } from '@/lib/shop/product-display';
import { resolvePrice } from '@/lib/shop/promotion-pricing';
import { walkInPhone } from '@/lib/shop/phone';
import { paymentKindFor } from '@/lib/shop/walk-in-ticket';
import type { WalkInSaleInput } from '@/lib/validation/walk-in-sale.schema';
import { prisma } from '@/server/db';
import { HttpError } from '@/server/http';
import { logInfo } from '@/server/logger';
import { auditEntry } from '@/server/services/audit.service';
import { generateOrderReference, randomCode, receiptNumberFor } from '@/server/services/order-reference';
import { priceAndReserve, requireSettings, resolveDestination, TRANSACTION_OPTIONS, type Destination } from '@/server/services/orders.service';
import { computeSubtotal, computeTotal } from '@/server/services/pricing';
import { loadActivePromotions } from '@/server/services/promotions.service';
import { buildReceiptData } from '@/server/services/receipt.service';
import { refreshStockPagesById, withBundleStock } from '@/server/services/stock.service';

// Vente sur place (onglet « Reçu » du catalogue) : la vendeuse a la cliente devant elle, elle compose le reçu, et la vente est enregistrée comme une
// commande (source « saisie à la main ») avec son paiement. Les prix, les promotions, le stock et les frais viennent de la base, exactement comme
// pour une commande du site ; aucun prix n'est lu dans la requête. Aucun e-mail ne part : la vendeuse est déjà avec la cliente.

const MAX_ATTEMPTS = 3;

export interface SaleProductVariant {
  id: string;
  label: string;
  price: number;
  regularPrice: number;
  /** null = stock non suivi. */
  stock: number | null;
}

export interface SaleProduct {
  id: string;
  name: string;
  category: string | null;
  price: number;
  regularPrice: number;
  stock: number | null;
  variants: SaleProductVariant[];
}

export interface SaleZone {
  id: string;
  name: string;
  type: 'ABIDJAN' | 'INTERIOR' | 'INTERNATIONAL';
  fee: number;
}

export interface WalkInSaleResult {
  orderId: string;
  reference: string;
  issuedAt: string;
  shopName: string;
  recap: OrderRecap;
  /** Montant réellement encaissé (0 si rien). */
  paidAmount: number;
  /** false : la même clé a déjà enregistré cette vente, rien n'a été recréé. */
  created: boolean;
}

/** Tous les produits PUBLIÉS, avec le prix que la cliente paierait aujourd'hui (promotion en cours comprise) : de quoi remplir les listes du reçu. */
export async function listSaleProducts(now: Date = new Date()): Promise<SaleProduct[]> {
  const promotions = await loadActivePromotions(prisma, now);
  const rows = await withBundleStock(
    prisma,
    await prisma.product.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        slug: true,
        name: true,
        price: true,
        salePrice: true,
        stock: true,
        categoryId: true,
        category: { select: { name: true } },
        variants: { where: { isActive: true }, orderBy: { position: 'asc' }, select: { id: true, label: true, price: true, salePrice: true, stock: true } },
      },
    }),
  );
  return rows.map((row) => {
    const resolved = resolvePrice({ price: row.price, salePrice: row.salePrice }, row.categoryId, promotions, now);
    return {
      id: row.id,
      name: row.name,
      category: row.category?.name ?? null,
      price: effectivePrice(resolved),
      regularPrice: resolved.price,
      stock: row.stock,
      variants: row.variants.map((variant) => {
        const price = resolvePrice({ price: variant.price ?? row.price, salePrice: variant.salePrice ?? row.salePrice }, row.categoryId, promotions, now);
        return { id: variant.id, label: variant.label, price: effectivePrice(price), regularPrice: price.price, stock: variant.stock };
      }),
    };
  });
}

/** Destinations proposées pour une livraison ou une expédition : les zones actives, avec leurs frais (fixés par type de zone). */
export async function listSaleZones(): Promise<SaleZone[]> {
  const zones = await prisma.deliveryZone.findMany({ where: { isActive: true }, orderBy: [{ type: 'asc' }, { position: 'asc' }, { name: 'asc' }], select: { id: true, name: true, type: true } });
  return zones.map((zone) => ({ id: zone.id, name: zone.name, type: zone.type, fee: deliveryFeeFor(zone.type) }));
}

const ORDER_SELECT = {
  id: true,
  reference: true,
  createdAt: true,
  zoneType: true,
  shippingCity: true,
  shippingCountry: true,
  subtotal: true,
  deliveryFee: true,
  total: true,
  upfrontAmount: true,
  items: { orderBy: { id: 'asc' }, select: { variantLabelSnapshot: true, productNameSnapshot: true, unitPriceSnapshot: true, quantity: true, lineTotal: true } },
  payments: { where: { voidedAt: null }, select: { amount: true, kind: true } },
} satisfies Prisma.OrderSelect;
type OrderRow = Prisma.OrderGetPayload<{ select: typeof ORDER_SELECT }>;

function toResult(row: OrderRow, shopName: string, created: boolean): WalkInSaleResult {
  const pickup = row.shippingCity === WALK_IN_PLACE_LABEL;
  const recap: OrderRecap = {
    reference: row.reference,
    zoneType: row.zoneType,
    placeLabel: pickup ? WALK_IN_PLACE_LABEL : formatPlaceLabel(row.zoneType, row.shippingCity, row.shippingCountry),
    lines: row.items.map((item) => ({
      name: item.variantLabelSnapshot ? `${item.productNameSnapshot} — ${item.variantLabelSnapshot}` : item.productNameSnapshot,
      quantity: item.quantity,
      unitPrice: item.unitPriceSnapshot,
      lineTotal: item.lineTotal,
    })),
    subtotal: row.subtotal,
    deliveryFee: row.deliveryFee,
    total: row.total,
    upfrontAmount: row.upfrontAmount,
  };
  const paidAmount = row.payments.reduce((sum, payment) => sum + (payment.kind === 'REFUND' ? -payment.amount : payment.amount), 0);
  return { orderId: row.id, reference: row.reference, issuedAt: row.createdAt.toISOString(), shopName, recap, paidAmount: Math.max(paidAmount, 0), created };
}

function invalid(field: string, message: string): HttpError {
  return new HttpError(422, 'VALIDATION_ERROR', 'Certaines informations sont invalides.', { fields: { [field]: [message] } });
}

export async function createWalkInSale(input: WalkInSaleInput, admin: { id: string }): Promise<WalkInSaleResult> {
  const settings = await requireSettings(prisma);
  const replay = await prisma.order.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: ORDER_SELECT });
  if (replay) return toResult(replay, settings.storeName, false);

  for (let attempt = 1; ; attempt += 1) {
    try {
      const result = await prisma.$transaction((tx) => insertSale(tx, input, admin, settings.storeName), TRANSACTION_OPTIONS);
      logInfo('order.walk_in_created', { reference: result.reference, lines: result.recap.lines.length, delivery: result.recap.placeLabel !== WALK_IN_PLACE_LABEL });
      await refreshStockPagesById(input.items.map((item) => item.productId));
      return result;
    } catch (error) {
      const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
      const target = String((error as { meta?: { target?: unknown } })?.meta?.target ?? '');
      if (code === 'P2002' && target.includes('idempotencyKey')) {
        const raced = await prisma.order.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: ORDER_SELECT });
        if (raced) return toResult(raced, settings.storeName, false);
      }
      if (!(code === 'P2002' && (target.includes('reference') || target.includes('phone'))) || attempt >= MAX_ATTEMPTS) throw error;
    }
  }
}

async function insertSale(tx: Prisma.TransactionClient, input: WalkInSaleInput, admin: { id: string }, shopName: string): Promise<WalkInSaleResult> {
  const now = new Date();
  const settings = await requireSettings(tx);

  let lines;
  try {
    lines = await priceAndReserve(tx, input.items, now);
  } catch (error) {
    // Les messages du site parlent du « panier » de la cliente : ici c'est le reçu de la vendeuse.
    if (error instanceof HttpError && error.code === 'CONFLICT') {
      const problems = error.fields?.items ?? [];
      throw new HttpError(409, 'CONFLICT', problems.length > 0 ? `Stock insuffisant ou produit indisponible : ${problems.join(' ')}` : error.message, { fields: { items: problems } });
    }
    throw error;
  }

  // Livraison ou expédition : la zone choisie fixe le type et propose le tarif ; la vendeuse peut le remplacer (champ libre, 0 = offerte). Sinon : remise en main propre, sans frais.
  let zoneType: 'ABIDJAN' | 'INTERIOR' | 'INTERNATIONAL' = 'ABIDJAN';
  let destination: Destination = { zoneId: null, country: HOME_COUNTRY, city: WALK_IN_PLACE_LABEL, fee: 0, delay: effectiveDelay('ABIDJAN', null, null), neighborhoodId: null, address: WALK_IN_PLACE_LABEL };
  const delivery = Boolean(input.deliveryZoneId);
  if (input.deliveryZoneId) {
    const zone = await tx.deliveryZone.findFirst({ where: { id: input.deliveryZoneId, isActive: true }, select: { type: true } });
    if (!zone) throw invalid('deliveryZoneId', 'Cette destination n’est plus desservie. Choisis-en une autre.');
    zoneType = zone.type;
    destination = await resolveDestination(tx, { zoneType, deliveryZoneId: input.deliveryZoneId, address: input.address });
  }
  const shippingAddress = delivery ? (input.address ? `${destination.address}\n${input.address}`.trim() : destination.address) : WALK_IN_PLACE_LABEL;

  // Expédition internationale : la grille ne donne qu'un MINIMUM (les frais exacts dépendent du poids et du pays). Au comptoir, le reçu est établi avec ce minimum ;
  // la vendeuse corrige ensuite les frais réels depuis la fiche de la commande (« Frais d’expédition »), ce qui recalcule le total et le reçu.
  const gridFee = destination.fee ?? (zoneType === 'INTERNATIONAL' ? deliveryFeeFor('INTERNATIONAL') : 0);
  const fee = delivery && input.deliveryFee !== undefined ? input.deliveryFee : gridFee;
  const subtotal = computeSubtotal(lines);
  const total = computeTotal(subtotal, fee) ?? subtotal;
  if (input.paidAmount > total) throw invalid('paidAmount', 'Le montant encaissé dépasse le total du reçu.');
  const upfrontAmount = delivery ? computeUpfrontAmount(zoneType, { depositAmount: settings.depositAmount, subtotal, total }) : total;

  const deliveryStatus: DeliveryStatusValue = delivery ? 'CONFIRMED' : 'DELIVERED';
  const kind = paymentKindFor(zoneType, input.paidAmount, total);
  const paymentLines = input.paidAmount > 0 ? [{ kind, amount: input.paidAmount, voidedAt: null }] : [];
  const paymentStatus = derivePaymentStatus({ deliveryStatus, zoneType, total, upfrontAmount, payments: paymentLines });

  // Fiche client : retrouvée par son numéro s'il est donné (on ne touche pas à ce qui existe déjà), sinon une nouvelle fiche sans numéro.
  const phone = input.phoneE164 ?? walkInPhone(randomCode(10));
  const existing = input.phoneE164 ? await tx.customer.findUnique({ where: { phone }, select: { id: true } }) : null;
  const customer = existing ?? (await tx.customer.create({ data: { fullName: input.fullName, phone }, select: { id: true } }));

  const reference = generateOrderReference();
  const receipt = buildReceiptData({
    issuedAt: now,
    shop: { name: settings.storeName, legalName: settings.legalName, address: settings.address, contactPhone: settings.contactPhone, contactEmail: settings.contactEmail },
    depositAmount: settings.depositAmount,
    customer: { fullName: input.fullName, phone, email: null },
    delivery: { zoneType, country: destination.country, city: destination.city, address: shippingAddress, delay: destination.delay },
    lines: lines.map(({ name, unitPrice, quantity, lineTotal }) => ({ name, unitPrice, quantity, lineTotal })),
    subtotal,
    deliveryFee: fee,
    total,
    upfrontAmount,
  });

  const row = await tx.order.create({
    data: {
      reference,
      idempotencyKey: input.idempotencyKey,
      customerId: customer.id,
      source: 'MANUAL',
      deliveryStatus,
      paymentStatus,
      zoneType,
      deliveryZoneId: destination.zoneId,
      neighborhoodId: destination.neighborhoodId,
      shippingCountry: destination.country,
      shippingCity: destination.city,
      shippingAddress,
      subtotal,
      deliveryFee: fee,
      total,
      upfrontAmount,
      items: {
        create: lines.map((line) => ({
          productId: line.productId,
          ...(line.variantId ? { variantId: line.variantId, variantLabelSnapshot: line.variantLabel } : {}),
          productNameSnapshot: line.name,
          unitPriceSnapshot: line.unitPrice,
          regularUnitPriceSnapshot: line.regularUnitPrice,
          ...(line.promotionId ? { promotionId: line.promotionId } : {}),
          quantity: line.quantity,
          lineTotal: line.lineTotal,
        })),
      },
      history: {
        create: [
          { kind: 'DELIVERY', previousValue: null, newValue: deliveryStatus, changedById: admin.id, note: WALK_IN_HISTORY_NOTE },
          { kind: 'PAYMENT', previousValue: null, newValue: paymentStatus, changedById: admin.id, note: WALK_IN_HISTORY_NOTE },
        ],
      },
      receipt: { create: { number: receiptNumberFor(reference), data: receipt } },
      ...(input.paidAmount > 0
        ? { payments: { create: { kind, method: input.paymentMethod as ManualPaymentMethodValue, amount: input.paidAmount, receivedAt: now, recordedById: admin.id, note: WALK_IN_HISTORY_NOTE } } }
        : {}),
    },
    select: ORDER_SELECT,
  });

  await auditEntry({ action: 'ORDER_WALK_IN_CREATED', adminUserId: admin.id, details: { reference, lines: lines.length, total, collected: input.paidAmount, delivery, deliveryFee: fee, deliveryFeeEdited: fee !== gridFee } }, tx);
  return toResult(row, shopName, true);
}

/** Pour les tests et le formulaire : le produit n'est vendable que s'il en reste (stock non suivi = toujours). */
export const isSellable = (stock: number | null): boolean => !isOutOfStock(stock);
