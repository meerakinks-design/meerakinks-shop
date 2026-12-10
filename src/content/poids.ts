import { bundleComponentSlugs } from '@/lib/shop/stock';

// Poids des colis, pour l'expédition internationale (8 déc. 2026).
//
// Le dossier produit donne des CONTENANCES (250 ml, 50 ml, 120 g…), pas des poids. DHL facture le COLIS : le contenu, mais aussi le flacon, la
// pompe ou le pot, et le carton. Les poids ci-dessous sont donc des poids de COLIS ESTIMÉS (contenu converti en grammes + contenant), à CORRIGER
// avec une pesée réelle : le poids saisi dans la fiche produit du back-office (onglet Produits, « Poids ») l'emporte toujours sur ces valeurs.
// Le calcul est fait par le serveur à la commande (jamais envoyé par le navigateur) ; le résultat sert à annoncer la fourchette de frais et
// figure dans le message WhatsApp prérempli, pour que la vendeuse sache ce qu'elle expédie.

/** Poids estimé d'UN exemplaire de chaque soin, emballé (grammes) : contenu + flacon, pompe ou pot. */
export const PACKED_WEIGHT_GRAMS: Readonly<Record<string, number>> = {
  'mousse-kinky': 380, // 300 ml, flacon à pompe (passée de 250 à 300 ml le 9 déc. 2026)
  'elixir-wunter': 110, // 50 ml, flacon verre et pipette
  slik: 290, // 250 ml, flacon
  brume: 250, // 200 ml, spray
  'fluffy-kinks': 190, // 120 g, pot
  velvet: 340, // 250 ml, pot
};

/** Carton, calage et ruban d'un colis (grammes) : ajouté UNE fois par commande, quel que soit le nombre d'articles. */
export const PARCEL_PACKAGING_GRAMS = 150;

/** Jusqu'à ce poids de colis (grammes), la fourchette annoncée est « de 6 500 à 12 000 FCFA » ; au-delà, « à partir de 12 000 FCFA ». */
export const LIGHT_PARCEL_LIMIT_GRAMS = 1000;

/**
 * Poids estimé d'un exemplaire d'un produit (grammes) : un soin a son propre poids, un duo ou la gamme complète pèse la somme de ses soins.
 * `null` pour un produit inconnu (ajouté plus tard sans poids) : le colis est alors « à peser ».
 */
export function defaultPackedWeight(slug: string | null | undefined): number | null {
  if (!slug) return null;
  const own = PACKED_WEIGHT_GRAMS[slug];
  if (own !== undefined) return own;
  const components = bundleComponentSlugs(slug);
  if (!components || components.length === 0) return null;
  let sum = 0;
  for (const component of components) {
    const weight = PACKED_WEIGHT_GRAMS[component];
    if (weight === undefined) return null;
    sum += weight;
  }
  return sum;
}
