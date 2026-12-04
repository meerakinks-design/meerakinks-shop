'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { NEWSLETTER_ADMIN } from '@/content/newsletter';
import { adminApi } from '@/lib/admin-api';
import type { BatchSummary, CampaignSummary } from '@/server/services/newsletter-campaign.service';

type Status = CampaignSummary['status'];

/**
 * Jauge et « pompe » d'envoi d'une campagne. Tant que la page est ouverte, elle appelle la route d'envoi par lots en boucle (un lot par appel,
 * dans un budget de temps côté serveur) : pas besoin de tâche de fond. Elle s'arrête d'elle-même : campagne finie, plafond du jour atteint,
 * envoi non configuré, panne passagère, ou mise en pause. Rouvrir la page ou cliquer « Reprendre » relance sans danger : chaque envoi est
 * réservé avant de partir, donc jamais deux fois le même e-mail.
 */
export function CampaignPump({ campaign, cap, left, configured }: { campaign: CampaignSummary; cap: number; left: number; configured: boolean }) {
  const t = NEWSLETTER_ADMIN.campaigns;
  const router = useRouter();
  const active = campaign.status === 'QUEUED' || campaign.status === 'SENDING';
  const [status, setStatus] = useState<Status>(campaign.status);
  const [counts, setCounts] = useState(campaign.counts);
  const [running, setRunning] = useState(active && configured && left > 0);
  const [note, setNote] = useState<string | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const stop = useRef(false);

  useEffect(() => {
    if (!running) return undefined;
    stop.current = false;
    let alive = true;
    (async () => {
      while (alive && !stop.current) {
        const result = await adminApi.newsletter.sendBatch(campaign.id);
        if (!alive) return;
        if (!result.ok) {
          setNote(result.error.message);
          setRunning(false);
          return;
        }
        const batch: BatchSummary = result.data;
        setStatus(batch.status);
        setCounts((current) => ({ pending: batch.remaining, sent: current.sent + batch.sent, failed: current.failed + batch.failed, skipped: current.skipped + batch.skipped }));
        // « budget » : il reste des envois et le temps du lot est écoulé : on enchaîne. Toute autre raison arrête la boucle.
        const madeProgress = batch.sent + batch.failed + batch.skipped > 0;
        if (batch.reason !== 'budget' || !madeProgress) {
          setNote(batch.reason === 'quota' ? t.dailyCapReached : batch.reason === 'not_configured' ? t.notConfigured : batch.reason === 'done' ? t.finished : batch.reason === 'nothing_due' && batch.remaining > 0 ? 'Les envois restants attendent une nouvelle tentative : ils reprendront seuls.' : batch.reason === 'error' ? 'Resend ne répond pas pour le moment : nouvelle tentative plus tard.' : null);
          setRunning(false);
          router.refresh();
          return;
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [running, campaign.id, router, t]);

  const done = counts.sent + counts.failed + counts.skipped;
  const total = campaign.totalRecipients;
  const finished = status === 'DONE' || status === 'CANCELLED';

  async function cancel() {
    stop.current = true;
    setRunning(false);
    const result = await adminApi.newsletter.cancelCampaign(campaign.id);
    if (!result.ok) {
      setNote(result.error.message);
      return;
    }
    setConfirmingCancel(false);
    setStatus('CANCELLED');
    router.refresh();
  }

  return (
    <section className="card campaign-pump" aria-labelledby="campaign-progress-title">
      <h2 id="campaign-progress-title">{t.progress(done, total)}</h2>
      <progress className="campaign-progress" max={Math.max(total, 1)} value={done} aria-label={t.progress(done, total)} />
      <dl className="promo-stats">
        <div>
          <dt>{t.sent}</dt>
          <dd>{counts.sent}</dd>
        </div>
        <div>
          <dt>{t.pending}</dt>
          <dd>{counts.pending}</dd>
        </div>
        <div>
          <dt>{t.skipped}</dt>
          <dd>{counts.skipped}</dd>
        </div>
        <div>
          <dt>{t.failed}</dt>
          <dd>{counts.failed}</dd>
        </div>
      </dl>
      <p className="help-text">{t.dailyCap(cap)}</p>
      {!configured && <p className="alert-error">{t.notConfigured}</p>}
      {running && (
        <p className="help-text" role="status" aria-live="polite">
          {t.running}
        </p>
      )}
      {!running && note && (
        <p className="help-text" role="status">
          {note}
        </p>
      )}
      {!finished && (
        <div className="promo-row-actions">
          {running ? (
            <button type="button" className="btn btn-quiet" onClick={() => { stop.current = true; setRunning(false); setNote(t.paused); }}>
              {t.pause}
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => { setNote(null); setRunning(true); }} disabled={!configured}>
              {t.resume}
            </button>
          )}
          {!confirmingCancel && (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmingCancel(true)}>
              {t.cancel}
            </button>
          )}
        </div>
      )}
      {!finished && confirmingCancel && (
        <div className="confirm-box" role="alertdialog" aria-label={t.cancel}>
          <p>{t.cancelConfirm}</p>
          <div className="promo-row-actions">
            <button type="button" className="btn btn-danger" onClick={cancel}>
              {t.cancel}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setConfirmingCancel(false)}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
