import { SocialIcon } from './SocialIcons';

/**
 * Bouton flottant « Assistance client » : ouvre WhatsApp (wa.me) vers le numéro de la boutique, message prérempli.
 * Bas à droite (le bas à gauche est réservé à l'assistant IA, cahier §15.1). Absent tant qu'aucun numéro valide n'est configuré.
 */
export function WhatsAppFab({ href }: { href: string | null }) {
  if (!href) return null;
  return (
    <a className="wa-fab" href={href} target="_blank" rel="noopener noreferrer" aria-label="Assistance client sur WhatsApp">
      <SocialIcon name="whatsapp" size={28} />
      <span className="wa-fab-label" aria-hidden="true">
        Assistance
      </span>
    </a>
  );
}
