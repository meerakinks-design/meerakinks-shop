import Link from 'next/link';
import type { ReactNode } from 'react';
import type { LegalSection } from '@/content/cookies';
import { LEGAL_DETAILS } from '@/content/legal-details';
import { LEGAL_LAST_UPDATED, PRIVACY_TEXTS_VALIDATED, PROVISIONAL_NOTICE } from '@/content/legal-status';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import type { ContactSettings } from '@/lib/shop/contact';

/** Moyens de contact CONFIRMÉS dans les paramètres : jamais inventés (cahier RM-42). */
function ContactLines({ settings }: { settings: Pick<ContactSettings, 'whatsappLink' | 'contactEmail'> }) {
  const { whatsappLink, contactEmail } = settings;
  if (!whatsappLink && !contactEmail) {
    return <p>Les moyens de nous contacter seront indiqués ici dès qu’ils seront confirmés.</p>;
  }
  return (
    <ul>
      {whatsappLink && (
        <li>
          WhatsApp : <a href={whatsappLink} target="_blank" rel="noopener noreferrer">nous écrire</a>
        </li>
      )}
      {contactEmail && (
        <li>
          Email : <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
        </li>
      )}
    </ul>
  );
}

/** Identité légale de la boutique telle que les paramètres la confirment (jamais inventée). */
export interface LegalIdentityProps {
  storeName: string;
  legalName: string | null;
  address: string | null;
  contactPhone?: string | null;
}

/** Seuls les éléments confirmés sont affichés ; s'il manque l'essentiel, la page le dit sans texte à trous (RM-42). */
function IdentityLines({ identity }: { identity: LegalIdentityProps }) {
  const { registration, capital, taxId } = LEGAL_DETAILS;
  const lines: string[] = [
    `Nom commercial : ${identity.storeName}`,
    ...(identity.legalName ? [`Identité légale : ${identity.legalName}`] : []),
    ...(identity.address ? [`Adresse : ${identity.address}`] : []),
    ...(registration ? [`Immatriculation : ${registration}`] : []),
    ...(capital ? [`Capital : ${capital}`] : []),
    ...(taxId ? [`Identifiant fiscal : ${taxId}`] : []),
    ...(identity.contactPhone ? [`Téléphone : ${identity.contactPhone}`] : []),
  ];
  const complete = Boolean(identity.legalName && identity.address);
  return (
    <>
      <ul>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {!complete && <p>Les informations complètes sur la boutique (nom légal, adresse, numéro d’enregistrement) seront ajoutées ici dès que notre équipe les aura confirmées.</p>}
    </>
  );
}

/** Page de texte légal : titre, mention « provisoire » tant que le texte n'est pas validé, sections. Mise en page : `.reading-page` (src/styles/reading.css). */
export function LegalDocument({
  title,
  intro,
  sections,
  settings,
  identity,
  children,
}: {
  title: string;
  intro: string;
  sections: LegalSection[];
  settings: Pick<ContactSettings, 'whatsappLink' | 'contactEmail'>;
  /** Nécessaire pour les sections qui affichent l'identité de la boutique (`showIdentity`). */
  identity?: LegalIdentityProps;
  /** Affiché entre l'introduction et les sections (ex. le choix de consentement). */
  children?: ReactNode;
}) {
  return (
    <div className="container reading-page legal-document">
      <h1>{title}</h1>
      {!PRIVACY_TEXTS_VALIDATED && <p className="legal-notice" role="note">{PROVISIONAL_NOTICE}</p>}
      <p className="lead">{intro}</p>
      <p className="help-text">Dernière mise à jour : {LEGAL_LAST_UPDATED}.</p>
      {children}
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`section-${section.id}`}>
          <h2 id={`section-${section.id}`}>{section.title}</h2>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {section.items && (
            <ul>
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {section.showIdentity && identity && <IdentityLines identity={identity} />}
          {section.showContact && <ContactLines settings={settings} />}
          {section.link && (
            <p>
              <Link href={section.link.href}>{section.link.label}</Link>
            </p>
          )}
        </section>
      ))}
      <p className="reading-actions">
        <Link className="btn" href={PUBLIC_ROUTES.home}>
          Retour à l’accueil
        </Link>
      </p>
    </div>
  );
}
