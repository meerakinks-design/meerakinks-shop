import { z } from 'zod';
import { CUSTOMER_NEIGHBORHOOD_MAX_LENGTH } from '@/lib/shop/neighborhoods';

// Quartiers gérés par la vendeuse (espace admin, page Livraison) : ajouter un quartier, valider ou retirer une saisie de cliente.

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

const neighborhoodName = z
  .string({ required_error: 'Indiquez le nom du quartier.' })
  .trim()
  .min(2, 'Le nom est trop court.')
  .max(CUSTOMER_NEIGHBORHOOD_MAX_LENGTH, `Maximum ${CUSTOMER_NEIGHBORHOOD_MAX_LENGTH} caractères.`)
  .refine((value) => !CONTROL_CHARACTERS.test(value), 'Certains caractères ne sont pas autorisés.');

export const neighborhoodCreateSchema = z.object({
  zoneId: z.string({ required_error: 'Choisissez une commune.' }).trim().min(1, 'Choisissez une commune.').max(64),
  name: neighborhoodName,
});

/** `isActive` : true = proposé à tous les clients, false = retiré de la liste. `name` : corrige le texte avant de le rendre public. */
export const neighborhoodUpdateSchema = z.object({
  isActive: z.boolean({ required_error: 'Indiquez si le quartier est proposé.' }),
  name: neighborhoodName.optional(),
});

export type NeighborhoodCreateInput = z.input<typeof neighborhoodCreateSchema>;
export type NeighborhoodUpdateInput = z.input<typeof neighborhoodUpdateSchema>;
