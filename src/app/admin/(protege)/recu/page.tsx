import type { Metadata } from 'next';
import { WalkInReceipt } from '@/components/admin/WalkInReceipt';
import { requireAdminPage } from '@/server/auth/guards';
import { listSaleProducts, listSaleZones } from '@/server/services/walk-in-sale.service';

export const metadata: Metadata = { title: 'Reçu' };
export const dynamic = 'force-dynamic';

export default async function WalkInReceiptPage() {
  await requireAdminPage();
  const [products, zones] = await Promise.all([listSaleProducts(), listSaleZones()]);
  return (
    <main>
      <div className="page-head">
        <h1>Reçu</h1>
      </div>
      <p className="help-text">Pour une personne présente : compose le reçu, enregistre l’encaissement et télécharge le ticket (format imprimante 58 mm).</p>
      {products.length === 0 ? <p>Aucun produit publié : publie d’abord un produit dans Produits.</p> : <WalkInReceipt products={products} zones={zones} />}
    </main>
  );
}
