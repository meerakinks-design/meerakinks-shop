import { SMASH_PSEUDO } from '@/lib/constants/smash-board';
import { FORBIDDEN_CONTAINED, FORBIDDEN_SPELLED, FORBIDDEN_WHOLE, RESERVED_CONTAINED, RESERVED_WHOLE } from './pseudo-words';

// Règles du pseudo du classement : fonctions PURES, utilisées par le navigateur (retour immédiat) ET par le serveur (qui fait foi).
// 🟡 Les messages sont des propositions à valider avec la cliente.

export type PseudoProblem = 'EMPTY' | 'TOO_SHORT' | 'TOO_LONG' | 'CHARACTERS' | 'SEPARATORS' | 'LETTERS' | 'DIGITS' | 'FORBIDDEN' | 'RESERVED';

export const PSEUDO_MESSAGES: Record<PseudoProblem, string> = {
  EMPTY: 'Choisissez un pseudo.',
  TOO_SHORT: `Votre pseudo est trop court (${SMASH_PSEUDO.minLength} caractères au moins).`,
  TOO_LONG: `Votre pseudo est trop long (${SMASH_PSEUDO.maxLength} caractères au plus).`,
  CHARACTERS: 'Utilisez seulement des lettres, des chiffres, des espaces, des tirets (-) ou des tirets bas (_).',
  SEPARATORS: 'Pas d’espace ni de tiret au début, à la fin, ni deux de suite.',
  LETTERS: `Votre pseudo doit contenir au moins ${SMASH_PSEUDO.minLetters} lettres.`,
  DIGITS: `Pas plus de ${SMASH_PSEUDO.maxDigits} chiffres : un numéro de téléphone n’a pas sa place dans un pseudo.`,
  FORBIDDEN: 'Ce pseudo n’est pas accepté. Choisissez-en un autre.',
  RESERVED: 'Ce pseudo est réservé. Choisissez-en un autre.',
};

/** Message du serveur quand le pseudo est valide mais déjà utilisé (la vérification d'unicité se fait en base). */
export const PSEUDO_TAKEN_MESSAGE = 'Ce pseudo est déjà pris. Essayez-en un autre.';

export type PseudoCheck = { ok: true; pseudo: string; key: string } | { ok: false; problem: PseudoProblem; message: string };

const SEPARATORS = /[ _-]/;
const ALLOWED_CHARACTERS = /^[\p{Script=Latin}0-9 _-]+$/u;
const SHAPE = /^[\p{Script=Latin}0-9]+(?:[ _-][\p{Script=Latin}0-9]+)*$/u;

/** Chiffres souvent utilisés à la place de lettres (« 4dm1n ») : ils comptent comme ces lettres pour les doublons et les mots refusés. */
const LOOKALIKES: Readonly<Record<string, string>> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' };

const fail = (problem: PseudoProblem): PseudoCheck => ({ ok: false, problem, message: PSEUDO_MESSAGES[problem] });

/** Lettres répétées réduites à une seule (« connnard » → « conard »). */
const collapse = (value: string) => value.replace(/(.)\1+/gu, '$1');

/**
 * Clé d'un pseudo : ce qui sert à reconnaître un doublon. Sans accent ni majuscule ni séparateur, chiffres-lettres convertis :
 * « Meëra », « meera », « MEE_RA » et « m33ra » donnent la même clé.
 */
export function pseudoKey(pseudo: string): string {
  return pseudo
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .replace(/ß/g, 'ss')
    .replace(/đ/g, 'd')
    .replace(/ł/g, 'l')
    .replace(/[ _-]/g, '')
    .replace(/[013457]/g, (digit) => LOOKALIKES[digit] ?? digit);
}

/** Deux façons de comparer : les mots refusés réduisent les lettres répétées (« connnard »), les noms réservés non (« Mera » n'est pas « Meera »). */
type Normalize = (value: string) => string;
const squash: Normalize = (word) => collapse(pseudoKey(word));
const containedForbidden = FORBIDDEN_CONTAINED.map(squash);
const wholeForbidden = new Set(FORBIDDEN_WHOLE.map(squash));
const spelledForbidden = FORBIDDEN_SPELLED.map(pseudoKey);
const containedReserved = RESERVED_CONTAINED.map(pseudoKey);
const wholeReserved = new Set(RESERVED_WHOLE.map(pseudoKey));

/** Le pseudo entier, ou l'un de ses mots (séparés par un espace, un tiret ou un tiret bas), ressemble-t-il à un mot de la liste ? */
function matches(pseudo: string, contained: readonly string[], whole: ReadonlySet<string>, normalize: Normalize): boolean {
  const normalized = normalize(pseudo);
  if (contained.some((word) => normalized.includes(word))) return true;
  if (whole.has(normalized)) return true;
  return pseudo.split(SEPARATORS).some((part) => whole.has(normalize(part)));
}

/** Vérifie un pseudo saisi et renvoie sa forme à afficher et sa clé. Ne lève jamais : toute valeur étrangère est un « problème ». */
export function checkPseudo(input: unknown): PseudoCheck {
  if (typeof input !== 'string') return fail('EMPTY');
  const pseudo = input.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (pseudo === '') return fail('EMPTY');
  const length = [...pseudo].length;
  if (length < SMASH_PSEUDO.minLength) return fail('TOO_SHORT');
  if (length > SMASH_PSEUDO.maxLength) return fail('TOO_LONG');
  if (!ALLOWED_CHARACTERS.test(pseudo)) return fail('CHARACTERS');
  if (!SHAPE.test(pseudo)) return fail('SEPARATORS');
  const letters = pseudo.match(/\p{L}/gu)?.length ?? 0;
  const digits = pseudo.match(/[0-9]/g)?.length ?? 0;
  if (letters < SMASH_PSEUDO.minLetters) return fail('LETTERS');
  if (digits > SMASH_PSEUDO.maxDigits) return fail('DIGITS');
  const key = pseudoKey(pseudo);
  if (spelledForbidden.some((word) => key.includes(word)) || matches(pseudo, containedForbidden, wholeForbidden, squash)) return fail('FORBIDDEN');
  if (matches(pseudo, containedReserved, wholeReserved, pseudoKey)) return fail('RESERVED');
  return { ok: true, pseudo, key };
}
