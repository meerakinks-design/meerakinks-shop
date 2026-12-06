import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { OTHER_NEIGHBORHOOD, isKeepableNeighborhood, neighborhoodKey } from '@/lib/shop/neighborhoods';
import type { NeighborhoodCreateInput, NeighborhoodUpdateInput } from '@/lib/validation/neighborhood.schema';
import type { OrderInput } from '@/lib/validation/order.schema';
import { prisma } from '@/server/db';
import { HttpError } from '@/server/http';
import { revalidateDelivery } from '@/server/services/catalog-cache';

// Quartiers d'une commune. Deux usages :
//  1. au moment de la commande : le quartier choisi devient l'adresse ; une saisie « Autre » est GARDÉE en base (privée, à valider) ;
//  2. dans l'espace admin : la vendeuse ajoute un quartier, valide une saisie de cliente (elle devient alors proposée à tous) ou la retire.

export interface ResolvedNeighborhood {
  neighborhoodId: string | null;
  /** Adresse figée sur la commande : nom du quartier choisi, ou texte saisi par le client. */
  address: string;
}

const neighborhoodNotOffered = () =>
  new HttpError(422, 'VALIDATION_ERROR', 'Certaines informations sont invalides.', {
    fields: { neighborhoodId: ['Ce quartier n’est plus proposé. Choisissez-en un autre.'] },
  });

/**
 * Quartier et adresse d'une commande dont la commune vient de la liste (`zoneId`) :
 *  - quartier de la liste choisi → on vérifie qu'il est actif et appartient à cette commune, et son nom devient l'adresse ;
 *  - « Autre » → le texte saisi est l'adresse ; s'il ressemble à un nom de quartier ou de rue, il est gardé en base (inactif, jamais public
 *    sans validation de la vendeuse) et son compteur monte si un autre client l'avait déjà saisi ;
 *  - rien de choisi (appel direct de l'API) → le texte saisi est l'adresse, rien n'est gardé.
 */
export async function resolveOrderNeighborhood(
  tx: Prisma.TransactionClient,
  zoneId: string,
  input: Pick<OrderInput, 'neighborhoodId' | 'address'>,
): Promise<ResolvedNeighborhood> {
  const typed = input.address ?? '';
  const chosen = input.neighborhoodId;
  if (!chosen) return { neighborhoodId: null, address: typed };

  if (chosen !== OTHER_NEIGHBORHOOD) {
    const row = await tx.neighborhood.findFirst({ where: { id: chosen, zoneId, isActive: true }, select: { id: true, name: true } });
    if (!row) throw neighborhoodNotOffered();
    return { neighborhoodId: row.id, address: row.name };
  }

  if (!isKeepableNeighborhood(typed)) return { neighborhoodId: null, address: typed };
  const name = typed.trim();
  // Une seule instruction SQL : deux clients qui saisissent le même nom au même instant ne se bloquent pas (pas d'erreur d'unicité).
  const rows = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO "Neighborhood" ("id", "zoneId", "name", "nameKey", "source", "isActive", "position", "timesTyped")
    VALUES (${`nbh-${randomUUID()}`}, ${zoneId}, ${name}, ${neighborhoodKey(name)}, 'CUSTOMER'::"NeighborhoodSource", false, 0, 1)
    ON CONFLICT ("zoneId", "nameKey") DO UPDATE SET "timesTyped" = "Neighborhood"."timesTyped" + 1
    RETURNING "id"`;
  return { neighborhoodId: rows[0]?.id ?? null, address: typed };
}

// ---------------------------------------------------------------------------
// Espace admin
// ---------------------------------------------------------------------------

export interface AdminNeighborhood {
  id: string;
  name: string;
  isActive: boolean;
  /** CUSTOMER = saisi par un client (à valider tant qu'il est inactif). */
  source: 'CATALOGUE' | 'CUSTOMER';
  timesTyped: number;
  orderCount: number;
}

export interface AdminCommune {
  id: string;
  name: string;
  neighborhoods: AdminNeighborhood[];
}

/** Communes d'Abidjan actives avec TOUS leurs quartiers (proposés, retirés et saisies à valider). */
export async function listCommunesWithNeighborhoods(): Promise<AdminCommune[]> {
  const zones = await prisma.deliveryZone.findMany({
    where: { type: 'ABIDJAN', isActive: true },
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      neighborhoods: {
        orderBy: [{ position: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, isActive: true, source: true, timesTyped: true, _count: { select: { orders: true } } },
      },
    },
  });
  return zones.map((zone) => ({
    id: zone.id,
    name: zone.name,
    neighborhoods: zone.neighborhoods.map((row) => ({
      id: row.id,
      name: row.name,
      isActive: row.isActive,
      source: row.source,
      timesTyped: row.timesTyped,
      orderCount: row._count.orders,
    })),
  }));
}

const nameTaken = () =>
  new HttpError(409, 'CONFLICT', 'Ce quartier existe déjà dans cette commune.', { fields: { name: ['Un quartier de cette commune porte déjà ce nom.'] } });

function rethrowKnownErrors(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') throw nameTaken();
    if (error.code === 'P2025') throw new HttpError(404, 'NOT_FOUND', 'Quartier introuvable.');
    if (error.code === 'P2003') throw new HttpError(404, 'NOT_FOUND', 'Commune introuvable.');
  }
  throw error;
}

/** Ajoute un quartier proposé à tous. Si une saisie de cliente porte déjà ce nom, elle est simplement validée (aucun doublon). */
export async function createNeighborhood(input: NeighborhoodCreateInput): Promise<{ id: string }> {
  const name = input.name.trim();
  const nameKey = neighborhoodKey(name);
  const zone = await prisma.deliveryZone.findFirst({ where: { id: input.zoneId, type: 'ABIDJAN' }, select: { id: true } });
  if (!zone) throw new HttpError(404, 'NOT_FOUND', 'Commune introuvable.');
  const last = await prisma.neighborhood.aggregate({ where: { zoneId: zone.id }, _max: { position: true } });
  try {
    const row = await prisma.neighborhood.upsert({
      where: { zoneId_nameKey: { zoneId: zone.id, nameKey } },
      create: { zoneId: zone.id, name, nameKey, source: 'CATALOGUE', isActive: true, position: (last._max.position ?? -1) + 1 },
      update: { name, source: 'CATALOGUE', isActive: true },
      select: { id: true },
    });
    revalidateDelivery();
    return row;
  } catch (error) {
    return rethrowKnownErrors(error);
  }
}

/**
 * Propose ou retire un quartier. Activer une saisie de cliente la fait entrer dans la liste (source « catalogue ») ; la vendeuse peut
 * corriger le texte au passage : une saisie peut contenir un nom ou un numéro de maison qu'on ne veut pas montrer à tout le monde.
 */
export async function updateNeighborhood(id: string, input: NeighborhoodUpdateInput): Promise<{ id: string }> {
  try {
    const name = input.name?.trim();
    await prisma.neighborhood.update({
      where: { id },
      data: { isActive: input.isActive, ...(input.isActive ? { source: 'CATALOGUE' as const } : {}), ...(name ? { name, nameKey: neighborhoodKey(name) } : {}) },
      select: { id: true },
    });
  } catch (error) {
    return rethrowKnownErrors(error);
  }
  revalidateDelivery();
  return { id };
}

/** Supprime un quartier (les commandes qui le citaient gardent leur adresse figée). */
export async function deleteNeighborhood(id: string): Promise<void> {
  try {
    await prisma.neighborhood.delete({ where: { id } });
  } catch (error) {
    return rethrowKnownErrors(error);
  }
  revalidateDelivery();
}
