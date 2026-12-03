'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { postJson } from '@/lib/api-client';

interface TrashPanelProps {
  title: string;
  /** Ce que contient la corbeille, déjà écrit (« 4 commandes annulées »). */
  summary: string;
  /** Ce qui reste hors de la corbeille et pourquoi (facultatif). */
  note?: string;
  count: number;
  endpoint: string;
  confirmLabel: string;
  buttonLabel: string;
  /** Texte du résultat, au singulier (0 ou 1 supprimé) et au pluriel ; `{n}` = nombre supprimé. Du texte, pas une fonction : une page serveur ne peut pas passer de fonction à ce composant. */
  doneOne: string;
  doneMany: string;
}

/** Corbeille (propriétaire) : vide d'un coup, après une case de confirmation, puis recharge la liste. */
export function TrashPanel({ title, summary, note, count, endpoint, confirmLabel, buttonLabel, doneOne, doneMany }: TrashPanelProps) {
  const router = useRouter();
  const checkId = useId();
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function empty() {
    setPending(true);
    setMessage(null);
    const result = await postJson<{ deleted: number; kept: number }>(endpoint, { confirm: true });
    setPending(false);
    if (!result.ok) {
      setMessage({ kind: 'error', text: result.error.message });
      return;
    }
    setConfirmed(false);
    const deleted = result.data.deleted;
    setMessage({ kind: 'ok', text: (deleted > 1 ? doneMany : doneOne).replace('{n}', String(deleted)) });
    router.refresh();
  }

  return (
    <section className="card trash-panel" aria-label={title}>
      <h2>
        <span aria-hidden="true">🗑 </span>
        {title}
      </h2>
      <p>{summary}</p>
      {note && <p className="help-text">{note}</p>}
      {count > 0 && (
        <div className="trash-actions">
          <label className="check-row" htmlFor={checkId}>
            <input id={checkId} type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={pending} />
            <span>{confirmLabel}</span>
          </label>
          <button type="button" className="btn btn-danger" disabled={!confirmed || pending} onClick={empty}>
            {pending ? 'Suppression…' : buttonLabel}
          </button>
        </div>
      )}
      <div aria-live="polite">
        {message && (
          <p className={message.kind === 'ok' ? 'alert-success' : 'alert-error'} role={message.kind === 'ok' ? 'status' : 'alert'}>
            {message.text}
          </p>
        )}
      </div>
    </section>
  );
}
