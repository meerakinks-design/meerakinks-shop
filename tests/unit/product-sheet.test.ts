import { describe, expect, it } from 'vitest';
import { PRECAUTION_COLUMNS, parseSheet, parseUsageSteps, precautionFlags, splitEmails, splitLine } from '@/lib/shop/product-sheet';

describe('lecture de la fiche dans les champs de l’admin', () => {
  it('reconnaît les libellés, avec ou sans accent, majuscule ou précision entre parenthèses', () => {
    const sheet = parseSheet([
      'Sous-titre : Shampoing ambunu & shikakai',
      'contenance : 250 ml',
      'TYPE : Shampoing',
      'Bienfaits : Nettoyant et démêlant',
      'Gamme : Jaune · lavage et pousse',
      'Ingredients (INCI) : Aqua, Decyl Glucoside, Xanthan Gum.',
      'Conservation : PAO : 12 mois après ouverture.',
      'Fabrication : Made in Côte d’Ivoire · meerakinks@gmail.com',
    ], null);
    expect(sheet).toMatchObject({
      kind: 'Shampoing ambunu & shikakai', size: '250 ml', type: 'Shampoing', benefits: 'Nettoyant et démêlant', gamme: 'jaune',
      inci: ['Aqua', 'Decyl Glucoside', 'Xanthan Gum'], shelfLife: 'PAO : 12 mois après ouverture.', madeIn: 'Made in Côte d’Ivoire · meerakinks@gmail.com',
    });
    expect(sheet.extras).toEqual([]);
  });

  it('coupe les précautions en phrases et la composition en ingrédients', () => {
    const sheet = parseSheet(['Précautions : Usage externe. Ne pas avaler. Éviter le contact avec les yeux.', 'Composition : Aqua, Glycerin'], null);
    expect(sheet.precautions).toEqual(['Usage externe.', 'Ne pas avaler.', 'Éviter le contact avec les yeux.']);
    expect(sheet.inci).toEqual(['Aqua', 'Glycerin']);
  });

  it('garde telles quelles les lignes sans libellé reconnu (produit ajouté depuis l’admin)', () => {
    const sheet = parseSheet(['Matière : coton bio', 'Lavable en machine', 'Contenance : 1 pièce'], null);
    expect(sheet.extras).toEqual(['Matière : coton bio', 'Lavable en machine']);
    expect(sheet.size).toBe('1 pièce');
  });

  it('ne plante pas sur une fiche vide', () => {
    expect(parseSheet([], null)).toMatchObject({ kind: null, size: null, precautions: [], inci: [], usage: [], extras: [] });
  });

  it('lit la couleur du dossier, ou rien si elle est inconnue', () => {
    expect(parseSheet(['Gamme : Marron · nutrition'], null).gamme).toBe('marron');
    expect(parseSheet(['Gamme : Orange'], null).gamme).toBe('orange');
    expect(parseSheet(['Gamme : Violet · autre'], null).gamme).toBeNull();
  });

  it('lit une offre : besoin, contenu et sous-titre', () => {
    const sheet = parseSheet(['Sous-titre : SLIK + Brume', 'Besoin : Hydratation', 'Contenu : SLIK (250 ml) + Brume (200 ml)', 'Couleurs : jaune, orange et marron'], null);
    expect(sheet).toMatchObject({ kind: 'SLIK + Brume', need: 'Hydratation', contents: 'SLIK (250 ml) + Brume (200 ml)' });
    expect(sheet.extras).toEqual([]);
  });

  describe('mode d’utilisation', () => {
    it('une étape par ligne, sans numéro ni puce', () => {
      expect(parseUsageSteps('Appliquer sur cheveux mouillés.\nRincer à l’eau.')).toEqual(['Appliquer sur cheveux mouillés.', 'Rincer à l’eau.']);
      expect(parseUsageSteps('1. Agiter\n2) Vaporiser\n- Démêler\n• Ne pas rincer')).toEqual(['Agiter', 'Vaporiser', 'Démêler', 'Ne pas rincer']);
    });
    it('comprend « 1. … 2. … » écrit sur une seule ligne', () => {
      expect(parseUsageSteps('1. Appliquer quelques gouttes. 2. Masser 2 à 5 minutes. 3. Ne pas rincer.')).toEqual(['Appliquer quelques gouttes.', 'Masser 2 à 5 minutes.', 'Ne pas rincer.']);
    });
    it('ne coupe pas une étape qui contient un chiffre suivi d’un « à »', () => {
      expect(parseUsageSteps('Laisser poser 10 à 20 minutes.')).toEqual(['Laisser poser 10 à 20 minutes.']);
    });
    it('rend une liste vide sans texte', () => {
      expect(parseUsageSteps(null)).toEqual([]);
      expect(parseUsageSteps('  \n ')).toEqual([]);
    });
  });

  it('retrouve la matrice des précautions à partir du texte', () => {
    expect(precautionFlags(['Usage externe.', 'Ne pas avaler.', 'Faire un test sur le poignet avant la première utilisation.', 'Conserver à l’abri de la chaleur et de la lumière.'])).toEqual({ wristTest: true, doNotSwallow: true, heatShelter: true, lightShelter: true });
    expect(precautionFlags(['Usage externe.'])).toEqual({ wristTest: false, doNotSwallow: false, heatShelter: false, lightShelter: false });
    expect(PRECAUTION_COLUMNS).toHaveLength(4);
  });

  it('isole les adresses e-mail pour en faire des liens', () => {
    expect(splitEmails('Made in Côte d’Ivoire · meerakinks@gmail.com')).toEqual(['Made in Côte d’Ivoire · ', 'meerakinks@gmail.com', '']);
    expect(splitEmails('sans adresse')).toEqual(['sans adresse']);
  });

  it('découpe « Libellé : valeur » au premier deux-points seulement', () => {
    expect(splitLine('Conservation : PAO : 12 mois')).toEqual(['Conservation', 'PAO : 12 mois']);
    expect(splitLine('pas de libellé')).toBeNull();
  });
});
