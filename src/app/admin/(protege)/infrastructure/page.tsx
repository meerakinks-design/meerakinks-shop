import type { Metadata } from 'next';
import Link from 'next/link';
import { RefreshButton } from '@/components/admin/infrastructure/RefreshButton';
import { ServiceCard } from '@/components/admin/infrastructure/ServiceCard';
import { LevelBadge } from '@/components/admin/infrastructure/UsageBar';
import { UsageHistory } from '@/components/admin/infrastructure/UsageHistory';
import { VercelUsageForm } from '@/components/admin/infrastructure/VercelUsageForm';
import { formatAbidjanDateTime } from '@/lib/analytics/classify';
import { ADMIN_HOME_PATH } from '@/lib/constants/auth';
import { LIMITS_VERIFIED_ON, MONITORING_HISTORY_DAYS, VERCEL_PLAN } from '@/lib/constants/service-limits';
import { displayPercent } from '@/lib/monitoring/levels';
import { requireAdminPage } from '@/server/auth/guards';
import { getMonitoringOverview } from '@/server/services/monitoring.service';

export const metadata: Metadata = { title: 'Infrastructure' };
export const dynamic = 'force-dynamic';

const HOUR_MS = 60 * 60 * 1000;
/** La tâche quotidienne passe toutes les 24 h : au-delà de 36 h sans passage, quelque chose ne tourne plus. */
const DAILY_JOB_LATE_AFTER_HOURS = 36;

const TRIGGER_LABEL: Record<string, string> = { cron: 'tâche quotidienne', manual: 'bouton Actualiser' };

export default async function InfrastructurePage() {
  const admin = await requireAdminPage();
  if (admin.role !== 'OWNER') {
    return (
      <main>
        <div className="page-head">
          <h1>Infrastructure</h1>
        </div>
        <p>Cette page est réservée au compte propriétaire.</p>
        <p>
          <Link href={ADMIN_HOME_PATH}>Retour au tableau de bord</Link>
        </p>
      </main>
    );
  }

  const overview = await getMonitoringOverview();
  const { health } = overview;
  const dailyJobLate = health.lastDailyJobAt === null || overview.generatedAt.getTime() - health.lastDailyJobAt.getTime() > DAILY_JOB_LATE_AFTER_HOURS * HOUR_MS;

  return (
    <main>
      <div className="page-head">
        <div>
          <h1>Infrastructure</h1>
          <p className="help-text">Ce que consomme le site chez ses quatre services, pour ne jamais découvrir une limite le jour d’une grosse vente.</p>
        </div>
        <RefreshButton />
      </div>

      {overview.alerts.length > 0 ? (
        <section className="notice" role="region" aria-label="Seuils atteints">
          <strong>À surveiller :</strong>
          <ul className="plain-list infra-alerts">
            {overview.alerts.map((alert) => (
              <li key={`${alert.service}-${alert.label}`}>
                <LevelBadge level={alert.level} /> <span>{alert.label} : {displayPercent(alert.percent)} % de la limite</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card infra-health" aria-label="Santé du site">
        <dl className="infra-health-list">
          <div>
            <dt>Base de données</dt>
            <dd>{health.dbLatencyMs === null ? 'ne répond pas' : `répond en ${health.dbLatencyMs} ms`}</dd>
          </div>
          <div>
            <dt>Dernière collecte</dt>
            <dd>{health.lastCollectionAt ? `${formatAbidjanDateTime(health.lastCollectionAt)}${health.lastCollectionTrigger ? ` (${TRIGGER_LABEL[health.lastCollectionTrigger] ?? health.lastCollectionTrigger})` : ''}` : 'jamais'}</dd>
          </div>
          <div>
            <dt>Tâche quotidienne</dt>
            <dd>{health.lastDailyJobAt ? `dernier passage le ${formatAbidjanDateTime(health.lastDailyJobAt)}` : 'jamais passée'}</dd>
          </div>
        </dl>
        {dailyJobLate ? (
          <p className="alert-note" role="note">
            La tâche quotidienne n’est pas passée depuis plus de {DAILY_JOB_LATE_AFTER_HOURS} heures (ou n’a jamais tourné). Vérifie que la variable CRON_SECRET existe sur Vercel et que le cron « /api/cron/daily » figure dans l’onglet Cron Jobs du projet.
          </p>
        ) : null}
      </section>

      <div className="infra-grid">
        {overview.services.map((service) => (
          <ServiceCard key={service.service} service={service}>
            {service.service === 'VERCEL' ? (
              <>
                {VERCEL_PLAN === 'hobby' ? (
                  <p className="notice" role="note">
                    <strong>Offre Hobby :</strong> l’hébergement gratuit de Vercel est réservé à un usage personnel et non commercial. Avant de vendre vraiment, relis ses conditions et prévois le passage à l’offre Pro.
                  </p>
                ) : null}
                <VercelUsageForm />
              </>
            ) : null}
          </ServiceCard>
        ))}
      </div>

      <section className="card stack" aria-labelledby="infra-history-title">
        <h2 id="infra-history-title">Historique sur {MONITORING_HISTORY_DAYS} jours</h2>
        <UsageHistory series={overview.series} />
      </section>

      <p className="help-text infra-legal">Limites de référence : offres gratuites, relues sur les pages des fournisseurs le {new Date(`${LIMITS_VERIFIED_ON}T00:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}. Elles se modifient dans un seul fichier (service-limits.ts).</p>
    </main>
  );
}
