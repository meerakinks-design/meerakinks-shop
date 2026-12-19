'use client';

import { useId, useState } from 'react';
import { adminApi } from '@/lib/admin-api';

interface Props {
  initialEnabled: boolean;
  /** Adresse qui reçoit les alertes (réglage « e-mail de notification »). */
  recipient: string | null;
}

/** Interrupteur des e-mails « Nouvelle visite » : effet immédiat, retour à l'état précédent si l'enregistrement échoue. */
export function VisitorAlertsSwitch({ initialEnabled, recipient }: Props) {
  const labelId = useId();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function toggle() {
    if (pending) return;
    const next = !enabled;
    setPending(true);
    setMessage(null);
    setEnabled(next);
    const result = await adminApi.analytics.setVisitorAlerts(next);
    if (result.ok) {
      setEnabled(result.data.enabled);
      setMessage({
        kind: 'ok',
        text: result.data.enabled
          ? 'Les e-mails « Nouvelle visite » sont allumés.'
          : result.data.cancelled > 0
            ? `Les e-mails « Nouvelle visite » sont éteints. ${result.data.cancelled} alerte${result.data.cancelled > 1 ? 's' : ''} en attente ${result.data.cancelled > 1 ? 'ont été annulées' : 'a été annulée'}.`
            : 'Les e-mails « Nouvelle visite » sont éteints.',
      });
    } else {
      setEnabled(!next);
      setMessage({ kind: 'error', text: result.error.message });
    }
    setPending(false);
  }

  return (
    <div className="stack">
      <div className="switch-row">
        <span id={labelId} className="switch-label">
          E-mail « Nouvelle visite »
        </span>
        <button type="button" role="switch" aria-checked={enabled} aria-labelledby={labelId} className="switch" onClick={() => void toggle()} disabled={pending}>
          <span className="switch-thumb" aria-hidden="true" />
          <span className="sr-only">{enabled ? 'Allumé' : 'Éteint'}</span>
        </button>
        <strong aria-hidden="true">{enabled ? 'Allumé' : 'Éteint'}</strong>
      </div>
      <p className="help-text">
        {enabled
          ? `Vous recevez un e-mail à chaque nouveau visiteur${recipient ? ` (envoyé à ${recipient})` : ''}, 40 par jour au maximum.`
          : 'Aucun e-mail n’est envoyé pour les nouvelles visites. Les visites restent comptées et visibles ci-dessous.'}{' '}
        Les e-mails de commande et de paiement ne changent pas.
      </p>
      <div aria-live="polite">
        {message && (
          <p className={message.kind === 'ok' ? 'alert-success' : 'alert-error'} role={message.kind === 'ok' ? 'status' : 'alert'}>
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}
