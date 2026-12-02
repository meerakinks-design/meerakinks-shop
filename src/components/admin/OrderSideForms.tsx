'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { adminApi } from '@/lib/admin-api';
import { ADMIN_INTERNAL_NOTE_MAX } from '@/lib/constants/admin-orders';

/** Note interne : jamais montrée au client. */
export function InternalNoteForm({ orderId, initial }: { orderId: string; initial: string | null }) {
  const router = useRouter();
  const [note, setNote] = useState(initial ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setSaved(false);
    const result = await adminApi.orders.setNote(orderId, note);
    setPending(false);
    if (!result.ok) {
      setError(result.error.fields?.note?.[0] ?? result.error.message);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="field">
        <label htmlFor="internal-note">Note interne</label>
        <textarea id="internal-note" rows={3} maxLength={ADMIN_INTERNAL_NOTE_MAX} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Visible de l’équipe seulement" />
        {error && <p className="field-error">{error}</p>}
      </div>
      <div className="form-actions">
        <button className="btn btn-quiet" type="submit" disabled={pending}>
          {pending ? 'Enregistrement…' : 'Enregistrer la note'}
        </button>
        {saved && (
          <span role="status" className="help-text">
            Note enregistrée.
          </span>
        )}
      </div>
    </form>
  );
}
