import { PARCEL_PACKAGING_GRAMS, defaultPackedWeight } from '@/content/poids';

// Poids d'une commande pour l'expédition internationale (8 déc. 2026) : fonctions pures, partagées par le serveur (qui fait foi) et le panier
// (qui n'affiche que l'estimation). Rien ici ne touche à la base ni au navigateur.

export interface WeightLine {
  /** Identifiant lisible de la fiche (« mousse-kinky », « duo-jaune »…) ; sert de secours quand la fiche n'a pas de poids saisi. */
  slug: string | null;
  quantity: number;
  /** Poids saisi dans la fiche produit du back-office (grammes) ; null = non renseigné. */
  weightGrams: number | null;
}

/** Poids d'UN exemplaire : celui de la fiche s'il est saisi, sinon l'estimation du catalogue (content/poids.ts) ; null si on n'en connaît aucun. */
export function unitWeightGrams(line: Pick<WeightLine, 'slug' | 'weightGrams'>): number | null {
  if (line.weightGrams !== null && Number.isFinite(line.weightGrams) && line.weightGrams > 0) return Math.round(line.weightGrams);
  return defaultPackedWeight(line.slug);
}

/**
 * Poids estimé du COLIS (grammes, entier) : les articles, plus le carton. `null` dès qu'un article n'a aucun poids connu : on n'invente jamais
 * un poids (la fourchette annoncée est alors la fourchette générale, et la vendeuse pèse). Aucune ligne → null.
 */
export function parcelWeightGrams(lines: readonly WeightLine[]): number | null {
  const billed = lines.filter((line) => line.quantity > 0);
  if (billed.length === 0) return null;
  let total = 0;
  for (const line of billed) {
    const unit = unitWeightGrams(line);
    if (unit === null) return null;
    total += unit * line.quantity;
  }
  return total + PARCEL_PACKAGING_GRAMS;
}

/** « 0,48 kg », « 1,67 kg » : toujours en kilogrammes, deux décimales (c'est l'unité de DHL et de la vendeuse). */
export function formatKilograms(grams: number): string {
  return `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(grams / 1000)} kg`;
}
