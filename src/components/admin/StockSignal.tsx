'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminApi } from '@/lib/admin-api';
import { STOCK_SIGNALS, STOCK_SIGNAL_LABELS, type StockSignal as Signal } from '@/lib/shop/stock';

/**
 * La vendeuse signale elle-même l'état d'un soin : Disponible, Presque épuisé (moins de 5) ou Épuisé. Le client ne voit jamais de chiffre :
 * seulement le mot. Une confirmation (succès) ou une erreur s'affiche juste en dessous, et le choix revient à son état d'avant en cas d'échec.
 */
export function StockSignal({ productId, name, current }: { productId: string; name: string; current: Signal | null }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Signal | null>(current);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function choose(signal: Signal) {
    if (busy || signal === selected) return;
    const before = selected;
    setSelected(signal);
    setBusy(true);
    setMessage(null);
    const result = await adminApi.products.setStock(productId, signal);
    setBusy(false);
    if (result.ok) {
      setMessage({ kind: 'ok', text: `${name} : « ${STOCK_SIGNAL_LABELS[signal]} » est affiché sur le site.` });
      router.refresh();
    } else {
      setSelected(before);
      setMessage({ kind: 'error', text: result.error.message });
    }
  }

  return (
    <div className="stock-signal">
      <div role="group" aria-label={`Stock de ${name}`} className="stock-signal-buttons">
        {STOCK_SIGNALS.map((signal) => (
          <button
            key={signal}
            type="button"
            className="stock-signal-button"
            data-signal={signal}
            aria-pressed={selected === signal}
            disabled={busy}
            onClick={() => choose(signal)}
          >
            {STOCK_SIGNAL_LABELS[signal]}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {message && (
          <p className={message.kind === 'ok' ? 'help-text stock-signal-ok' : 'field-error'} role={message.kind === 'ok' ? 'status' : 'alert'}>
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}
