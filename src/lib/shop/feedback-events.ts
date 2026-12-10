/** Événement qui ouvre la fenêtre d'avis depuis n'importe où (confirmation de commande…) : `detail.orderReference` pré-remplit la référence. */
export const OPEN_FEEDBACK_EVENT = 'meera:open-feedback';

export function openFeedback(orderReference?: string): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OPEN_FEEDBACK_EVENT, { detail: { orderReference } }));
}
