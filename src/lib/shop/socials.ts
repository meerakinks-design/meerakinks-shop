import type { PublicSettings } from '@/server/services/catalog.queries';

export type SocialName = 'whatsapp' | 'instagram' | 'tiktok' | 'facebook';
export type ContactName = SocialName | 'mail';

export interface SocialLink {
  name: SocialName;
  label: string;
  href: string;
}

export interface ContactLink {
  name: ContactName;
  label: string;
  href: string;
}

/**
 * Réseaux de la marque, dans l'ordre d'affichage (WhatsApp, Instagram, TikTok, Facebook). Un réseau sans lien configuré
 * n'apparaît pas : aucun lien n'est fabriqué. Source unique du pied de page et du pied du menu.
 */
export function buildSocialLinks(settings: Pick<PublicSettings, 'whatsappLink' | 'instagramUrl' | 'tiktokUrl' | 'facebookUrl'>): SocialLink[] {
  const links: Array<SocialLink | null> = [
    settings.whatsappLink ? { name: 'whatsapp', label: 'WhatsApp', href: settings.whatsappLink } : null,
    settings.instagramUrl ? { name: 'instagram', label: 'Instagram', href: settings.instagramUrl } : null,
    settings.tiktokUrl ? { name: 'tiktok', label: 'TikTok', href: settings.tiktokUrl } : null,
    settings.facebookUrl ? { name: 'facebook', label: 'Facebook', href: settings.facebookUrl } : null,
  ];
  return links.filter((link): link is SocialLink => link !== null);
}

/** Coordonnées affichées dans le pied de page et le menu : réseaux configurés, puis e-mail s'il existe. */
export function buildContactLinks(
  settings: Pick<PublicSettings, 'whatsappLink' | 'instagramUrl' | 'tiktokUrl' | 'facebookUrl' | 'contactEmail'>,
): ContactLink[] {
  const links: ContactLink[] = buildSocialLinks(settings);
  if (settings.contactEmail) links.push({ name: 'mail', label: 'E-mail', href: `mailto:${settings.contactEmail}` });
  return links;
}

export function contactLinkTarget(link: ContactLink): { target?: '_blank'; rel?: 'noopener noreferrer' } {
  return link.name === 'mail' ? {} : { target: '_blank', rel: 'noopener noreferrer' };
}
