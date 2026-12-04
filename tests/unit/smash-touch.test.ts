import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (relative: string) => readFileSync(path.resolve(__dirname, '../..', relative), 'utf8');
// Sans les commentaires : on teste ce que le navigateur exécute, pas ce que la documentation en dit.
const css = read('src/styles/smash.css').replace(/\/\*[\s\S]*?\*\//g, '');
const game = read('src/lib/smash/game.ts').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Les règles de `smash.css` qui posent `touch-action`, avec leur sélecteur. */
const touchRules = [...css.matchAll(/([^{}]+)\{[^{}]*touch-action:\s*([a-z-]+)[^{}]*\}/g)].map((match) => ({ selector: (match[1] as string).trim().replace(/\s+/g, ' '), value: match[2] as string }));

describe('le plateau est épinglé pendant la partie, la page reste libre', () => {
  it('hors partie, un geste vertical sur le plateau fait défiler la page (pan-y)', () => {
    expect(touchRules.find((rule) => rule.selector === '.smash-stage canvas')?.value).toBe('pan-y');
  });

  it('pendant la partie, le plateau seul ne défile plus sous le doigt (none)', () => {
    expect(touchRules.find((rule) => rule.selector === ".smash[data-smash='running'] .smash-stage canvas")?.value).toBe('none');
  });

  it('rien d’autre n’est verrouillé : un seul `touch-action: none`, jamais sur la carte, la section ou la page', () => {
    const locks = touchRules.filter((rule) => rule.value === 'none');
    expect(locks).toHaveLength(1);
    expect(locks[0]?.selector.endsWith('canvas')).toBe(true);
    expect(css).not.toMatch(/overflow:\s*hidden[^}]*\}\s*body|body[^{]*\{[^}]*overflow:\s*hidden/);
  });

  it('le code ne verrouille pas la page : pas de preventDefault sur les gestes (seulement sur Espace et Entrée), pas de touchmove, pas de verrou sur body', () => {
    expect(game.match(/preventDefault/g) ?? []).toHaveLength(1);
    expect(game).toMatch(/onKeyDown[\s\S]*?event\.preventDefault\(\)/);
    expect(game).not.toMatch(/touchmove|touchstart|wheel/);
    expect(game).not.toMatch(/document\.(body|documentElement)\.style|classList\.add\(['"]no-scroll/);
  });
});
