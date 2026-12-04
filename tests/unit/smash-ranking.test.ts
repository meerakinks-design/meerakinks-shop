import { describe, expect, it } from 'vitest';
import { RANK_DATE_ORDER, aheadOfWhere, beatsRecord, compareRank, type RankKey } from '@/lib/smash/ranking';
import { ordinal, spoken } from '@/lib/smash/format';

const at = (iso: string) => new Date(`2026-12-0${iso}:00Z`);
const player = (id: string, bestSeconds: number, bestScore: number, bestAt: Date): RankKey => ({ id, bestSeconds, bestScore, bestAt });

describe('classement : durée tenue, puis score, puis date', () => {
  it('la durée tenue passe avant tout, même contre un meilleur score', () => {
    const long = player('a', 90, 100, at('1T10:00'));
    const rich = player('b', 80, 5_000, at('1T10:00'));
    expect([rich, long].sort(compareRank).map((entry) => entry.id)).toEqual(['a', 'b']);
  });

  it('à durée égale, le meilleur score passe devant', () => {
    const low = player('a', 60, 300, at('1T10:00'));
    const high = player('b', 60, 450, at('2T10:00'));
    expect([low, high].sort(compareRank).map((entry) => entry.id)).toEqual(['b', 'a']);
  });

  it('à durée et score égaux, celui qui l’a réalisé en premier passe devant (battre un record, c’est le dépasser)', () => {
    expect(RANK_DATE_ORDER).toBe('asc');
    const early = player('b', 60, 300, at('1T10:00'));
    const late = player('a', 60, 300, at('2T10:00'));
    expect([late, early].sort(compareRank).map((entry) => entry.id)).toEqual(['b', 'a']);
  });

  it('en dernier recours l’identifiant : l’ordre est toujours total, jamais deux joueurs au même rang', () => {
    const same = at('1T10:00');
    expect([player('z', 60, 300, same), player('a', 60, 300, same)].sort(compareRank).map((entry) => entry.id)).toEqual(['a', 'z']);
    expect(compareRank(player('a', 60, 300, same), player('a', 60, 300, same))).toBe(0);
  });

  it('une égalité ne remplace pas le record (la date reste la première) ; un meilleur score à durée égale le remplace', () => {
    const record = { bestSeconds: 60, bestScore: 300 };
    expect(beatsRecord({ seconds: 60, score: 300 }, record)).toBe(false);
    expect(beatsRecord({ seconds: 60, score: 310 }, record)).toBe(true);
    expect(beatsRecord({ seconds: 61, score: 10 }, record)).toBe(true);
    expect(beatsRecord({ seconds: 59, score: 9_999 }, record)).toBe(false);
  });

  it('la condition « classés devant moi » décrit le même ordre que le tri', () => {
    const me = player('m', 60, 300, at('2T10:00'));
    const where = aheadOfWhere(me);
    expect(where.hidden).toBe(false);
    expect(where.bestAt).toEqual({ not: null });
    expect(where.OR).toHaveLength(4);
    expect(where.OR[0]).toEqual({ bestSeconds: { gt: 60 } });
    expect(where.OR[2]).toEqual({ bestSeconds: 60, bestScore: 300, bestAt: { lt: me.bestAt } });
    expect(where.OR[3]).toEqual({ bestSeconds: 60, bestScore: 300, bestAt: me.bestAt, id: { lt: 'm' } });
  });
});

describe('affichage des durées et des rangs', () => {
  it.each([[0, '0 s'], [7, '7 s'], [59, '59 s'], [60, '1 min'], [72, '1 min 12 s'], [125, '2 min 5 s'], [-3, '0 s'], [47.9, '47 s']])('%s s → « %s »', (seconds, text) => {
    expect(spoken(seconds)).toBe(text);
  });

  it('« 1er » puis « 2e », « 3e »…', () => {
    expect([1, 2, 3, 11, 21].map(ordinal)).toEqual(['1er', '2e', '3e', '11e', '21e']);
  });
});
