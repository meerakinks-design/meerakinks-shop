'use client';

import { useState } from 'react';
import Link from 'next/link';
import { NEWSLETTER_TEXT } from '@/content/newsletter';
import { postJson } from '@/lib/api-client';
import { NEWSLETTER_CONFIRM_API_PATH, NEWSLETTER_UNSUBSCRIBE_API_PATH } from '@/lib/constants/newsletter';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';

export type TokenPageState = 'PENDING' | 'ACTIVE' | 'UNSUBSCRIBED' | 'INVALID';

type Result = 'idle' | 'working' | 'done' | 'already' | 'invalid' | 'failed';

/**
 * Page de confirmation ou de désinscription : le choix est un BOUTON (un scanner de liens ne doit pas agir à la place de la personne).
 * L'état de départ vient du serveur (lecture seule) : on affiche tout de suite le bon message, sans clic inutile.
 */
export function NewsletterTokenAction({ token, mode, initial }: { token: string; mode: 'confirm' | 'unsubscribe'; initial: TokenPageState }) {
  const t = mode === 'confirm' ? NEWSLETTER_TEXT.confirmPage : NEWSLETTER_TEXT.unsubscribePage;
  const startResult = (): Result => {
    if (mode === 'confirm') return initial === 'ACTIVE' ? 'already' : initial === 'PENDING' ? 'idle' : 'invalid'; // désinscrite ou inconnue : jamais réactivée
    return initial === 'UNSUBSCRIBED' ? 'already' : initial === 'INVALID' ? 'invalid' : 'idle';
  };
  const [result, setResult] = useState<Result>(startResult);

  async function act() {
    setResult('working');
    const response = await postJson<{ status: string }>(mode === 'confirm' ? NEWSLETTER_CONFIRM_API_PATH : NEWSLETTER_UNSUBSCRIBE_API_PATH, { token });
    if (!response.ok) {
      setResult('failed');
      return;
    }
    const status = response.data.status;
    setResult(status === 'already' ? 'already' : status === 'invalid' ? 'invalid' : 'done');
  }

  const message = result === 'done' ? t.done : result === 'already' ? t.alreadyDone : result === 'invalid' ? t.invalid : result === 'failed' ? t.failed : null;

  return (
    <div className="newsletter-token">
      {message && (
        <p className={result === 'invalid' || result === 'failed' ? 'newsletter-status newsletter-status-error' : 'newsletter-status'} role="status" aria-live="polite">
          {message}
        </p>
      )}
      {(result === 'idle' || result === 'working' || result === 'failed') && (
        <button type="button" className="btn" onClick={act} disabled={result === 'working'}>
          {result === 'working' ? t.working : t.button}
        </button>
      )}
      <p>
        <Link href={PUBLIC_ROUTES.home}>{t.home}</Link>
      </p>
    </div>
  );
}
