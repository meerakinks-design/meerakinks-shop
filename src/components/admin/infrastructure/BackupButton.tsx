'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { adminApi } from '@/lib/admin-api';
import { BACKUP_ERROR_MESSAGES } from '@/lib/constants/backup';

/** « Sauvegarder maintenant » : à utiliser avant une opération risquée (nouvelle version du site, suppression de commandes de test). Une seule à la fois ; trois par heure au plus côté serveur. */
export function BackupButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function run() {
    setPending(true);
    setMessage(null);
    const result = await adminApi.backup.run();
    setPending(false);
    if (!result.ok) {
      setMessage({ kind: 'error', text: result.error.message });
      return;
    }
    const { status, errorCode, emailsSent, recipients } = result.data;
    if (status === 'OK') {
      setMessage({ kind: 'ok', text: `Sauvegarde envoyée par e-mail (${emailsSent} destinataire${emailsSent > 1 ? 's' : ''}${recipients > emailsSent ? `, ${recipients - emailsSent} en échec` : ''}).` });
    } else {
      setMessage({ kind: 'error', text: BACKUP_ERROR_MESSAGES[errorCode ?? 'ERROR'] ?? BACKUP_ERROR_MESSAGES.ERROR ?? 'La sauvegarde a échoué.' });
    }
    router.refresh();
  }

  return (
    <div className="infra-refresh">
      <button className="btn" type="button" onClick={() => void run()} disabled={pending} aria-busy={pending}>
        {pending ? 'Sauvegarde en cours…' : 'Sauvegarder maintenant'}
      </button>
      <p className={message?.kind === 'error' ? 'field-error' : 'help-text'} role="status" aria-live="polite">
        {message?.text ?? ''}
      </p>
    </div>
  );
}
