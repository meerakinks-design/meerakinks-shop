import type { Metadata } from 'next';
import Link from 'next/link';
import { BackupPanel } from '@/components/admin/infrastructure/BackupPanel';
import { RefreshButton } from '@/components/admin/infrastructure/RefreshButton';
import { ServiceCard } from '@/components/admin/infrastructure/ServiceCard';
import { LevelBadge } from '@/components/admin/infrastructure/UsageBar';
import { gaugeEntries, UsageOverview } from '@/components/admin/infrastructure/UsageOverview';
import { UsageHistory } from '@/components/admin/infrastructure/UsageHistory';
import { formatAbidjanDateTime } from '@/lib/analytics/classify';
import { ADMIN_HOME_PATH } from '@/lib/constants/auth';
import { LIMITS_VERIFIED_ON, MONITORING_HISTORY_DAYS, USAGE_THRESHOLDS } from '@/lib/constants/service-limits';
import { displayPercent } from '@/lib/monitoring/levels';
import { requireAdminPage } from '@/server/auth/guards';
import { getBackupStatus } from '@/server/services/backup.service';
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

  const [overview, backupStatus] = await Promise.all([getMonitoringOverview(), getBackupStatus()]);
  const { health } = overview;
  const dailyJobLate = health.lastDailyJobAt === null || overview.generatedAt.getTime() - health.lastDailyJobAt.getTime() > DAILY_JOB_LATE_AFTER_HOURS * HOUR_MS;
  // Vercel n'est plus affiché : son API d'usage est refusée sur ce compte (403) et la saisie manuelle n'est pas utilisée.
  const services = overview.services.filter((service) => service.service !== 'VERCEL');
  // « Tout va bien » seulement s'il y a au moins une vraie mesure qualifiée : sans mesure, on ne rassure pas.
  const allClear = overview.alerts.length === 0 && gaugeEntries(services).some((entry) => entry.model.state === 'measured');
  const healthItems = [
    { label: 'Base de données', ok: health.dbLatencyMs !== null, text: health.dbLatencyMs === null ? 'ne répond pas' : `répond en ${health.dbLatencyMs} ms` },
    {
      label: 'Dernière collecte',
      ok: health.lastCollectionAt !== null,
      text: health.lastCollectionAt ? `${formatAbidjanDateTime(health.lastCollectionAt)}${health.lastCollectionTrigger ? ` (${TRIGGER_LABEL[health.lastCollectionTrigger] ?? health.lastCollectionTrigger})` : ''}` : 'jamais',
    },
    { label: 'Tâche quotidienne', ok: !dailyJobLate, text: health.lastDailyJobAt ? `dernier passage le ${formatAbidjanDateTime(health.lastDailyJobAt)}` : 'jamais passée' },
  ];

  return (
    <main>
      <div className="page-head">
        <div>
          <h1>Infrastructure</h1>
          <p className="help-text">Ce que consomme le site chez ses trois services, pour ne jamais découvrir une limite le jour d’une grosse vente.</p>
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
      ) : allClear ? (
        <section className="infra-allclear" aria-label="Aucun seuil atteint">
          <strong>Tout va bien.</strong> <span>Aucune consommation n’approche de sa limite (alerte dès {USAGE_THRESHOLDS.ATTENTION} %).</span>
        </section>
      ) : null}

      <UsageOverview services={services} />

      <section className="card infra-health" aria-label="Santé du site">
        <dl className="infra-health-list">
          {healthItems.map((item) => (
            <div key={item.label} className="infra-health-item" data-status={item.ok ? 'ok' : 'bad'}>
              <dt>{item.label}</dt>
              <dd>
                <span className="health-dot" aria-hidden="true" />
                <span>{item.text}</span>
                <span className="sr-only"> ({item.ok ? 'en ordre' : 'à vérifier'})</span>
              </dd>
            </div>
          ))}
        </dl>
        {dailyJobLate ? (
          <p className="alert-note" role="note">
            La tâche quotidienne n’est pas passée depuis plus de {DAILY_JOB_LATE_AFTER_HOURS} heures (ou n’a jamais tourné). Vérifie que la variable CRON_SECRET existe sur Vercel et que le cron « /api/cron/daily » figure dans l’onglet Cron Jobs du projet.
          </p>
        ) : null}
      </section>

      <BackupPanel status={backupStatus} />

      <div className="infra-grid">
        {services.map((service) => (
          <ServiceCard key={service.service} service={service} />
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
