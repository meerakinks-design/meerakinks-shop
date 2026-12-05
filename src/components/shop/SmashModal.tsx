'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

interface Props {
  open: boolean;
  /** Nom de la fenêtre, lu par les lecteurs d'écran. */
  label: string;
  /** Appelé par Échap et par un clic sur le fond assombri. */
  onClose: () => void;
  children: ReactNode;
}

/**
 * Fenêtre du classement et du pseudo : un <dialog> natif ouvert en modal, posé PAR-DESSUS le jeu et la page (couche supérieure du
 * navigateur : aucun parent ne peut la rogner), fond assombri, focus piégé et rendu au bouton d'origine à la fermeture.
 * Le contenu n'est monté que lorsque la fenêtre est ouverte. L'ouverture se fait en `useLayoutEffect` : le champ pseudo, qui prend le
 * focus à son montage (effet normal, donc plus tard), trouve déjà la fenêtre ouverte.
 */
export function SmashModal({ open, label, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="smash-modal"
      aria-label={label}
      onCancel={(event) => {
        // Échap : on laisse React fermer (même chemin que le bouton), pas le navigateur.
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // Un clic sur le fond (le <dialog> lui-même, hors du panneau) ferme.
        if (event.target === ref.current) onClose();
      }}
    >
      {open ? children : null}
    </dialog>
  );
}
