import { logError, logInfo } from '@/server/logger';
import { recordAudit } from '@/server/services/audit.service';
import { checkBackupFreshness, purgeOldBackupRuns } from '@/server/services/backup.service';
import { runRetentionJob } from '@/server/services/customer-data.service';
import { collectMonitoring, purgeOldMonitoring } from '@/server/services/monitoring.service';
import { processNewsletterCron } from '@/server/services/newsletter-campaign.service';
import { processOutbox } from '@/server/services/notifications.service';
import { purgeFeedbackContacts } from '@/server/services/feedback.service';
import { purgeSmashData } from '@/server/services/smash.service';

// Tâche planifiée quotidienne (/api/cron/daily). Vercel Hobby n'autorise qu'un passage par jour PAR CRON : cette tâche enchaîne toutes les
// étapes quotidiennes, et une étape qui échoue n'empêche jamais les suivantes. La sauvegarde hebdomadaire a son propre cron (/api/cron/backup,
// dimanche) pour ne pas manger les 60 s de cette fonction ; ici ne passe que sa VEILLE (étape « backup », quelques millisecondes). L'ordre compte : la collecte vient AVANT l'envoi des e-mails,
// pour qu'une alerte de seuil créée ce matin parte dans le même passage. Même raison pour la veille de la sauvegarde : elle passe avant les e-mails.
//
// Newsletter (lot 2) : l'étape « newsletter » vient APRÈS les e-mails de commande (qui ne doivent jamais attendre une campagne) et AVANT la
// rétention. Elle lance les annonces « au début de la promotion », reprend les campagnes en cours (plafond du jour) et supprime les
// inscriptions jamais confirmées.

/** Temps accordé à l'envoi des e-mails : la collecte (≈ 21 s au pire) et la rétention doivent tenir avec lui dans les 60 s de la fonction. */
const OUTBOX_TIME_BUDGET_MS = 20_000;
/** Temps accordé à la newsletter dans CE passage (le reste d'une grosse campagne continue à la main ou le lendemain). */
const NEWSLETTER_TIME_BUDGET_MS = 10_000;

export type StepStatus = 'ok' | 'error';

export interface DailyJobSummary {
  steps: Record<'monitoring' | 'backup' | 'emails' | 'newsletter' | 'retention', { status: StepStatus; detail: string }>;
  ranAt: string;
}

interface DailyJobDeps {
  now?: Date;
  collect?: typeof collectMonitoring;
  backupWatch?: typeof checkBackupFreshness;
  purgeBackups?: typeof purgeOldBackupRuns;
  outbox?: typeof processOutbox;
  newsletter?: typeof processNewsletterCron;
  retention?: typeof runRetentionJob;
  purgeMonitoring?: typeof purgeOldMonitoring;
  purgeGames?: typeof purgeSmashData;
  purgeFeedback?: typeof purgeFeedbackContacts;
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
  const backupWatch = deps.backupWatch ?? checkBackupFreshness;
  const purgeBackups = deps.purgeBackups ?? purgeOldBackupRuns;
  const outbox = deps.outbox ?? processOutbox;
  const newsletterCron = deps.newsletter ?? processNewsletterCron;
  const retention = deps.retention ?? runRetentionJob;
  const purgeMonitoring = deps.purgeMonitoring ?? purgeOldMonitoring;
  const purgeGames = deps.purgeGames ?? purgeSmashData;
  const purgeFeedback = deps.purgeFeedback ?? purgeFeedbackContacts;
  const audit = deps.audit ?? recordAudit;

  const monitoring = await step('monitoring', async () => {
    const summary = await collect({ trigger: 'cron', now });
    const failing = summary.services.filter((entry) => entry.state === 'error').length;
    return `${summary.services.length} services lus, ${failing} en erreur, ${summary.alertsCreated} alerte(s) créée(s)`;
  });
  // Veille de la sauvegarde hebdomadaire : une alerte part (par la boîte d'envoi, donc dans le passage « e-mails » ci-dessous) si aucune
  // sauvegarde réussie depuis plus de 9 jours. Sert aussi à purger l'historique des passages (400 jours).
  const backup = await step('backup', async () => {
    const freshness = await backupWatch(now);
    const purged = await purgeBackups(now);
    const age = freshness.ageDays === null ? 'aucune référence' : `${Math.floor(freshness.ageDays)} jour(s) depuis la dernière sauvegarde réussie`;
    return `${freshness.state === 'fresh' ? 'à jour' : freshness.state === 'stale' ? `EN RETARD${freshness.alertCreated ? ' (alerte créée)' : ''}` : 'rien à comparer'} : ${age} ; ${purged} ancien(s) passage(s) purgé(s)`;
  });
  const emails = await step('emails', async () => {
    const summary = await outbox({ timeBudgetMs: OUTBOX_TIME_BUDGET_MS });
    return `${summary.sent} envoyé(s), ${summary.retrying} à réessayer, ${summary.failed} abandonné(s)`;
  });
  const newsletter = await step('newsletter', async () => {
    const summary = await newsletterCron({ timeBudgetMs: NEWSLETTER_TIME_BUDGET_MS });
    return `${summary.started} annonce(s) lancée(s), ${summary.sent} e-mail(s) envoyé(s), ${summary.pendingPurged} inscription(s) non confirmée(s) supprimée(s)`;
  });
  const retentionStep = await step('retention', async () => {
    await retention({ purgeCustomers: deps.purgeCustomers ?? process.env.RETENTION_PURGE_ENABLED === '1' });
    const purged = await purgeMonitoring(now);
    // Classement du mini-jeu : joueurs inactifs, historique ancien, parties jamais terminées (durées : SMASH_RETENTION).
    const games = await purgeGames(now);
    // Retours clients : coordonnées effacées 90 jours après « traité », 24 mois après réception sinon (FEEDBACK_RETENTION).
    const feedbackContacts = await purgeFeedback(now);
    return `${feedbackContacts} retour(s) client : coordonnées effacées ; ${purged.snapshots} relevé(s) et ${purged.alerts} alerte(s) de surveillance purgé(s) ; classement du jeu : ${games.players} joueur(s) inactif(s) et ${games.history + games.abandoned} partie(s) purgé(s)`;
  });

  const steps = { monitoring, backup, emails, newsletter, retention: retentionStep };
  try {
    await audit({ action: 'DAILY_JOB_RUN', adminUserId: null, details: { monitoring: monitoring.status, backup: backup.status, emails: emails.status, newsletter: newsletter.status, retention: retentionStep.status } });
  } catch (error) {
    logError('daily_job.audit_failed', {}, error);
  }
  logInfo('daily_job.done', { monitoring: monitoring.status, backup: backup.status, emails: emails.status, newsletter: newsletter.status, retention: retentionStep.status });
  return { steps, ranAt: now.toISOString() };
}
