import Link from 'next/link';
import { cld } from '@/lib/cloudinary-static';
import { BRAND_LOGO_BEIGE_SRC } from '@/lib/constants/brand';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { hasContactSection } from '@/lib/shop/contact';
import { buildContactLinks, contactLinkTarget, type ContactLink } from '@/lib/shop/socials';
import type { PublicSettings } from '@/server/services/catalog.queries';
import { FooterCredit } from './FooterCredit';
import { FooterMark } from './FooterMark';
import { NewsletterForm } from './NewsletterForm';
import { SmashGame } from './SmashGame';
import { SocialIcon } from './SocialIcons';

const SIGNATURE = 'Embrassez vos kinks !';

/**
 * Pied de page en trois parties (référence Skarlett) :
 *  1. en haut : emplacement du logo, signature et contact (icônes) à gauche · navigation au milieu · informations (légal, crédits, à propos) à droite ;
 *  2. au milieu : le mini-jeu, sur toute la largeur du pied de page (carré sur téléphone) ;
 *  3. en bas : emplacement d'arrivée du logo (à la place de l'ancien filigrane) et le crédit « Créé par AKATech Studio ».
 * Le logo (le logo beige de la marque, public/brand) est UN seul élément (FooterMark) : il part de l'emplacement du haut, descend à l'arrière-plan avec le
 * défilement (Lenis) jusqu'à celui du bas, au centre de la page, puis grossit un peu à la fin ; en remontant il reprend sa place. Sans JavaScript, il reste en bas.
 * Une icône n'apparaît que si son lien est configuré : aucun lien fabriqué.
 */
export function Footer({ settings, showCollections, accents = [] }: { settings: PublicSettings; showCollections: boolean; accents?: readonly string[] }) {
  const { storeName } = settings;
  // WhatsApp, Instagram, TikTok, Facebook, puis l'e-mail : la MÊME liste que le menu hamburger.
  const icons: ContactLink[] = buildContactLinks(settings);
  const showContact = hasContactSection(settings);

  return (
    <footer className="site-footer">
      {/* Partie 1 */}
      <div className="container footer-top">
        <section className="footer-brand" aria-label={storeName}>
          <Link href={PUBLIC_ROUTES.home} className="footer-logo" aria-label={`${storeName} — accueil`}>
            <span className="footer-mark-slot footer-mark-from" data-mark-slot="from" aria-hidden="true" />
          </Link>
          <p className="footer-signature">{SIGNATURE}</p>
          {icons.length > 0 && (
            <nav className="footer-icons" aria-label="Nous joindre">
              {icons.map((icon) => (
                <a key={icon.name} href={icon.href} aria-label={icon.label} {...contactLinkTarget(icon)}>
                  <SocialIcon name={icon.name} size={22} />
                </a>
              ))}
            </nav>
          )}
          <NewsletterForm />
        </section>

        <nav className="footer-col footer-col-nav" aria-labelledby="footer-nav-title">
          <h2 id="footer-nav-title" className="footer-heading">
            Navigation
          </h2>
          <ul>
            <li><Link href={PUBLIC_ROUTES.home}>Accueil</Link></li>
            <li><Link href={PUBLIC_ROUTES.shop}>Boutique</Link></li>
            {showCollections && <li><Link href="/#collections">Collections</Link></li>}
            <li><Link href="/#faq">Questions fréquentes</Link></li>
            <li><Link href={PUBLIC_ROUTES.help}>Aide et livraison</Link></li>
            {showContact && <li><Link href="/#contact">Contact</Link></li>}
          </ul>
        </nav>

        <nav className="footer-col footer-col-info" aria-labelledby="footer-info-title">
          <h2 id="footer-info-title" className="footer-heading">
            Informations
          </h2>
          <ul>
            <li><Link href={PUBLIC_ROUTES.about}>À propos</Link></li>
            <li><Link href={PUBLIC_ROUTES.credits}>Crédits</Link></li>
            <li><Link href={PUBLIC_ROUTES.cgv}>Conditions générales de vente</Link></li>
            <li><Link href={PUBLIC_ROUTES.cgu}>Conditions générales d’utilisation</Link></li>
            <li><Link href={PUBLIC_ROUTES.legalNotice}>Mentions légales</Link></li>
            <li><Link href={PUBLIC_ROUTES.privacy}>Politique de confidentialité</Link></li>
            <li><Link href={PUBLIC_ROUTES.cookies}>Gérer mes cookies</Link></li>
          </ul>
        </nav>
      </div>

      {/* Partie 2 */}
      <div className="container footer-game">
        <SmashGame accents={accents} />
      </div>

      {/* Partie 3 */}
      <div className="footer-bottom">
        <div className="footer-mark-slot footer-mark-to" data-mark-slot="to">
          <FooterMark src={cld(BRAND_LOGO_BEIGE_SRC, { width: 1200 })} />
        </div>
        <div className="container footer-credit-row">
          <p>
            © {new Date().getFullYear()} {storeName}. Tous droits réservés.
          </p>
          <p className="footer-made">
            Créé par <FooterCredit />
          </p>
        </div>
      </div>
    </footer>
  );
}
