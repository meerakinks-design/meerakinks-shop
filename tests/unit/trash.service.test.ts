import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    order: { findMany: vi.fn(), deleteMany: vi.fn() },
    customer: { findMany: vi.fn(), deleteMany: vi.fn(), count: vi.fn() },
    adminAuditLog: { create: vi.fn((args: unknown) => args) },
    $transaction: vi.fn(async (operations: unknown[]) => operations),
  },
}));
vi.mock('@/server/db', () => ({ prisma: prismaMock }));
const { emptyCancelledOrders, emptyCustomerTrash, getTrashCounts } = await import('@/server/services/trash.service');

const paid = (amount: number) => [{ kind: 'DEPOSIT', amount, voidedAt: null }];

describe('corbeilles du back-office', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.order.deleteMany.mockImplementation(async (args: { where: { id: { in: string[] } } }) => ({ count: args.where.id.in.length }));
    prismaMock.customer.deleteMany.mockImplementation(async (args: { where: { id: { in: string[] } } }) => ({ count: args.where.id.in.length }));
  });

  it('commandes annulées : celles sans argent restant partent, celle qui garde un paiement reste', async () => {
    prismaMock.order.findMany.mockResolvedValue([
      { id: 'a', payments: [] },
      { id: 'b', payments: paid(2000) },
      { id: 'c', payments: [...paid(2000), { kind: 'REFUND', amount: 2000, voidedAt: null }] },
    ]);
    const result = await emptyCancelledOrders('admin-1');
    expect(result).toEqual({ deleted: 2, kept: 1 });
    expect(prismaMock.order.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a', 'c'] }, deliveryStatus: 'CANCELLED' } });
    expect(prismaMock.adminAuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'CANCELLED_ORDERS_DELETED', adminUserId: 'admin-1', details: { deleted: 2, kept: 1 } }) }));
  });

  it('clients : seuls ceux sans aucune commande sont supprimés (revérifié dans la suppression)', async () => {
    prismaMock.customer.findMany.mockResolvedValue([{ id: 'x' }, { id: 'y' }]);
    const result = await emptyCustomerTrash('admin-1');
    expect(result.deleted).toBe(2);
    expect(prismaMock.customer.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['x', 'y'] }, orders: { none: {} } } });
    expect(prismaMock.adminAuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'CUSTOMERS_DELETED' }) }));
  });

  it('les compteurs disent ce qui est supprimable et ce qui est gardé', async () => {
    prismaMock.order.findMany.mockResolvedValue([{ id: 'a', payments: [] }, { id: 'b', payments: paid(500) }]);
    prismaMock.customer.count.mockResolvedValue(3);
    expect(await getTrashCounts()).toEqual({ cancelledOrders: 1, cancelledOrdersKept: 1, emptyCustomers: 3 });
  });

  it('rien à supprimer : aucune suppression lancée', async () => {
    prismaMock.order.findMany.mockResolvedValue([]);
    expect(await emptyCancelledOrders('admin-1')).toEqual({ deleted: 0, kept: 0 });
    expect(prismaMock.order.deleteMany).not.toHaveBeenCalled();
  });
});
