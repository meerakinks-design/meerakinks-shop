import { logError, logInfo } from '@/server/logger';
import { recordAudit } from '@/server/services/audit.service';
import { runRetentionJob } from '@/server/services/customer-data.service';
import { collectMonitoring, purgeOldMonitoring } from '@/server/services/monitoring.service';
import { processOutbox } from '@/server/services/notifications.service';

// Tâche planifiée quotidienne (/api/cron/daily). Vercel Hobby n'autorise qu'un passage par jour : UN seul cron enchaîne toutes les
// étapes, et une étape qui échoue n'empêche jamais les suivantes. L'ordre compte : la collecte vient AVANT l'envoi des e-mails,
// pour qu'une alerte de seuil créée ce matin parte dans le même passage.
//
// Emplacement réservé : les campagnes de newsletter en cours (lot 2) viendront s'insérer entre « emails » et « retention ».

/** Temps accordé à l'envoi des e-mails : la collecte (≈ 21 s au pire) et la rétention doivent tenir avec lui dans les 60 s de la fonction. */
const OUTBOX_TIME_BUDGET_MS = 20_000;

export type StepStatus = 'ok' | 'error';

export interface DailyJobSummary {
  steps: Record<'monitoring' | 'emails' | 'retention', { status: StepStatus; detail: string }>;
  ranAt: string;
}

interface DailyJobDeps {
  now?: Date;
  collect?: typeof collectMonitoring;
  outbox?: typeof processOutbox;
  retention?: typeof runRetentionJob;
  purgeMonitoring?: typeof purgeOldMonitoring;
  audit?: typeof recordAudit;
  purgeCustomers?: boolean;
}

async function step(name: string, run: () => Promise<string>): Promise<{ status: StepStatus; detail: string }> {
  try {
    return { status: 'ok', detail: await run() };
  } catch (error) {
    logError('daily_job.step_failed', { step: name }, error);
    return { status: 'error', detail: 'Étape en échec : voir les journaux.' };
  }
}

export async function runDailyJob(deps: DailyJobDeps = {}): Promise<DailyJobSummary> {
  const now = deps.now ?? new Date();
  const collect = deps.collect ?? collectMonitoring;
  const outbox = deps.outbox ?? processOutbox;
  const retention = deps.retention ?? runRetentionJob;
  const purgeMonitoring = deps.purgeMonitoring ?? purgeOldMonitoring;
  const audit = deps.audit ?? recordAudit;

  const monitoring = await step('monitoring', async () => {
    const summary = await collect({ trigger: 'cron', now });
    const failing = summary.services.filter((entry) => entry.state === 'error').length;
    return `${summary.services.length} services lus, ${failing} en erreur, ${summary.alertsCreated} alerte(s) créée(s)`;
  });
  const emails = await step('emails', async () => {
    const summary = await outbox({ timeBudgetMs: OUTBOX_TIME_BUDGET_MS });
    return `${summary.sent} envoyé(s), ${summary.retrying} à réessayer, ${summary.failed} abandonné(s)`;
  });
  const retentionStep = await step('retention', async () => {
    await retention({ purgeCustomers: deps.purgeCustomers ?? process.env.RETENTION_PURGE_ENABLED === '1' });
    const purged = await purgeMonitoring(now);
    return `${purged.snapshots} relevé(s) et ${purged.alerts} alerte(s) de surveillance purgé(s)`;
  });

  const steps = { monitoring, emails, retention: retentionStep };
  try {
    await audit({ action: 'DAILY_JOB_RUN', adminUserId: null, details: { monitoring: monitoring.status, emails: emails.status, retention: retentionStep.status } });
  } catch (error) {
    logError('daily_job.audit_failed', {}, error);
  }
  logInfo('daily_job.done', { monitoring: monitoring.status, emails: emails.status, retention: retentionStep.status });
  return { steps, ranAt: now.toISOString() };
}
