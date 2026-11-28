// Vitrine de la boutique (section #boutique de la landing et fiches /produit/<id>).
//
// Tant que SHOWCASE_ENABLED vaut true, la boutique affiche les produits PUBLIÉS EN BASE (onglet Produits du back-office) en trois
// groupes — chaque soin, puis les duos, puis la gamme complète — sous forme de grandes photos Cloudinary (grille asymétrique,
// réf. Hello Hello). Les produits arrivent dans la base avec `npx prisma db seed` (src/content/catalogue.ts, dossier produit v1.1) ;
// ensuite tout se modifie depuis l'admin : nom, prix, catégorie, ordre, photos, et les champs lus par la fiche (voir lib/shop/product-sheet.ts).
// Chaque carte mène à la fiche /produit/<id> : photos en slide, prix, bienfaits, mode d'emploi, précautions, ingrédients.
// Le panier est ouvert sur la vitrine (SHOWCASE_CART) : un bouton « + » au survol de la photo (toujours visible sur téléphone) ajoute
// le soin au panier ; la fiche porte « − 1 + » et « Ajouter au panier ». Le sélecteur « − 1 + » n'existe que sur la fiche et dans le panier.
// Passer SHOWCASE_CART à false pour retirer ces boutons : les cartes n'ont plus de « + » et la fiche redit « Commande bientôt disponible »
// (voir FICHE.soon dans src/content/fiche-produit.ts).
//
// Passer SHOWCASE_ENABLED à false pour ouvrir la commande : la landing reprend le catalogue complet (ShopCatalog : panier, recherche,
// catégories, offres, tri) et les fiches ajoutent le bouton d'achat. Rien n'a été supprimé : les deux modes cohabitent dans le code.

export const SHOWCASE_ENABLED: boolean = true;

/** Panier ouvert sur la vitrine : bouton « + » sur les cartes, « − 1 + » et « Ajouter au panier » sur la fiche. */
export const SHOWCASE_CART: boolean = true;

export const SHOWCASE = {
  /** Pastille sur la photo d'un duo ou de la gamme complète. */
  offerBadge: 'Offre',
  /** Nom accessible de la légende des couleurs. */
  legendLabel: 'Code couleur : un besoin, une couleur',
  /** Aucun produit publié en base (seed pas encore lancé, ou tout dépublié). */
  empty: 'Les produits arrivent bientôt.',
} as const;
