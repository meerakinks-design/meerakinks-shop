import { SITE_ALTERNATE_NAMES, SITE_NAME } from '@/content/seo';

/**
 * Données structurées (schema.org) de la boutique : fonctions pures, testées sans page ni base.
 * Règle de la maison : on n'écrit que ce que le site affiche déjà. Pas de note, pas d'avis (RM-40), pas de politique de retour ni de
 * livraison chiffrée tant que la cliente ne les a pas arrêtées, pas d'adresse postale inventée.
 */

export interface OrganizationInput {
  /** Nom d'affichage (réglages de la boutique). */
  name: string;
  /** Page d'accueil absolue, ou null si l'adresse du site n'est pas configurée. */
  siteUrl: string | null;
  /** Logo absolu (Cloudinary), carré ou large, au moins 112 px. */
  logoUrl?: string | null;
  sameAs?: readonly string[];
  email?: string | null;
  telephone?: string | null;
  founderName: string;
  /** Page qui présente la fondatrice (« À propos »), absolue. */
  founderUrl?: string | null;
  foundingYear: number;
  slogan: string;
  description: string;
}

/** Organisation = la marque ET sa boutique en ligne (OnlineStore est un sous-type d'Organization). */
export function organizationJsonLd(input: OrganizationInput) {
  const id = input.siteUrl ? `${input.siteUrl.replace(/\/+$/, '')}/#organization` : null;
  const sameAs = (input.sameAs ?? []).filter(Boolean);
  const contact = input.email || input.telephone;
  return {
    '@context': 'https://schema.org',
    '@type': 'OnlineStore',
    ...(id ? { '@id': id } : {}),
    name: input.name,
    alternateName: [SITE_NAME, ...SITE_ALTERNATE_NAMES].filter((name) => name !== input.name),
    ...(input.siteUrl ? { url: input.siteUrl } : {}),
    ...(input.logoUrl ? { logo: { '@type': 'ImageObject', url: input.logoUrl }, image: input.logoUrl } : {}),
    description: input.description,
    slogan: input.slogan,
    foundingDate: String(input.foundingYear),
    founder: {
      '@type': 'Person',
      name: input.founderName,
      jobTitle: 'Fondatrice',
      ...(input.founderUrl ? { url: input.founderUrl } : {}),
    },
    brand: { '@type': 'Brand', name: SITE_NAME },
    areaServed: [{ '@type': 'Country', name: 'Côte d’Ivoire' }, 'Afrique', 'Europe'],
    knowsAbout: ['Soins capillaires', 'Cheveux crépus', 'Routine capillaire minimaliste', 'Ingrédients naturels d’Afrique'],
    ...(sameAs.length > 0 ? { sameAs: [...sameAs] } : {}),
    ...(contact
      ? {
          contactPoint: {
            '@type': 'ContactPoint',
            contactType: 'customer service',
            ...(input.email ? { email: input.email } : {}),
            ...(input.telephone ? { telephone: input.telephone } : {}),
            availableLanguage: ['fr'],
            areaServed: 'CI',
          },
        }
      : {}),
  };
}

export interface PersonInput {
  name: string;
  jobTitle: string;
  /** Page de la personne (« À propos »), absolue. */
  url: string | null;
  /** Adresse (@id) de l'organisation qu'elle dirige, si connue. */
  organizationId?: string | null;
  organizationName: string;
}

/** La fondatrice : une entité nommée que les assistants IA et Google peuvent relier à la marque. */
export function founderJsonLd(input: PersonInput) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: input.name,
    jobTitle: input.jobTitle,
    ...(input.url ? { url: input.url } : {}),
    worksFor: input.organizationId ? { '@id': input.organizationId } : { '@type': 'Organization', name: input.organizationName },
  };
}

export interface CollectionItem {
  name: string;
  /** Adresse absolue de la fiche. */
  url: string | null;
}

/** Page de catégorie : une collection et la liste de ses produits (carrousels, réponses « quels soins pour… »). */
export function collectionPageJsonLd(input: { name: string; description: string; url: string | null; items: readonly CollectionItem[] }) {
  const items = input.items.filter((item): item is { name: string; url: string } => Boolean(item.url));
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: input.name,
    description: input.description,
    ...(input.url ? { url: input.url } : {}),
    inLanguage: 'fr',
    ...(items.length > 0
      ? {
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: items.length,
            itemListElement: items.map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, url: item.url })),
          },
        }
      : {}),
  };
}
