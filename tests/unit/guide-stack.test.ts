import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Section « guide » (Vos cheveux ont des besoins) : les cartes se posent les unes sur les autres au défilement, sur téléphone ET sur ordinateur (y compris dans une fenêtre peu haute).
const read = (file: string) => readFileSync(path.join(process.cwd(), 'src/styles', file), 'utf8');
const ui = read('ui.css');
const stage = read('stage.css');

describe('guide : cartes qui se chevauchent sur tous les écrans', () => {
  const block = ui.slice(ui.indexOf('.why-steps { gap: clamp('), ui.indexOf('.why-steps { gap: clamp(') + 400);

  it('l’empilement (position: sticky) n’est réservé ni aux petits écrans ni aux utilisateurs sans « réduire les animations »', () => {
    const open = ui.lastIndexOf('@media', ui.indexOf('.why-steps { gap: clamp('));
    const condition = ui.slice(open, ui.indexOf('{', open));
    // Un portable zoomé à 150 % ne mesure que ~500 px de haut : le seuil de hauteur reste bas, et une fenêtre large garde l'empilement.
    expect(condition).toContain('(min-height: 440px)');
    expect(condition).toContain('(min-width: 1000px)');
    expect(condition).not.toMatch(/max-width|max-height|prefers-reduced-motion/);
    expect(block).toContain('.why-step { position: sticky; top: calc(var(--why-top) + var(--i, 0) * var(--why-tab)); }');
  });

  it('sur ordinateur, les cartes restent en colonne centrée (mêmes cartes que sur téléphone)', () => {
    expect(stage).toContain('#pourquoi-nous .why-steps { max-width: 46rem; margin-inline: auto; }');
    expect(ui).toContain('@media (min-width: 900px) { .why-steps { --why-top: 6.25rem; } }');
  });
});
