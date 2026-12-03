'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { adminApi } from '@/lib/admin-api';
import { SERVICE_SHORT_LABELS } from '@/lib/monitoring/metrics';

/** « Actualiser » : relance la collecte maintenant (une seule par minute, côté serveur), puis relit la page. */
export function RefreshButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function refresh() {
    setPending(true);
    setMessage(null);
    const result = await adminApi.monitoring.refresh();
    setPending(false);
    if (!result.ok) {
      setMessage({ kind: 'error', text: result.error.message });
      return;
    }
    const failing = result.data.services.filter((entry) => entry.state === 'error').map((entry) => SERVICE_SHORT_LABELS[entry.service]);
    const parts = ['Mesures actualisées.'];
    if (result.data.alertsCreated > 0) parts.push(`${result.data.alertsCreated} alerte${result.data.alertsCreated > 1 ? 's' : ''} envoyée${result.data.alertsCreated > 1 ? 's' : ''} par e-mail.`);
    if (failing.length > 0) parts.push(`Lecture impossible pour : ${failing.join(', ')}.`);
    setMessage({ kind: failing.length > 0 ? 'error' : 'ok', text: parts.join(' ') });
    router.refresh();
  }

  return (
    <div className="infra-refresh">
      <button className="btn" type="button" onClick={() => void refresh()} disabled={pending} aria-busy={pending}>
        {pending ? 'Lecture en cours…' : 'Actualiser'}
      </button>
      <p className={message?.kind === 'error' ? 'field-error' : 'help-text'} role="status" aria-live="polite">
        {message?.text ?? ''}
      </p>
    </div>
  );
}
