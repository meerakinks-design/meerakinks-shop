import { describe, expect, it } from 'vitest';
import { foldText, rawTokens, searchTokens } from '@/lib/search-text';
import { SEED_ROWS } from '@/lib/shop/catalogue';
import { searchProducts, type SearchableProduct } from '@/lib/shop/product-search';

const CATEGORY: Record<string, string> = { produits: 'Nos soins', duos: 'Nos duos', 'gamme-complete': 'La gamme complète' };
const catalogue: SearchableProduct[] = SEED_ROWS.map((row) => ({
  slug: row.slug,
  name: row.name,
  description: row.description,
  characteristics: row.characteristics,
  usageAdvice: row.usageAdvice,
  categoryName: CATEGORY[row.categorySlug] ?? null,
  price: row.price,
  salePrice: row.salePrice,
  stock: null,
  image: null,
}));
const names = (query: string) => searchProducts(catalogue, query).hits.map((hit) => hit.name);

describe('lecture du texte tapé', () => {
  it('plie les accents, les majuscules et la ponctuation', () => {
    expect(foldText('  Meëra   KINKS ')).toBe('meera kinks');
    expect(foldText("L'Église d'Abobo-Té")).toBe('l eglise d abobo te');
    expect(foldText('Cœur')).toBe('coeur');
  });

  it('découpe en mots sans doublon, bornés', () => {
    expect(searchTokens('Duo duo JAUNE')).toEqual(['duo', 'jaune']);
    expect(searchTokens('a b c d e f g h')).toHaveLength(6);
    expect(rawTokens('Koné  Awa kone')).toEqual(['Koné', 'Awa', 'kone']);
  });
});

describe('recherche de produits de la boutique (même moteur que la loupe)', () => {
  it('un nom entier ou un début de nom : le produit est le premier', () => {
    expect(names('mousse kinky')[0]).toBe('Mousse Kinky');
    expect(names('MOUSSE')[0]).toBe('Mousse Kinky');
    expect(names('elix')[0]).toBe('Elixir Wunter');
  });

  it('une seule lettre cherche dans les noms : elle ne ramène pas tout le catalogue', () => {
    const result = names('m');
    expect(result).toContain('Mousse Kinky');
    expect(result).not.toContain('Elixir Wunter');
  });

  it('la couleur trouve les produits de la gamme : jaune, orange, marron, même incomplète', () => {
    expect(names('jaune')).toEqual(expect.arrayContaining(['Duo jaune', 'Mousse Kinky', 'Elixir Wunter']));
    expect(names('Orange')).toEqual(expect.arrayContaining(['Duo orange', 'SLIK', 'Brume']));
    expect(names('marron')).toContain('Duo marron');
    expect(names('oran')[0]).toBe('Duo orange');
    // Un produit d'une autre couleur ne remonte pas devant ceux de la couleur cherchée.
    expect(names('jaune').slice(0, 3)).not.toContain('Brume');
  });

  it('le besoin (hydratation, nutrition, lavage) trouve la couleur correspondante', () => {
    expect(names('hydratation')).toContain('Brume');
    expect(names('lavage')).toContain('Mousse Kinky');
  });

  it('chaque mot doit se retrouver : « duo jaune » ne ramène pas les duos orange', () => {
    const result = names('duo jaune');
    expect(result[0]).toBe('Duo jaune');
    expect(result).not.toContain('Duo orange');
  });

  it('rien ne correspond : liste vide et total 0 ; texte vide : rien', () => {
    expect(searchProducts(catalogue, 'xyzxyz')).toEqual({ query: 'xyzxyz', total: 0, hits: [] });
    expect(searchProducts(catalogue, '   ')).toEqual({ query: '', total: 0, hits: [] });
  });

  it('une fiche rendue porte de quoi l’ouvrir et l’afficher (identifiant, prix, couleur)', () => {
    const hit = searchProducts(catalogue, 'mousse kinky').hits[0]!;
    expect(hit).toMatchObject({ slug: 'mousse-kinky', name: 'Mousse Kinky', gamme: { key: 'jaune', label: 'Jaune', need: 'lavage et pousse' }, soldOut: false });
    expect(typeof hit.price).toBe('number');
  });

  it('la liste est bornée mais le total est exact ; un stock à zéro est marqué épuisé', () => {
    const result = searchProducts(catalogue, 'duo', 2);
    expect(result.hits).toHaveLength(2);
    expect(result.total).toBeGreaterThan(2);
    const soldOut = searchProducts([{ ...catalogue[0]!, stock: 0 }], catalogue[0]!.name);
    expect(soldOut.hits[0]?.soldOut).toBe(true);
  });

  it('les accents ne comptent pas (produit accentué, texte sans accent)', () => {
    const accented: SearchableProduct = { ...catalogue[0]!, slug: 'creme-meera', name: 'Crème Meëra', description: '', characteristics: [], categoryName: null };
    expect(searchProducts([accented], 'creme').total).toBe(1);
    expect(searchProducts([accented], 'MEERA').total).toBe(1);
  });
});
