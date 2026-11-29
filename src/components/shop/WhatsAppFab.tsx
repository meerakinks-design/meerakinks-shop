import { SocialIcon } from './SocialIcons';

export function WhatsAppFab({ href }: { href: string }) {
  return (
    <a
      className="wa-fab"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Contacter Meëra Kinks sur WhatsApp"
    >
      <SocialIcon name="whatsapp" size={24} />
      <span className="wa-fab-label">WhatsApp</span>
    </a>
  );
}
