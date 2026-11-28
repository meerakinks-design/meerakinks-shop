import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Page Analytics responsive : les classements ne vivent plus dans la grille de 4 colonnes des tuiles (libellés écrasés à la verticale),
// les cartes Parcours d'achat / Derniers visiteurs prennent toute la largeur, et le tableau devient une pile de fiches sur téléphone.
const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');
const css = read('src/styles/admin.css');
const page = read('src/app/admin/(protege)/analytics/page.tsx');

describe('analytics : mise en page adaptative', () => {
  it('range les classements dans une grille qui se cale sur la largeur (pas dans la grille des tuiles)', () => {
    expect(page).toContain('<div className="rank-grid">');
    expect(css).toMatch(/\.rank-grid \{[^}]*repeat\(auto-fit, minmax\(min\(100%, 19rem\), 1fr\)\)/);
    const ranking = page.slice(page.indexOf('<div className="rank-grid">'), page.indexOf('</div>', page.indexOf('<div className="rank-grid">')));
    expect(ranking).toContain('<Ranking title="Provenance"');
    expect(ranking).toContain('<Ranking title="Boutons les plus touchés"');
  });

  it('les libellés ne se coupent plus lettre par lettre', () => {
    expect(css).not.toMatch(/\.rank-label \{[^}]*overflow-wrap: anywhere/);
    expect(css).toMatch(/\.rank-label \{[^}]*overflow-wrap: break-word/);
  });

  it('les cartes Parcours d’achat et Derniers visiteurs sont en pleine largeur', () => {
    expect(page).toContain('className="card card-wide stack" aria-label="Parcours d’achat"');
    expect(page).toContain('className="card card-wide stack" aria-label="Derniers visiteurs"');
    expect(css).toMatch(/main > \.card\.card-wide \{ max-width: none;/);
  });

  it('le tableau des visiteurs devient une pile de fiches sous 48 rem : chaque cellule porte son titre', () => {
    expect(css).toContain('@media (max-width: 47.9375rem)');
    expect(css).toContain('content: attr(data-label)');
    for (const label of ['Dernière activité', 'Zone', 'Provenance', 'Appareil', 'Durée', 'Actions']) expect(page).toContain(`data-label="${label}"`);
  });
});
