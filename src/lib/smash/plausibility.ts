import { SMASH_SESSION } from '@/lib/constants/smash-board';
import { SMASH } from './engine';

// Contrôle de PLAUSIBILITÉ d'un résultat de partie (côté serveur). Le jeu tourne dans le navigateur : un joueur expérimenté peut envoyer
// ce qu'il veut. On ne peut donc pas PROUVER qu'un résultat est authentique ; on refuse ce que le jeu ne peut pas produire, ce qui enlève
// les triches grossières (durée de 3 heures, score de 99 999 en 10 s…). Un tricheur patient et soigneux peut encore passer : c'est la limite
// connue du jeu côté navigateur, d'où le bouton « Masquer » du back-office.
//
// Toutes les bornes sont DÉDUITES des réglages du moteur (`SMASH`) : si on change le jeu, ce contrôle suit. Un test fait jouer des centaines
// de parties au vrai moteur (joueur très habile compris) et vérifie qu'aucune ne dépasse ces bornes.

/** Ce que le navigateur envoie à la fin d'une partie. */
export interface SmashResultInput {
  /** Durée de la partie, en millisecondes de jeu (hors pauses). */
  durationMs: number;
  score: number;
  /** Pots (hors piège) tranchés. */
  smashed: number;
  /** Fois où le bocal piège a été tranché. */
  trapsHit: number;
  /** Plus longue série de la partie. */
  bestStreak: number;
}

export type PlausibilityReason = 'FORMAT' | 'TOO_SHORT' | 'TOO_LONG' | 'CLOCK' | 'BUDGET' | 'RATE' | 'SCORE' | 'STREAK';
export type PlausibilityVerdict = { ok: true } | { ok: false; reason: PlausibilityReason };

const POINTS = Object.values(SMASH.sizes).map((size) => size.points);
/** Un pot rapporte au moins / au plus autant. */
export const MIN_POINTS_PER_POT = Math.min(...POINTS);
export const MAX_POINTS_PER_POT = Math.max(...POINTS);
/** Écart le plus court entre deux lancers : le délai le plus court du jeu (SMASH.spawnEndMs), réduit de 25 % par la variation aléatoire. */
export const MIN_SPAWN_GAP_MS = SMASH.spawnEndMs * 0.75;
/** Dernier pas de temps : le moteur avance par pas de 50 ms au plus, une partie peut donc finir quelques ms après son dernier gain. */
const STEP_SLACK_MS = SMASH.maxStepMs + 10;
const MAX_COUNT = 100_000;
/** Plus grand entier que la colonne `durationMs` (INTEGER) accepte : au-delà, c'est un format impossible, pas une partie « trop longue ». */
const MAX_INT32 = 2_147_483_647;

/** Nombre maximal de lancers (donc de pots, pièges compris) pendant une partie de `durationMs` : le premier à 0,3 s, puis un tous les 0,4875 s au mieux. */
export function maxSpawns(durationMs: number): number {
  return 1 + Math.floor(Math.max(0, durationMs + 1 - SMASH.firstSpawnMs) / MIN_SPAWN_GAP_MS);
}

/**
 * Durée maximale pour un nombre de pots et de pièges. On part avec 4 s, chaque pot en rend 2 ; chaque piège en retire 4, SAUF le dernier : un
 * piège qui termine la partie arrête le jeu avant que le temps retiré n'ait servi. Le plafond du chronomètre (12 s) ne peut que raccourcir.
 */
export function maxDurationFor(smashed: number, trapsHit: number): number {
  return SMASH.startTimeMs + SMASH.bonusMs * smashed - SMASH.trapPenaltyMs * Math.max(0, trapsHit - 1) + STEP_SLACK_MS;
}

/**
 * @param wallClockMs temps réellement écoulé depuis le départ de la partie ENREGISTRÉ par le serveur : la durée de jeu ne peut pas le dépasser
 *   (les pauses ne comptent pas dans la durée, mais comptent dans l'horloge).
 */
export function checkPlausible(result: SmashResultInput, wallClockMs: number): PlausibilityVerdict {
  const { durationMs, score, smashed, trapsHit, bestStreak } = result;
  const isCount = (value: number, max: number) => Number.isInteger(value) && value >= 0 && value <= max;
  if (!isCount(durationMs, MAX_INT32) || ![score, smashed, trapsHit, bestStreak].every((value) => isCount(value, MAX_COUNT))) return { ok: false, reason: 'FORMAT' };
  // La partie la plus courte possible dure les 4 s du départ (le premier piège n'apparaît pas avant 8 s).
  if (durationMs < SMASH.startTimeMs - 1) return { ok: false, reason: 'TOO_SHORT' };
  if (durationMs > SMASH_SESSION.maxDurationMs) return { ok: false, reason: 'TOO_LONG' };
  if (durationMs > wallClockMs + SMASH_SESSION.clockToleranceMs) return { ok: false, reason: 'CLOCK' };
  if (durationMs > maxDurationFor(smashed, trapsHit)) return { ok: false, reason: 'BUDGET' };
  if (smashed + trapsHit > maxSpawns(durationMs)) return { ok: false, reason: 'RATE' };
  if (score < MIN_POINTS_PER_POT * smashed || score > MAX_POINTS_PER_POT * smashed) return { ok: false, reason: 'SCORE' };
  if (bestStreak > smashed || (smashed > 0 && bestStreak < 1)) return { ok: false, reason: 'STREAK' };
  return { ok: true };
}
