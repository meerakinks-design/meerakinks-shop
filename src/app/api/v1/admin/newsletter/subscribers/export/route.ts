import { requireOwnerApi } from '@/server/auth/guards';
import { withApi } from '@/server/http';
import { exportSubscribersCsv } from '@/server/services/newsletter.service';

export const dynamic = 'force-dynamic';

/**
 * Export CSV des abonnées. Réservé au compte propriétaire (le fichier contient des adresses e-mail et sort du système) ; généré à la demande,
 * jamais stocké ni mis en cache ; chaque export est inscrit au journal (compte, date, nombre de lignes).
 */
export const GET = withApi(async () => {
  const admin = await requireOwnerApi();
  const { csv, count } = await exportSubscribersCsv(admin.id);
  const day = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="abonnees-${day}.csv"`,
      'Cache-Control': 'private, no-store',
      'X-Rows': String(count),
    },
  });
});
