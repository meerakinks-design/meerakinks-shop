import { describe, expect, it } from 'vitest';
import { ACCENTED_LETTERS, PLAIN_LETTERS, buildCustomerFoldedQuery, buildOrderFoldedQuery, likePattern } from '@/server/services/accent-search.sql';
import { NO_FOLDED, customerSearchWhere, orderConditions, orderTextConditions, productTextConditions, referenceNeedle } from '@/server/services/search-where';

const json = (value: unknown) => JSON.stringify(value);

describe('conditions de recherche du back-office', () => {
  it('une commande se cherche par référence, client, téléphone, e-mail, livraison, notes, produit et paiement', () => {
    const text = json(orderConditions('Awa Koné'));
    for (const field of ['reference', 'fullName', 'email', 'shippingCity', 'shippingAddress', 'shippingCountry', 'customerNote', 'internalNote', 'productNameSnapshot', 'variantLabelSnapshot', 'number', 'providerRef']) {
      expect(text).toContain(`"${field}"`);
    }
  });

  it('le téléphone se cherche en chiffres, à partir de 3 chiffres', () => {
    expect(json(orderConditions('07 00 00'))).toContain('"phone":{"contains":"070000"}');
    expect(json(orderConditions('Awa'))).not.toContain('"phone"');
    expect(json(orderConditions('07'))).not.toContain('"phone"');
  });

  it('les champs longs ne sont pas cherchés avec une ou deux lettres', () => {
    expect(json(orderConditions('a'))).not.toContain('shippingCity');
    expect(json(orderConditions('ab'))).not.toContain('customerNote');
    expect(json(orderConditions('abj'))).toContain('customerNote');
  });

  it('la référence se retrouve avec ou sans préfixe et tiret', () => {
    expect(referenceNeedle('cmd 7k3m')).toBe('CMD-7K3M');
    expect(referenceNeedle('CMD7K3M')).toBe('CMD-7K3M');
    expect(referenceNeedle('CMD-7K3M9QXP')).toBe('CMD-7K3M9QXP');
    expect(referenceNeedle('Awa')).toBeNull();
    expect(json(orderConditions('cmd 7k3m'))).toContain('"contains":"CMD-7K3M"');
  });

  it('plusieurs mots : chacun doit se retrouver (ordre libre) ; un seul mot : pas de groupe ET', () => {
    const many = orderTextConditions('awa cocody') as { AND?: { OR: unknown[] }[] }[];
    expect(many.find((condition) => condition.AND)?.AND).toHaveLength(2);
    expect((orderTextConditions('awa') as { AND?: unknown }[]).some((condition) => condition.AND)).toBe(false);
    expect((productTextConditions('duo jaune') as { AND?: unknown[] }[]).find((condition) => condition.AND)?.AND).toHaveLength(2);
  });

  it('les identifiants trouvés sans accent s’ajoutent, sans rien remplacer', () => {
    const conditions = orderTextConditions('kone', { customerIds: ['c1'], orderIds: ['o1'] });
    expect(conditions).toContainEqual({ id: { in: ['o1'] } });
    expect(conditions).toContainEqual({ customerId: { in: ['c1'] } });
    expect(conditions.length).toBe(orderTextConditions('kone', NO_FOLDED).length + 2);
    expect(customerSearchWhere('', NO_FOLDED)).toEqual({});
  });

  it('un produit se cherche par nom, adresse, référence interne, catégorie, option, et description (couleur)', () => {
    const text = json(productTextConditions('jaune'));
    for (const field of ['name', 'slug', 'sku', 'label', 'description']) expect(text).toContain(`"${field}"`);
    expect(json(productTextConditions('ja'))).not.toContain('description');
  });
});

describe('recherche sans accent (SQL)', () => {
  it('chaque lettre accentuée a son équivalent : les deux listes ont la même longueur', () => {
    expect([...ACCENTED_LETTERS]).toHaveLength([...PLAIN_LETTERS].length);
    expect(ACCENTED_LETTERS).toContain('é');
    expect(ACCENTED_LETTERS).toContain('É');
    expect(PLAIN_LETTERS[ACCENTED_LETTERS.indexOf('é')]).toBe('e');
  });

  it('les caractères spéciaux de LIKE sont neutralisés', () => {
    expect(likePattern('kone')).toBe('%kone%');
    expect(likePattern('100%_\\')).toBe('%100\\%\\_\\\\%');
  });

  it('une requête par table, un test par mot, toutes les valeurs passées en paramètres', () => {
    const customers = buildCustomerFoldedQuery(['kone', 'awa']);
    expect(customers.sql).toContain('FROM "Customer"');
    expect(customers.sql.match(/LIKE/g)).toHaveLength(2);
    expect(customers.sql).not.toContain('kone');
    expect(customers.values).toContain('%kone%');
    const orders = buildOrderFoldedQuery(['cocody']);
    expect(orders.sql).toContain('FROM "Order"');
    expect(orders.sql).toContain('"shippingCity"');
    expect(orders.values).toContain('%cocody%');
  });
});
