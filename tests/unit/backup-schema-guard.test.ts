import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { modelFromDmmf, orderModels, undecidedModels } from '@/lib/backup/model-meta';
import { BACKUP_EXCLUDED_MODELS } from '@/lib/constants/backup';

// Le vrai schéma Prisma : ajouter une table sans décider de son sort (sauvegardée ou exclue avec un motif) fait échouer ce test.
const models = Prisma.dmmf.datamodel.models.map(modelFromDmmf);
const excluded = new Set(Object.keys(BACKUP_EXCLUDED_MODELS));

describe('sauvegarde : couverture du schéma Prisma', () => {
  it('toute table est sauvegardée ou exclue avec un motif', () => {
    expect(undecidedModels(models, orderModels(models, excluded), excluded)).toEqual([]);
  });

  it('les tables exclues existent bien dans le schéma et ont un motif', () => {
    const names = new Set(models.map((model) => model.name));
    for (const [name, reason] of Object.entries(BACKUP_EXCLUDED_MODELS)) {
      expect(names.has(name)).toBe(true);
      expect(reason.length).toBeGreaterThan(10);
    }
  });

  it('les tables sensibles sont bien dans la sauvegarde (commandes, clients, paiements, comptes admin, réglages)', () => {
    const kept = orderModels(models, excluded).map((model) => model.name);
    for (const name of ['Order', 'OrderItem', 'Customer', 'Payment', 'Receipt', 'AdminUser', 'AdminAuditLog', 'StoreSettings', 'Product', 'ProductVariant', 'NewsletterSubscriber', 'EmailNotification']) expect(kept).toContain(name);
  });

  it('l’ordre de réinsertion respecte les clés étrangères', () => {
    const order = orderModels(models, excluded).map((model) => model.name);
    expect(order.indexOf('Customer')).toBeLessThan(order.indexOf('Order'));
    expect(order.indexOf('Order')).toBeLessThan(order.indexOf('OrderItem'));
    expect(order.indexOf('Order')).toBeLessThan(order.indexOf('Payment'));
    expect(order.indexOf('Product')).toBeLessThan(order.indexOf('ProductVariant'));
  });
});
