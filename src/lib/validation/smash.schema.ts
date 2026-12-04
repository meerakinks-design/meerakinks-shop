import { z } from 'zod';
import { SMASH_SESSION } from '@/lib/constants/smash-board';
import { PSEUDO_MESSAGES, checkPseudo } from '@/lib/smash/pseudo';

// Le MÊME contrôle de pseudo sert au navigateur (retour immédiat) et au serveur (qui fait foi) : voir lib/smash/pseudo.ts.

const pseudoField = z
  .string({ required_error: PSEUDO_MESSAGES.EMPTY, invalid_type_error: PSEUDO_MESSAGES.EMPTY })
  .max(200, PSEUDO_MESSAGES.TOO_LONG)
  .transform((value, context) => {
    const check = checkPseudo(value);
    if (!check.ok) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: check.message });
      return z.NEVER;
    }
    return check;
  });

export const pseudoInputSchema = z.object({ pseudo: pseudoField }).transform(({ pseudo }) => ({ pseudo: pseudo.pseudo, key: pseudo.key }));
export type PseudoInput = z.output<typeof pseudoInputSchema>;

const count = (max: number) => z.number({ required_error: 'Valeur manquante.', invalid_type_error: 'Valeur invalide.' }).int('Valeur invalide.').min(0, 'Valeur invalide.').max(max, 'Valeur invalide.');

/** Résultat de fin de partie. Les valeurs sont des ENTIERS : le navigateur arrondit la durée à la milliseconde avant l'envoi. */
export const scoreInputSchema = z.object({
  sessionId: z.string({ required_error: 'Partie inconnue.' }).regex(/^[a-z0-9]{10,40}$/, 'Partie inconnue.'),
  durationMs: count(SMASH_SESSION.maxDurationMs),
  score: count(100_000),
  smashed: count(100_000),
  trapsHit: count(100_000),
  bestStreak: count(100_000),
});
export type ScoreInput = z.output<typeof scoreInputSchema>;

/** Modération (back-office) : masquer un joueur du classement, ou l'y remettre. */
export const playerModerationSchema = z.object({ hidden: z.boolean({ required_error: 'Choix manquant.', invalid_type_error: 'Choix invalide.' }) });
export type PlayerModerationInput = z.output<typeof playerModerationSchema>;
