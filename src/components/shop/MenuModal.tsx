'use client';

import Link from 'next/link';
import { cld } from '@/lib/cloudinary-static';
import { MODAL_HASHES, PUBLIC_ROUTES } from '@/lib/constants/routes';
import { contactLinkTarget, type ContactLink } from '@/lib/shop/socials';
import { CurrencySelect } from './CurrencySelect';
import { CurtainModal } from './CurtainModal';
import { LanguageSelect } from './LanguageSelect';
import { SocialIcon } from './SocialIcons';
import { useModal } from './useModal';

interface MenuModalProps {
  storeName: string;
  showCollections: boolean;
  showContact: boolean;
  /** Icônes de contact : réseaux puis e-mail (la même liste que le pied de page, `buildContactLinks`). */
  socials: readonly ContactLink[];
}

/**
 * Menu en modal : même mécanisme que le panier, la commande et la confirmation (CurtainModal) : deux rideaux de
 * couleur glissent depuis la droite, puis le panneau beige ; le logo de la marque est à gauche de l'en-tête, les liens montent un à un. Le panneau reste collé à droite
 * sur ordinateur, et occupe tout l'écran sur téléphone. Les liens : Boutique, Collections, Notre histoire, Contact (le panier n'y figure plus : il a son bouton dans l'en-tête).
 * Au pied du menu : le choix de la langue (Google Traduction), celui de la devise d'affichage des prix, puis les icônes WhatsApp, Instagram, TikTok, Facebook et e-mail (celles qui sont configurées) ; le tout passe à la ligne si l'écran est étroit.
 */
export function MenuModal({ storeName, showCollections, showContact, socials }: MenuModalProps) {
  // Les liens du menu mènent ailleurs : `leave` (et non `close`) les fait naviguer à tous les coups (voir useModal).
  const { leave: linkProps } = useModal(MODAL_HASHES.menu);

  return (
    <CurtainModal hash={MODAL_HASHES.menu} title={storeName} logoSrc={cld('/brand/logo-meera-kinks.png', { width: 400 })} logoLabel={storeName} ariaLabel="Menu" closeLabel="Fermer le menu" className="menu-dialog">
      <nav aria-label="Menu principal">
        <ul className="menu-list">
          <li className="menu-item-wrap">
            <Link className="menu-item" href={PUBLIC_ROUTES.shop} {...linkProps}>
              <span className="menu-item-label">Boutique</span>
            </Link>
          </li>
          {showCollections && (
            <li className="menu-item-wrap">
              <Link className="menu-item" href="/#collections" {...linkProps}>
                <span className="menu-item-label">Collections</span>
              </Link>
            </li>
          )}
          <li className="menu-item-wrap">
            <Link className="menu-item" href={PUBLIC_ROUTES.about} {...linkProps}>
              <span className="menu-item-label">Notre histoire</span>
            </Link>
          </li>
          {showContact && (
            <li className="menu-item-wrap">
              <Link className="menu-item" href="/#contact" {...linkProps}>
                <span className="menu-item-label">Contact</span>
              </Link>
            </li>
          )}
        </ul>
      </nav>

      {/* Langue, devise et réseaux : une même rangée qui passe à la ligne si l'écran est étroit (le panier a son propre bouton dans l'en-tête du site). */}
      <div className="menu-foot">
        <LanguageSelect />
        <CurrencySelect />

        {socials.length > 0 && (
          <ul className="menu-socials" aria-label="Nous joindre et réseaux sociaux">
            {socials.map((social) => (
              <li key={social.name} data-rise="">
                <a className="menu-social" href={social.href} aria-label={social.label} {...contactLinkTarget(social)}>
                  <SocialIcon name={social.name} size={22} />
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </CurtainModal>
  );
}
