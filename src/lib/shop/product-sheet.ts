// Lecture de la « fiche » d'un produit à partir des champs du back-office (onglet Produits) : aucun champ de base de données en plus.
//
//  - « Caractéristiques » (une par ligne) : « Libellé : valeur ». Libellés reconnus : Sous-titre, Contenance, Type, Bienfaits, Gamme,
//    Précautions, Ingrédients (INCI), Conservation, Fabrication, Besoin, Contenu, Couleurs. Une ligne sans libellé reconnu reste telle quelle.
//  - « Mode d'utilisation » : une étape par ligne (la numérotation « 1. » éventuelle est retirée).
// La vendeuse modifie donc tout depuis l'admin ; la fiche publique et la vitrine lisent ces mêmes champs. Fonctions pures, sans base ni serveur.

import { GAMME_KEYS, type GammeKey } from '@/content/catalogue';

export interface ProductSheet {
  /** Sous-titre de l'étiquette (« Shampoing ambunu & shikakai »). */
  kind: string | null;
  size: string | null;
  type: string | null;
  benefits: string | null;
  /** Couleur du dossier (jaune, orange, marron), lue dans « Gamme : Jaune · lavage et pousse ». */
  gamme: GammeKey | null;
  /** Besoin d'une offre (« Lavage & pousse »). */
  need: string | null;
  /** Contenu d'une offre, en clair (« Mousse Kinky (300 ml) + Elixir Wunter (50 ml) »). */
  contents: string | null;
  precautions: string[];
  inci: string[];
  shelfLife: string | null;
  madeIn: string | null;
  usage: string[];
  /** Lignes dont le libellé n'est pas reconnu (ou sans libellé) : affichées telles quelles. */
  extras: string[];
}

type Field = 'kind' | 'size' | 'type' | 'benefits' | 'gamme' | 'need' | 'contents' | 'precautions' | 'inci' | 'shelfLife' | 'madeIn' | 'colors';

const LABELS: Readonly<Record<string, Field>> = {
  'sous-titre': 'kind',
  soustitre: 'kind',
  contenance: 'size',
  type: 'type',
  bienfaits: 'benefits',
  gamme: 'gamme',
  besoin: 'need',
  contenu: 'contents',
  precautions: 'precautions',
  precaution: 'precautions',
  ingredients: 'inci',
  inci: 'inci',
  composition: 'inci',
  conservation: 'shelfLife',
  fabrication: 'madeIn',
  couleurs: 'colors',
};

/** Minuscules, sans accent ni précision entre parenthèses : « Ingrédients (INCI) » et « ingredients » désignent le même libellé. */
const normalizeLabel = (label: string): string =>
  label
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\(.*?\)/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** « Contenance : 250 ml » → ['Contenance', '250 ml'] ; null si la ligne n'a pas la forme « Libellé : valeur ». */
export function splitLine(line: string): [label: string, value: string] | null {
  const match = /^([^:]{1,40}?)\s*:\s*(.+)$/.exec(line.trim());
  return match ? [match[1]!.trim(), match[2]!.trim()] : null;
}

const sentences = (value: string): string[] => value.split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
const list = (value: string): string[] => value.replace(/\.\s*$/, '').split(',').map((part) => part.trim()).filter(Boolean);

/** Étapes du mode d'utilisation : une par ligne ; « 1. … 2. … » sur une seule ligne est aussi compris ; numéros et puces retirés. */
export function parseUsageSteps(text: string | null | undefined): string[] {
  if (!text) return [];
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const first = lines[0];
  const steps = lines.length === 1 && first && /(^|\s)2[.)]\s/.test(first) ? first.split(/\s+(?=\d+[.)]\s)/) : lines;
  return steps.map((step) => step.replace(/^(?:\d+[.)]|[-•*])\s*/, '').trim()).filter(Boolean);
}

const gammeOf = (value: string): GammeKey | null => {
  const first = normalizeLabel(value.split(/[·,;\-–]/)[0] ?? value);
  return GAME_BY_NAME.get(first) ?? null;
};
const GAME_BY_NAME: ReadonlyMap<string, GammeKey> = new Map(GAMME_KEYS.map((key) => [key, key]));

export function parseSheet(characteristics: readonly string[], usageAdvice: string | null | undefined): ProductSheet {
  const sheet: ProductSheet = {
    kind: null, size: null, type: null, benefits: null, gamme: null, need: null, contents: null,
    precautions: [], inci: [], shelfLife: null, madeIn: null, usage: parseUsageSteps(usageAdvice), extras: [],
  };
  for (const line of characteristics) {
    const parts = splitLine(line);
    const field = parts ? LABELS[normalizeLabel(parts[0])] : undefined;
    if (!parts || !field) {
      sheet.extras.push(line.trim());
      continue;
    }
    const value = parts[1];
    switch (field) {
      case 'kind': sheet.kind = value; break;
      case 'size': sheet.size = value; break;
      case 'type': sheet.type = value; break;
      case 'benefits': sheet.benefits = value; break;
      case 'gamme': sheet.gamme = gammeOf(value); break;
      case 'need': sheet.need = value; break;
      case 'contents': sheet.contents = value; break;
      case 'precautions': sheet.precautions = sentences(value); break;
      case 'inci': sheet.inci = list(value); break;
      case 'shelfLife': sheet.shelfLife = value; break;
      case 'madeIn': sheet.madeIn = value; break;
      case 'colors': break; // sert la lecture humaine dans l'admin ; la fiche n'en a pas besoin
    }
  }
  return sheet;
}

// ---------------------------------------------------------------------------
// Précautions : la matrice du dossier (« Précautions selon nos produits »)
// ---------------------------------------------------------------------------

export interface PrecautionFlags {
  wristTest: boolean;
  doNotSwallow: boolean;
  heatShelter: boolean;
  lightShelter: boolean;
}

export const PRECAUTION_COLUMNS: ReadonlyArray<{ key: keyof PrecautionFlags; label: string }> = [
  { key: 'wristTest', label: 'Test au poignet' },
  { key: 'doNotSwallow', label: 'Ne pas avaler' },
  { key: 'heatShelter', label: 'Abri de la chaleur' },
  { key: 'lightShelter', label: 'Abri de la lumière' },
];

export function precautionFlags(precautions: readonly string[]): PrecautionFlags {
  const text = precautions.join(' ');
  return {
    wristTest: /test sur le poignet/i.test(text),
    doNotSwallow: /ne pas avaler/i.test(text),
    heatShelter: /abri de la chaleur/i.test(text),
    lightShelter: /lumière/i.test(text),
  };
}

/** Coupe un texte autour de ses adresses e-mail : [texte, e-mail, texte…] (les e-mails aux positions impaires), pour en faire des liens. */
export function splitEmails(value: string): string[] {
  return value.split(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/);
}
