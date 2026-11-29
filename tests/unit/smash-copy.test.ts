import { describe, expect, it } from 'vitest';
import { LANDING } from '@/content/landing';
import { SMASH } from '@/lib/smash/engine';

const text = LANDING.smash;
const seconds = (ms: number) => ms / 1000;

describe('mode « durer » : les textes disent les vraies règles du jeu', () => {
  it('les règles annoncent le chronomètre de départ, le gain par pot et la perte du piège, tels que réglés dans le moteur', () => {
    expect(text.rules).toContain(`${seconds(SMASH.startTimeMs)} s`);
    expect(text.rules).toContain(`rend ${seconds(SMASH.bonusMs)}`);
    expect(text.rules).toContain(`retire ${seconds(SMASH.trapPenaltyMs)}`);
    expect(text.hint).toContain(`+${seconds(SMASH.bonusMs)} s`);
    expect(text.hint).toContain(`−${seconds(SMASH.trapPenaltyMs)} s`);
    expect(text.liveTrap).toContain(`moins ${seconds(SMASH.trapPenaltyMs)} secondes`);
  });

  it('les textes validés (v1.0) du jeu n’ont pas bougé', () => {
    expect(text.title).toBe('Une petite pause beauté ?');
    expect(text.play).toBe('Jouer');
    expect(text.over).toBe('Bien joué ! Envie de refaire une partie ?');
    expect(text.replay).toBe('Rejouer');
  });

  it('les libellés ajoutés par le mode « durer » existent, sans variable {…} (la landing n’en accepte qu’une liste fermée)', () => {
    for (const key of ['rules', 'duration', 'level', 'held', 'best', 'liveTrap', 'liveLevel'] as const) {
      expect(text[key].trim().length, key).toBeGreaterThan(2);
      expect(text[key], key).not.toMatch(/[{}]/);
    }
  });
});
