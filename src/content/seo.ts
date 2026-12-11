/**
 * Nom du site tel que Google doit l'afficher au-dessus de l'adresse (« Meëra Kinks », pas « meerakinks.com »).
 * Google le lit dans les données structurées WebSite de la page d'accueil (voir websiteJsonLd), puis dans og:site_name.
 * Ce nom est volontairement fixe et en casse normale : le nom de la boutique en base (« MEËRA KINKS ») sert à l'affichage.
 */
export const SITE_NAME = 'Meëra Kinks';
/** Variantes que les gens tapent (sans le tréma, en un seul mot) : Google les rattache au même site. */
export const SITE_ALTERNATE_NAMES = ['Meera Kinks', 'MeeraKinks'] as const;

// Titres et descriptions des pages (textes v1.0, §11 : propositions éditoriales, à valider avec le SEO & GEO Expert).
// Le titre « absolu » remplace le modèle « % – Meëra Kinks » : il contient déjà le nom de la marque.
export const SEO = {
  home: {
    title: 'Soins pour cheveux crépus – Meëra Kinks (Côte d’Ivoire)',
    description: 'Soins naturels pour cheveux crépus, faits en Côte d’Ivoire : six soins classés par besoin (lavage, hydratation, nutrition), livrés à Abidjan et à l’étranger.',
  },
  shop: {
    title: 'Boutique Meëra Kinks – Soins capillaires',
    description: 'Explorez les soins Meëra Kinks : hydratation, nettoyage, pousse et nutrition. Trouvez les produits adaptés à votre routine.',
  },
  categories: {
    title: 'Nos soins par besoin – Meëra Kinks',
    description: 'Parcourez les familles de soins Meëra Kinks et choisissez les produits qui correspondent aux besoins de vos cheveux crépus.',
  },
  about: {
    title: 'Yappi Akouassi, fondatrice de Meëra Kinks – Biographie',
    description: 'Yappi Akouassi, fondatrice de Meëra Kinks, et l’histoire de la marque : des soins capillaires simples et efficaces, faits en Côte d’Ivoire.',
  },
  help: {
    title: 'Aide : commande, paiement et livraison – Meëra Kinks',
    description: 'Comment commander, régler l’acompte et suivre la livraison : le parcours d’une commande Meëra Kinks à Abidjan, en Côte d’Ivoire et à l’international.',
  },
  credits: {
    title: 'Crédits – Meëra Kinks',
    description: 'Qui a conçu le site Meëra Kinks : le site web, le jeu et les images en 3D.',
  },
  /** Fiche produit sans description fournie : texte de repli validé. */
  productFallback: (name: string) => `Découvrez ${name}, ses caractéristiques, ses conseils d’utilisation et les informations utiles avant votre commande.`,
} as const;
