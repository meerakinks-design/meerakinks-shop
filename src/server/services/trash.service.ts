// Corbeilles du back-office : vider d'un coup les commandes annulées, puis les clients qui n'ont plus aucune commande.
// Suppression DÉFINITIVE (réservée au propriétaire par les routes, confirmée par une case cochée). Une commande annulée dont il reste de
// l'argent encaissé (paiement non remboursé) n'est jamais supprimée : ce serait perdre la trace d'une somme. Le journal garde seulement des nombres.
import { netPaid } from '@/lib/shop/payments';
import { prisma } from '@/server/db';
import { auditEntry } from '@/server/services/audit.service';

const TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 20_000 } as const;
const BATCH = 500;

export interface TrashCounts {
  /** Commandes annulées sans argent restant : supprimables. */
  cancelledOrders: number;
  /** Commandes annulées dont un paiement n'est pas remboursé : gardées. */
  cancelledOrdersKept: number;
  /** Clients sans aucune commande : supprimables. */
  emptyCustomers: number;
}

const PAYMENTS = { select: { kind: true, amount: true, voidedAt: true } } as const;

async function findCancelled() {
  const rows = await prisma.order.findMany({ where: { deliveryStatus: 'CANCELLED' }, select: { id: true, payments: PAYMENTS }, take: 20_000 });
  const deletable: string[] = [];
  let kept = 0;
  for (const row of rows) {
    if (netPaid(row.payments) === 0) deletable.push(row.id);
    else kept += 1;
  }
  return { deletable, kept };
}

export async function getTrashCounts(): Promise<TrashCounts> {
  const [{ deletable, kept }, emptyCustomers] = await Promise.all([findCancelled(), prisma.customer.count({ where: { orders: { none: {} } } })]);
  return { cancelledOrders: deletable.length, cancelledOrdersKept: kept, emptyCustomers };
}

export interface TrashResult {
  deleted: number;
  kept: number;
}

/** Supprime les commandes annulées (articles, historique, paiements annulés et e-mails partent avec elles). */
export async function emptyCancelledOrders(adminUserId: string): Promise<TrashResult> {
  const { deletable, kept } = await findCancelled();
  let deleted = 0;
  for (let index = 0; index < deletable.length; index += BATCH) {
    const ids = deletable.slice(index, index + BATCH);
    // Le statut est revérifié dans la suppression : une commande remise en cours entre-temps n'est pas touchée.
    const result = await prisma.order.deleteMany({ where: { id: { in: ids }, deliveryStatus: 'CANCELLED' } });
    deleted += result.count;
  }
  await prisma.$transaction([auditEntry({ action: 'CANCELLED_ORDERS_DELETED', adminUserId, details: { deleted, kept } })], TRANSACTION_OPTIONS);
  return { deleted, kept };
}

/** Supprime les clients sans aucune commande (la base refuse déjà de supprimer un client qui a des commandes). */
export async function emptyCustomerTrash(adminUserId: string): Promise<TrashResult> {
  const ids = (await prisma.customer.findMany({ where: { orders: { none: {} } }, select: { id: true }, take: 20_000 })).map((row) => row.id);
  let deleted = 0;
  for (let index = 0; index < ids.length; index += BATCH) {
    const result = await prisma.customer.deleteMany({ where: { id: { in: ids.slice(index, index + BATCH) }, orders: { none: {} } } });
    deleted += result.count;
  }
  await prisma.$transaction([auditEntry({ action: 'CUSTOMERS_DELETED', adminUserId, details: { deleted } })], TRANSACTION_OPTIONS);
  return { deleted, kept: 0 };
}
