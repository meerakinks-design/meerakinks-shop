// Vente sur place (onglet « Reçu » du catalogue) : la vendeuse fait un reçu pour une personne présente, sans passer par le site.

export const ADMIN_WALK_IN_PATH = '/admin/recu';
export const WALK_IN_API_PATH = '/api/v1/admin/walk-in-sales';

/** Lieu écrit sur le reçu et dans la commande quand la marchandise est remise en main propre (pas de livraison). */
export const WALK_IN_PLACE_LABEL = 'Remise en main propre';

export const WALK_IN_LIMITS = { fullName: 120, phone: 30, address: 200, lines: 30, deliveryFee: 10_000_000 } as const;

export const WALK_IN_HISTORY_NOTE = 'Vente sur place saisie par la vendeuse.';
