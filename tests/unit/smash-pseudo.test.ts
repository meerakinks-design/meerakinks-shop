import { describe, expect, it } from 'vitest';
import { SMASH_PSEUDO } from '@/lib/constants/smash-board';
import { PSEUDO_MESSAGES, checkPseudo, pseudoKey } from '@/lib/smash/pseudo';
import { pseudoInputSchema } from '@/lib/validation/smash.schema';

const problemOf = (input: unknown) => {
  const check = checkPseudo(input);
  return check.ok ? null : check.problem;
};

describe('pseudo du classement : ce qui est accepté', () => {
  it.each([
    'Aïcha', 'Koffi', 'Fatou2024', 'Maëlle-Rose', 'Éloïse', 'Zoé 22', 'Aya_Kone', 'Lady K',
    // « problème de Scunthorpe » : des noms et des mots courants qui CONTIENNENT un mot refusé ne sont pas refusés
    'Nigeria', 'Nigel', 'Cassandra', 'Pascal', 'Constance', 'Monique', 'Chateau', 'Computes', 'Heroine', 'Cone', 'Violette', 'Alexandre',
    // proches d'un nom réservé mais différents
    'Mera', 'MeeraFan', 'Kinky',
  ])('accepte « %s »', (pseudo) => {
    const check = checkPseudo(pseudo);
    expect(check.ok).toBe(true);
  });

  it('range les espaces, normalise la forme (NFKC) et garde les accents à l’affichage', () => {
    const check = checkPseudo('  Maëlle   Rose ');
    expect(check).toMatchObject({ ok: true, pseudo: 'Maëlle Rose' });
    expect(checkPseudo('ａｙａ')).toMatchObject({ ok: true, pseudo: 'aya' }); // caractères pleine largeur
  });
});

describe('pseudo du classement : ce qui est refusé, avec le bon motif', () => {
  it.each([
    [null, 'EMPTY'], [42, 'EMPTY'], [{}, 'EMPTY'], ['', 'EMPTY'], ['   ', 'EMPTY'],
    ['ab', 'TOO_SHORT'],
    ['A'.repeat(SMASH_PSEUDO.maxLength + 1), 'TOO_LONG'],
    ['Aya!', 'CHARACTERS'], ['😀😀😀', 'CHARACTERS'], ['Аня', 'CHARACTERS'] /* cyrillique */, ['a@b.ci', 'CHARACTERS'],
    ['-Aya', 'SEPARATORS'], ['Aya-', 'SEPARATORS'], ['Aya--Zo', 'SEPARATORS'], ['Aya _Zo', 'SEPARATORS'],
    ['12345', 'LETTERS'], ['A12', 'LETTERS'],
    ['Aya0102030405', 'DIGITS'], // un numéro de téléphone n'a pas sa place dans un pseudo
  ] as const)('« %s » → %s', (input, problem) => {
    expect(problemOf(input)).toBe(problem);
  });

  it.each(['Connard', 'xXconnardXx', 'c0nnard', 'Connnnard', 'Con', 'Gros con', 'Sale_pute', 'FUCK', 'N1gger', 'Hitler', 'pedophile'])(
    'refuse « %s » (mot interdit, même déguisé)',
    (pseudo) => {
      expect(problemOf(pseudo)).toBe('FORBIDDEN');
    },
  );

  it.each(['Admin', '4dm1n', 'Meera', 'Meëra', 'MEE_RA', 'M33ra', 'Support', 'Staff', 'Akatech', 'Modérateur', 'OfficielMeera', 'Cosmetic Smash', 'Joueur'])(
    'refuse « %s » (nom réservé : usurpation de la boutique ou de l’équipe)',
    (pseudo) => {
      expect(problemOf(pseudo)).toBe('RESERVED');
    },
  );

  it('chaque motif a un message en français, sans point d’exclamation ni jargon', () => {
    for (const message of Object.values(PSEUDO_MESSAGES)) {
      expect(message.length).toBeGreaterThan(10);
      expect(message).not.toMatch(/!|TODO|\{|\}|undefined/);
    }
    expect(PSEUDO_MESSAGES.TOO_SHORT).toContain(String(SMASH_PSEUDO.minLength));
    expect(PSEUDO_MESSAGES.TOO_LONG).toContain(String(SMASH_PSEUDO.maxLength));
    expect(PSEUDO_MESSAGES.DIGITS).toContain(String(SMASH_PSEUDO.maxDigits));
  });
});

describe('clé d’un pseudo (détection des doublons)', () => {
  it('« Meëra », « MEE_RA » et « m33ra » sont le même pseudo', () => {
    expect(new Set(['Meëra', 'MEE_RA', 'm33ra', 'meera', 'Mee-ra'].map(pseudoKey))).toEqual(new Set(['meera']));
  });

  it('deux pseudos différents gardent deux clés différentes', () => {
    expect(pseudoKey('Aïcha')).toBe('aicha');
    expect(pseudoKey('Aicha2')).not.toBe(pseudoKey('Aicha'));
    expect(pseudoKey('Mera')).not.toBe(pseudoKey('Meera'));
  });

  it('un pseudo accepté renvoie sa clé', () => {
    expect(checkPseudo('Maëlle-Rose')).toMatchObject({ ok: true, key: 'maellerose' });
  });
});

describe('schéma du pseudo (serveur)', () => {
  it('renvoie le pseudo rangé et sa clé', () => {
    expect(pseudoInputSchema.parse({ pseudo: '  Koffi  ' })).toEqual({ pseudo: 'Koffi', key: 'koffi' });
  });

  it('refuse avec le message du motif, sur le champ « pseudo »', () => {
    const result = pseudoInputSchema.safeParse({ pseudo: 'Connard' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(PSEUDO_MESSAGES.FORBIDDEN);
      expect(result.error.issues[0]?.path).toEqual(['pseudo']);
    }
    expect(pseudoInputSchema.safeParse({}).success).toBe(false);
    expect(pseudoInputSchema.safeParse({ pseudo: 'x'.repeat(5000) }).success).toBe(false);
  });
});
