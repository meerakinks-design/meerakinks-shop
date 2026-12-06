/**
 * Nettoyage des commandes de TEST dans la base (Neon) : supprime les commandes et tout ce qui en dépend, remet en rayon le stock
 * qu'elles avaient retiré, puis supprime les fiches clients qui n'ont plus aucune commande.
 *
 * PAR DÉFAUT C'EST UN APERÇU : rien n'est écrit tant que `--yes` n'est pas ajouté. Lancez toujours l'aperçu d'abord et relisez la liste.
 *
 *   # 1. Aperçu (lecture seule) : la base visée, le nombre de lignes touchées, la liste des commandes (nom et téléphone masqués)
 *   npx tsx scripts/purge-orders.ts
 *
 *   # 2. Suppression (une seule transaction : tout ou rien)
 *   npx tsx scripts/purge-orders.ts --yes
 *
 * Options
 *   --url "<URL Neon>"      base à viser (par défaut : DATABASE_URL du .env). Préférez l'URL DIRECTE (DIRECT_URL) pour une écriture.
 *   --before 2026-12-01     ne touche que les commandes créées AVANT cette date (UTC), pour garder les vraies commandes récentes.
 *   --include-paid          autorise aussi les commandes qui ont un paiement ou un reçu enregistré. Sans cette option, elles sont
 *                           REFUSÉES (une vraie commande payée ne doit pas disparaître par erreur) et le script s'arrête.
 *   --keep-customers        ne supprime pas les fiches clients devenues sans commande.
 *
 * Ce qui est supprimé (en cascade depuis la commande) : lignes de commande, paiements, tentatives de paiement en ligne, reçus, historique
 * de statuts, e-mails de notification de la commande. Ce qui n'est PAS touché : produits, catégories, zones, réglages, administrateurs,
 * journal d'audit, statistiques de visite, abonnés à la lettre d'information, joueurs du mini-jeu.
 * Le stock est remis pour chaque commande dont le stock n'a pas déjà été restitué (une commande annulée l'a déjà été) : mêmes règles que
 * l'annulation dans l'admin (duos et gamme complète = un exemplaire de chaque soin ; stock non suivi laissé tel quel).
 */
import { PrismaClient } from '@prisma/client';
import { describeDatabaseTarget } from '../src/lib/restore-check';
import { planStockRestoration } from '../src/lib/shop/order-admin';
import { bundleComponentSlugs, expandStockClaims } from '../src/lib/shop/stock';

function readArgs(argv: string[]) {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag?.startsWith('--')) {
      const next = argv[index + 1];
      if (next !== undefined && !next.startsWith('--')) {
        values.set(flag.slice(2), next);
        index += 1;
      } else values.set(flag.slice(2), '');
    }
  }
  return values;
}

const maskName = (fullName: string) => {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '(sans nom)';
  const [first, ...rest] = parts;
  return rest.length ? `${first} ${rest.map((part) => `${part[0]?.toUpperCase() ?? ''}.`).join(' ')}` : first!;
};
const maskPhone = (phone: string) => (phone.length > 4 ? `…${phone.slice(-4)}` : '…');
const day = (date: Date) => date.toISOString().slice(0, 10);
const pad = (value: string | number, width: number) => String(value).padEnd(width, ' ');

async function main() {
  const args = readArgs(process.argv.slice(2));
  const url = args.get('url') || process.env.DATABASE_URL;
  if (!url) {
    console.error('Aucune base : renseignez DATABASE_URL dans le .env ou passez --url "<URL Neon>".');
    process.exit(1);
  }
  const execute = args.has('yes');
  const includePaid = args.has('include-paid');
  const keepCustomers = args.has('keep-customers');
  const beforeRaw = args.get('before');
  let before: Date | null = null;
  if (beforeRaw) {
    before = new Date(`${beforeRaw}T00:00:00.000Z`);
    if (Number.isNaN(before.getTime())) {
      console.error(`--before attend une date AAAA-MM-JJ (reçu : « ${beforeRaw} »).`);
      process.exit(1);
    }
  }

  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    console.log(`Base visée : ${describeDatabaseTarget(url)}`);
    console.log(execute ? 'MODE : SUPPRESSION (--yes)' : 'MODE : aperçu seulement (aucune écriture)');
    if (before) console.log(`Filtre : commandes créées avant le ${day(before)}`);
    console.log('');

    const where = before ? { createdAt: { lt: before } } : {};
    const orders = await prisma.order.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        reference: true,
        createdAt: true,
        deliveryStatus: true,
        paymentStatus: true,
        total: true,
        stockRestoredAt: true,
        customerId: true,
        customer: { select: { fullName: true, phone: true } },
        receipt: { select: { id: true } },
        payments: { select: { id: true, voidedAt: true } },
        items: { select: { productId: true, variantId: true, quantity: true, product: { select: { slug: true } } } },
      },
    });

    if (orders.length === 0) {
      console.log('Aucune commande à supprimer.');
      return;
    }

    console.log(`${pad('Référence', 14)}${pad('Date', 12)}${pad('Client', 22)}${pad('Tél.', 10)}${pad('Livraison', 11)}${pad('Paiement', 15)}Total`);
    for (const order of orders) {
      console.log(
        `${pad(order.reference, 14)}${pad(day(order.createdAt), 12)}${pad(maskName(order.customer.fullName), 22)}${pad(maskPhone(order.customer.phone), 10)}${pad(order.deliveryStatus, 11)}${pad(order.paymentStatus, 15)}${order.total ?? '—'}`,
      );
    }

    const withMoney = orders.filter((order) => order.receipt || order.payments.some((payment) => payment.voidedAt === null));
    const orderIds = orders.map((order) => order.id);
    const customerIds = [...new Set(orders.map((order) => order.customerId))];
    const [itemCount, paymentCount, attemptCount, receiptCount, emailCount] = await Promise.all([
      prisma.orderItem.count({ where: { orderId: { in: orderIds } } }),
      prisma.payment.count({ where: { orderId: { in: orderIds } } }),
      prisma.paymentAttempt.count({ where: { orderId: { in: orderIds } } }),
      prisma.receipt.count({ where: { orderId: { in: orderIds } } }),
      prisma.emailNotification.count({ where: { orderId: { in: orderIds } } }),
    ]);
    const toRestore = orders.filter((order) => order.stockRestoredAt === null);

    console.log('');
    console.log(`Commandes : ${orders.length} · lignes : ${itemCount} · paiements : ${paymentCount} · tentatives en ligne : ${attemptCount} · reçus : ${receiptCount} · e-mails liés : ${emailCount}`);
    console.log(`Clients concernés : ${customerIds.length}${keepCustomers ? ' (conservés : --keep-customers)' : ' (supprimés s\'ils n\'ont plus aucune commande)'}`);
    console.log(`Stock à remettre en rayon : ${toRestore.length} commande(s) (les autres l'ont déjà été)`);

    if (withMoney.length > 0 && !includePaid) {
      console.log('');
      console.log(`ATTENTION : ${withMoney.length} commande(s) ont un paiement ou un reçu enregistré (vraies ventes ?). Rien n'est supprimé.`);
      console.log('Si ce sont bien des essais, relancez avec --include-paid. Sinon, limitez la suppression avec --before AAAA-MM-JJ.');
      process.exit(2);
    }

    if (!execute) {
      console.log('');
      console.log('Aperçu terminé : rien n\'a été modifié. Pour supprimer, relancez la même commande avec --yes.');
      return;
    }

    const summary = await prisma.$transaction(
      async (tx) => {
        // 1. Stock : les mêmes quantités que celles retirées à la commande (offres déployées en soins).
        const claims = toRestore.flatMap((order) => order.items.map((item) => ({ productId: item.productId, variantId: item.variantId, slug: item.product?.slug ?? null, quantity: item.quantity })));
        const bundleSlugs = claims.flatMap((claim) => (claim.variantId || !claim.slug ? [] : (bundleComponentSlugs(claim.slug) ?? [])));
        const components = bundleSlugs.length > 0 ? await tx.product.findMany({ where: { slug: { in: [...new Set(bundleSlugs)] } }, select: { id: true, slug: true } }) : [];
        const idBySlug = new Map(components.map((row) => [row.slug, row.id]));
        let restored = 0;
        for (const step of planStockRestoration(expandStockClaims(claims, idBySlug))) {
          // `stock: { not: null }` : un stock non suivi n'est jamais touché.
          const { count } =
            step.target === 'variant'
              ? await tx.productVariant.updateMany({ where: { id: step.id, stock: { not: null } }, data: { stock: { increment: step.quantity } } })
              : await tx.product.updateMany({ where: { id: step.id, stock: { not: null } }, data: { stock: { increment: step.quantity } } });
          restored += count;
        }
        // 2. Commandes (la cascade emporte lignes, paiements, tentatives, reçus, historique, e-mails liés).
        const deletedOrders = await tx.order.deleteMany({ where: { id: { in: orderIds } } });
        // 3. Fiches clients restées sans commande (seulement celles des commandes supprimées).
        const deletedCustomers = keepCustomers ? { count: 0 } : await tx.customer.deleteMany({ where: { id: { in: customerIds }, orders: { none: {} } } });
        return { restored, deletedOrders: deletedOrders.count, deletedCustomers: deletedCustomers.count };
      },
      { timeout: 60_000, maxWait: 15_000 },
    );

    console.log('');
    console.log(`FAIT : ${summary.deletedOrders} commande(s) supprimée(s), ${summary.deletedCustomers} fiche(s) client supprimée(s), ${summary.restored} stock(s) remis en rayon.`);
    console.log('Les pages publiques affichent le stock à jour dans les 5 minutes (revalidation de la landing).');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Échec :', error instanceof Error ? error.message : error);
  process.exit(1);
});
