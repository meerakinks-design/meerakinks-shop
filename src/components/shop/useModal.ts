'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { closeModal, dismissModal, getOpenModal, openModal, subscribeToModals } from '@/lib/shop/modal-state';

/**
 * État d'un modal porté par l'adresse (#panier…). Côté serveur : toujours fermé.
 *
 * `close` : fermeture « Retour » (✕, Échap, toucher le fond) ; elle recule dans l'historique.
 * `leave` : à poser sur un <Link> DU MODAL qui mène ailleurs (<Link {...leave}>). Ne JAMAIS appeler `close` dans l'onClick d'un lien :
 * `close` lance `history.back()` (asynchrone) pendant que le routeur lance sa propre navigation ; les deux se marchent dessus et le lien
 * « ne fait rien » un clic sur deux (menu : Boutique, Contact… depuis l'accueil). `leave` retire l'ancre sur place (sans reculer) puis le routeur
 * REMPLACE l'entrée d'historique du modal par la destination : une seule navigation, Retour ne rouvre pas le modal.
 */
export function useModal(hash: string) {
  const current = useSyncExternalStore(subscribeToModals, getOpenModal, () => '');
  const open = useCallback(() => openModal(hash), [hash]);
  const close = useCallback(() => closeModal(hash), [hash]);
  const dismiss = useCallback(() => dismissModal(hash), [hash]);
  const leave = useMemo(() => ({ replace: true as const, onClick: dismiss }), [dismiss]);
  return { isOpen: current === hash, open, close, dismiss, leave };
}
