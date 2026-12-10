'use client';

import { FEEDBACK_TEXT as T } from '@/content/feedback';
import { FEEDBACK_ENABLED } from '@/lib/constants/feedback';
import { openFeedback } from '@/lib/shop/feedback-events';

/** Invitation discrète sur la confirmation de commande : ouvre la fenêtre d'avis avec la référence déjà remplie (avis « cliente vérifiée »). */
export function FeedbackInvite({ reference }: { reference: string }) {
  if (!FEEDBACK_ENABLED) return null;
  return (
    <section className="order-feedback" aria-label={T.title}>
      <p>{T.orderInvite}</p>
      <button type="button" className="btn btn-quiet" onClick={() => openFeedback(reference)}>
        {T.orderInviteCta}
      </button>
    </section>
  );
}
