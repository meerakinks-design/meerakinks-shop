import { describe, expect, it, vi } from 'vitest';
import { runDailyJob } from '@/server/services/daily-job.service';

const NOW = new Date('2026-12-01T06:00:00Z');

function makeDeps(overrides: Record<string, unknown> = {}) {
  const order: string[] = [];
  const collect = vi.fn(async () => { order.push('monitoring'); return { collectedAt: NOW, services: [{ service: 'NEON', state: 'ok', message: null }, { service: 'VERCEL', state: 'error', message: 'x' }], alertsCreated: 1 }; });
  const backupWatch = vi.fn(async () => { order.push('backup'); return { state: 'fresh', ageDays: 3.4, alertCreated: false }; });
  const purgeBackups = vi.fn(async () => 2);
  const outbox = vi.fn(async () => { order.push('emails'); return { configured: true, claimed: 3, sent: 2, retrying: 1, failed: 0, skipped: 0 }; });
  const newsletter = vi.fn(async () => { order.push('newsletter'); return { started: 1, campaigns: 1, sent: 5, pendingPurged: 2 }; });
  const retention = vi.fn(async () => { order.push('retention'); return {}; });
  const purgeMonitoring = vi.fn(async () => ({ snapshots: 4, alerts: 1 }));
  const purgeGames = vi.fn(async () => ({ abandoned: 2, history: 3, players: 1 }));
  const purgeFeedback = vi.fn(async () => 4);
  const audit = vi.fn(async () => undefined);
  return {
    order, collect, backupWatch, purgeBackups, outbox, newsletter, retention, purgeMonitoring, purgeGames, purgeFeedback, audit,
    deps: { now: NOW, collect, backupWatch, purgeBackups, outbox, newsletter, retention, purgeMonitoring, purgeGames, purgeFeedback, audit, purgeCustomers: false, ...overrides } as never,
  };
}

describe('runDailyJob', () => {
  it('la veille de la sauvegarde passe AVANT les e-mails (une alerte de retard part dans le même passage) ; en retard, elle le dit ; une panne ne touche pas les autres étapes', async () => {
    const late = makeDeps({ backupWatch: vi.fn(async () => ({ state: 'stale', ageDays: 11.2, alertCreated: true })) });
    const summary = await runDailyJob(late.deps);
    expect(late.order.indexOf('backup')).toBeLessThan(late.order.indexOf('emails'));
    expect(summary.steps.backup.detail).toContain('EN RETARD (alerte créée)');
    const broken = makeDeps({ backupWatch: vi.fn(async () => { throw new Error('base'); }) });
    const after = await runDailyJob(broken.deps);
    expect(after.steps.backup.status).toBe('error');
    expect(after.steps.emails.status).toBe('ok');
    expect(after.steps.retention.status).toBe('ok');
  });

  it('enchaîne collecte, veille de la sauvegarde, e-mails, newsletter puis rétention, et résume chaque étape', async () => {
    const { deps, order } = makeDeps();
    const summary = await runDailyJob(deps);
    expect(order).toEqual(['monitoring', 'backup', 'emails', 'newsletter', 'retention']);
    expect(summary.ranAt).toBe(NOW.toISOString());
    expect(summary.steps.monitoring).toEqual({ status: 'ok', detail: '2 services lus, 1 en erreur, 1 alerte(s) créée(s)' });
    expect(summary.steps.backup).toEqual({ status: 'ok', detail: 'à jour : 3 jour(s) depuis la dernière sauvegarde réussie ; 2 ancien(s) passage(s) purgé(s)' });
    expect(summary.steps.emails).toEqual({ status: 'ok', detail: '2 envoyé(s), 1 à réessayer, 0 abandonné(s)' });
    expect(summary.steps.newsletter).toEqual({ status: 'ok', detail: '1 annonce(s) lancée(s), 5 e-mail(s) envoyé(s), 2 inscription(s) non confirmée(s) supprimée(s)' });
    expect(summary.steps.retention.status).toBe('ok');
    expect(summary.steps.retention.detail).toContain('4 relevé(s)');
    expect(summary.steps.retention.detail).toContain('4 retour(s) client : coordonnées effacées');
    expect(summary.steps.retention.detail).toContain('1 joueur(s) inactif(s) et 5 partie(s) purgé(s)');
  });

  it('purge aussi le classement du mini-jeu, avec la date du passage, et une panne de cette purge se voit sans toucher aux autres étapes', async () => {
    const ok = makeDeps();
    await runDailyJob(ok.deps);
    expect(ok.purgeGames).toHaveBeenCalledWith(NOW);
    expect(ok.purgeFeedback).toHaveBeenCalledWith(NOW);
    const broken = makeDeps({ purgeGames: vi.fn(async () => { throw new Error('base'); }) });
    const summary = await runDailyJob(broken.deps);
    expect(summary.steps.retention.status).toBe('error');
    expect(summary.steps.monitoring.status).toBe('ok');
    expect(summary.steps.emails.status).toBe('ok');
  });

  it('les e-mails de COMMANDE passent AVANT la newsletter ; la newsletter a un budget de 10 s (la fonction dure 60 s en tout)', async () => {
    const { deps, order, newsletter } = makeDeps();
    await runDailyJob(deps);
    expect(order.indexOf('emails')).toBeLessThan(order.indexOf('newsletter'));
    expect(newsletter).toHaveBeenCalledWith({ timeBudgetMs: 10_000 });
  });

  it('une panne de la newsletter n’empêche ni les e-mails de commande (déjà partis) ni la rétention, et n’expose pas son erreur', async () => {
    const { deps, retention, outbox } = makeDeps({ newsletter: vi.fn(async () => { throw new Error('clé-secrète-resend'); }) });
    const summary = await runDailyJob(deps);
    expect(summary.steps.newsletter.status).toBe('error');
    expect(JSON.stringify(summary)).not.toContain('clé-secrète-resend');
    expect(summary.steps.emails.status).toBe('ok');
    expect(summary.steps.retention.status).toBe('ok');
    expect(outbox).toHaveBeenCalledTimes(1);
    expect(retention).toHaveBeenCalledTimes(1);
  });

  it('la collecte passe AVANT l’envoi : une alerte créée ce matin part dans le même passage', async () => {
    const { deps, order } = makeDeps();
    await runDailyJob(deps);
    expect(order.indexOf('monitoring')).toBeLessThan(order.indexOf('emails'));
  });

  it('borne l’envoi des e-mails à 20 s pour tenir dans les 60 s de la fonction', async () => {
    const { deps, outbox } = makeDeps();
    await runDailyJob(deps);
    expect(outbox).toHaveBeenCalledWith({ timeBudgetMs: 20_000 });
  });

  it('une étape en échec n’empêche pas les suivantes, et n’expose pas son erreur', async () => {
    const { deps, outbox, retention } = makeDeps({ collect: vi.fn(async () => { throw new Error('clé-secrète'); }) });
    const summary = await runDailyJob(deps);
    expect(summary.steps.monitoring.status).toBe('error');
    expect(JSON.stringify(summary)).not.toContain('clé-secrète');
    expect(summary.steps.emails.status).toBe('ok');
    expect(summary.steps.retention.status).toBe('ok');
    expect(outbox).toHaveBeenCalledTimes(1);
    expect(retention).toHaveBeenCalledTimes(1);
  });

  it('un échec de l’envoi n’empêche pas la rétention', async () => {
    const { deps, retention } = makeDeps({ outbox: vi.fn(async () => { throw new Error('Resend en panne'); }) });
    const summary = await runDailyJob(deps);
    expect(summary.steps.emails.status).toBe('error');
    expect(summary.steps.retention.status).toBe('ok');
    expect(retention).toHaveBeenCalledTimes(1);
  });

  it('journalise le passage (tâche planifiée : pas de compte) avec l’état de chaque étape', async () => {
    const { deps, audit } = makeDeps({ retention: vi.fn(async () => { throw new Error('x'); }) });
    await runDailyJob(deps);
    expect(audit).toHaveBeenCalledWith({ action: 'DAILY_JOB_RUN', adminUserId: null, details: { monitoring: 'ok', emails: 'ok', newsletter: 'ok', retention: 'error' } });
  });

  it('un échec du journal ne fait pas échouer la tâche', async () => {
    const { deps } = makeDeps({ audit: vi.fn(async () => { throw new Error('base'); }) });
    const summary = await runDailyJob(deps);
    expect(summary.steps.monitoring.status).toBe('ok');
  });

  it('la purge des clients reste fermée par défaut et ne s’ouvre que sur demande', async () => {
    const closed = makeDeps();
    await runDailyJob(closed.deps);
    expect(closed.retention).toHaveBeenCalledWith({ purgeCustomers: false });
    const open = makeDeps({ purgeCustomers: true });
    await runDailyJob(open.deps);
    expect(open.retention).toHaveBeenCalledWith({ purgeCustomers: true });
  });
});
