import { describe, expect, it, vi } from 'vitest';
import { runDailyJob } from '@/server/services/daily-job.service';

const NOW = new Date('2026-12-01T06:00:00Z');

function makeDeps(overrides: Record<string, unknown> = {}) {
  const order: string[] = [];
  const collect = vi.fn(async () => { order.push('monitoring'); return { collectedAt: NOW, services: [{ service: 'NEON', state: 'ok', message: null }, { service: 'VERCEL', state: 'error', message: 'x' }], alertsCreated: 1 }; });
  const outbox = vi.fn(async () => { order.push('emails'); return { configured: true, claimed: 3, sent: 2, retrying: 1, failed: 0, skipped: 0 }; });
  const retention = vi.fn(async () => { order.push('retention'); return {}; });
  const purgeMonitoring = vi.fn(async () => ({ snapshots: 4, alerts: 1 }));
  const audit = vi.fn(async () => undefined);
  return { order, collect, outbox, retention, purgeMonitoring, audit, deps: { now: NOW, collect, outbox, retention, purgeMonitoring, audit, purgeCustomers: false, ...overrides } as never };
}

describe('runDailyJob', () => {
  it('enchaîne collecte, e-mails puis rétention, et résume chaque étape', async () => {
    const { deps, order } = makeDeps();
    const summary = await runDailyJob(deps);
    expect(order).toEqual(['monitoring', 'emails', 'retention']);
    expect(summary.ranAt).toBe(NOW.toISOString());
    expect(summary.steps.monitoring).toEqual({ status: 'ok', detail: '2 services lus, 1 en erreur, 1 alerte(s) créée(s)' });
    expect(summary.steps.emails).toEqual({ status: 'ok', detail: '2 envoyé(s), 1 à réessayer, 0 abandonné(s)' });
    expect(summary.steps.retention.status).toBe('ok');
    expect(summary.steps.retention.detail).toContain('4 relevé(s)');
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
    expect(audit).toHaveBeenCalledWith({ action: 'DAILY_JOB_RUN', adminUserId: null, details: { monitoring: 'ok', emails: 'ok', retention: 'error' } });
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
