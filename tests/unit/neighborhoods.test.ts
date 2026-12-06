import { describe, expect, it, vi } from 'vitest';
import { QUARTIERS_BY_COMMUNE } from '@/content/quartiers';
import { CUSTOMER_NEIGHBORHOOD_MAX_LENGTH, OTHER_NEIGHBORHOOD, isKeepableNeighborhood, neighborhoodKey } from '@/lib/shop/neighborhoods';
import { buildOrderPayload, controlIdFor, emptyCheckoutValues } from '@/lib/shop/checkout-form';
import { orderInputSchema } from '@/lib/validation/order.schema';
import { resolveOrderNeighborhood } from '@/server/services/neighborhoods.service';
import { readFileSync } from 'node:fs';
import path from 'node:path';

describe('liste de départ des quartiers', () => {
  it('couvre les 15 communes de la grille tarifaire, sans Williamsville ni Abatta comme communes', () => {
    expect(Object.keys(QUARTIERS_BY_COMMUNE).sort()).toEqual(
      ['Abobo', 'Adjamé', 'Anyama', 'Attécoubé', 'Bingerville', 'Brodofoumé', 'Cocody', 'Grand-Bassam', 'Koumassi', 'Marcory', 'Plateau', 'Port-Bouët', 'Songon', 'Treichville', 'Yopougon'].sort(),
    );
    expect(QUARTIERS_BY_COMMUNE).not.toHaveProperty('Williamsville');
    expect(QUARTIERS_BY_COMMUNE).not.toHaveProperty('Abatta');
  });

  it('Williamsville est un quartier d’Adjamé et Abatta un quartier de Cocody', () => {
    expect(QUARTIERS_BY_COMMUNE.Adjamé).toContain('Williamsville');
    expect(QUARTIERS_BY_COMMUNE.Cocody).toContain('Abatta');
  });

  it('aucun doublon dans une commune, aucun nom tronqué (…) ni suffixe « Abidjan », noms assez courts pour un sélecteur', () => {
    for (const [commune, names] of Object.entries(QUARTIERS_BY_COMMUNE)) {
      const keys = names.map(neighborhoodKey);
      expect(new Set(keys).size, commune).toBe(keys.length);
      for (const name of names) {
        expect(name, `${commune} / ${name}`).not.toMatch(/…|,\s*Abidjan$/);
        expect(name.length, name).toBeLessThanOrEqual(CUSTOMER_NEIGHBORHOOD_MAX_LENGTH);
      }
    }
  });

  it('la migration SQL contient exactement ces quartiers, avec la même clé de comparaison que le code', () => {
    const sql = readFileSync(path.join(process.cwd(), 'prisma/migrations/20261206000000_quartiers/migration.sql'), 'utf8');
    let count = 0;
    for (const [commune, names] of Object.entries(QUARTIERS_BY_COMMUNE)) {
      for (const [position, name] of names.entries()) {
        const row = `('${commune.replace(/'/g, "''")}', '${name.replace(/'/g, "''")}', '${neighborhoodKey(name)}', ${position})`;
        expect(sql, row).toContain(row);
        count += 1;
      }
    }
    expect(sql).toContain(`${count} quartiers répartis sur ${Object.keys(QUARTIERS_BY_COMMUNE).length} communes`);
  });
});

describe('clé de comparaison et saisie « Autre »', () => {
  it('ignore casse, accents et ponctuation', () => {
    expect(neighborhoodKey('Biétry')).toBe('bietry');
    expect(neighborhoodKey('  BIETRY ')).toBe('bietry');
    expect(neighborhoodKey('Angré 7e, 8e et 9e tranche')).toBe('angre 7e 8e et 9e tranche');
  });

  it('garde une saisie qui ressemble à un quartier ou une rue, pas un texte trop long, trop court ou sans lettre', () => {
    expect(isKeepableNeighborhood('Cité Rouge')).toBe(true);
    expect(isKeepableNeighborhood('Rue des Jardins')).toBe(true);
    expect(isKeepableNeighborhood('ab')).toBe(false);
    expect(isKeepableNeighborhood('0707070707')).toBe(false);
    expect(isKeepableNeighborhood('x'.repeat(CUSTOMER_NEIGHBORHOOD_MAX_LENGTH + 1))).toBe(false);
  });
});

const base = { idempotencyKey: 'a'.repeat(36), items: [{ productId: 'p1', quantity: 1 }], fullName: 'Awa Koné', phoneDialCode: '225', phone: '0707070707', email: 'awa@example.com', zoneType: 'ABIDJAN' as const, deliveryZoneId: 'zone-1', infoConfirmed: true };

describe('validation de la commande avec quartier', () => {
  it('un quartier choisi dans la liste dispense de saisir l’adresse', () => {
    expect(orderInputSchema.safeParse({ ...base, neighborhoodId: 'nbh-1', address: '' }).success).toBe(true);
  });

  it('sans quartier de la liste, l’adresse est obligatoire (et assez précise)', () => {
    const none = orderInputSchema.safeParse({ ...base, address: '' });
    expect(none.success).toBe(false);
    const other = orderInputSchema.safeParse({ ...base, neighborhoodId: OTHER_NEIGHBORHOOD, address: '' });
    expect(other.success).toBe(false);
    const short = orderInputSchema.safeParse({ ...base, neighborhoodId: OTHER_NEIGHBORHOOD, address: 'ab' });
    expect(short.success).toBe(false);
    expect(orderInputSchema.safeParse({ ...base, neighborhoodId: OTHER_NEIGHBORHOOD, address: 'Cité Rouge' }).success).toBe(true);
  });

  it('le formulaire n’envoie pas d’adresse quand un quartier de la liste est choisi, et la garde pour « Autre »', () => {
    const picked = buildOrderPayload({ ...emptyCheckoutValues(), neighborhoodId: 'nbh-1', address: 'texte resté' }, [], 'k');
    expect(picked.address).toBe('');
    const other = buildOrderPayload({ ...emptyCheckoutValues(), neighborhoodId: OTHER_NEIGHBORHOOD, address: 'Cité Rouge' }, [], 'k');
    expect(other.address).toBe('Cité Rouge');
    expect(controlIdFor('p', 'neighborhoodId')).toBe('p-address');
  });
});

/** Faux client de transaction : enregistre ce que le service demande à la base. */
function fakeTx(overrides: { found?: { id: string; name: string } | null; rawId?: string } = {}) {
  const findFirst = vi.fn(async () => (overrides.found === undefined ? { id: 'nbh-1', name: 'Biétry' } : overrides.found));
  const queryRaw = vi.fn(async () => [{ id: overrides.rawId ?? 'nbh-custom' }]);
  return { tx: { neighborhood: { findFirst }, $queryRaw: queryRaw } as never, findFirst, queryRaw };
}

describe('résolution du quartier à la commande', () => {
  it('quartier de la liste : le nom devient l’adresse, après vérification (actif, de cette commune)', async () => {
    const { tx, findFirst } = fakeTx();
    const result = await resolveOrderNeighborhood(tx, 'zone-1', { neighborhoodId: 'nbh-1', address: undefined });
    expect(result).toEqual({ neighborhoodId: 'nbh-1', address: 'Biétry' });
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'nbh-1', zoneId: 'zone-1', isActive: true } }));
  });

  it('quartier inconnu, retiré ou d’une autre commune : refusé avec un message sur le champ quartier', async () => {
    const { tx } = fakeTx({ found: null });
    await expect(resolveOrderNeighborhood(tx, 'zone-1', { neighborhoodId: 'nbh-x', address: undefined })).rejects.toMatchObject({ status: 422 });
  });

  it('« Autre » : la saisie reste l’adresse et est gardée en base, privée (inactive) et comptée', async () => {
    const { tx, queryRaw } = fakeTx();
    const result = await resolveOrderNeighborhood(tx, 'zone-1', { neighborhoodId: OTHER_NEIGHBORHOOD, address: '  Cité Rouge ' });
    expect(result).toEqual({ neighborhoodId: 'nbh-custom', address: '  Cité Rouge ' });
    expect(queryRaw).toHaveBeenCalledTimes(1);
    const sql = String((queryRaw.mock.calls[0] as unknown[])[0] as string[]).replace(/\s+/g, ' ');
    expect(sql).toContain("'CUSTOMER'::\"NeighborhoodSource\", false");
    expect(sql).toContain('ON CONFLICT ("zoneId", "nameKey") DO UPDATE SET "timesTyped"');
  });

  it('« Autre » avec une adresse complète trop longue : gardée sur la commande seulement, pas comme quartier réutilisable', async () => {
    const { tx, queryRaw } = fakeTx();
    const long = 'Villa 12, rue des Jardins, derrière la pharmacie centrale, chez Mme Kouassi, portail bleu, étage 2';
    const result = await resolveOrderNeighborhood(tx, 'zone-1', { neighborhoodId: OTHER_NEIGHBORHOOD, address: long });
    expect(result).toEqual({ neighborhoodId: null, address: long });
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('aucun choix (appel direct de l’API) : le texte saisi est l’adresse, rien n’est gardé', async () => {
    const { tx, queryRaw, findFirst } = fakeTx();
    expect(await resolveOrderNeighborhood(tx, 'zone-1', { neighborhoodId: undefined, address: 'Cocody Angré' })).toEqual({ neighborhoodId: null, address: 'Cocody Angré' });
    expect(queryRaw).not.toHaveBeenCalled();
    expect(findFirst).not.toHaveBeenCalled();
  });
});
