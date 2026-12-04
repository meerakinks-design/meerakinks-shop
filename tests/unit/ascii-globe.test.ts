import { describe, expect, it } from 'vitest';
import {
  ABIDJAN,
  DESTINATIONS,
  GLOBE_COLS,
  GLOBE_REST_LON,
  GLOBE_ROWS,
  globeToHtml,
  globeToText,
  greatCircle,
  landAt,
  project,
  renderGlobe,
} from '@/lib/shop/ascii-globe';

// Le globe ASCII est une fonction pure : on le vérifie sans navigateur.
const countKind = (cells: ReturnType<typeof renderGlobe>, kind: string) => cells.flat().filter((cell) => cell.kind === kind).length;

describe('carte des terres (Natural Earth 110 m, grille de 2°)', () => {
  it('reconnaît les grands repères : Afrique, Europe, Amérique du Nord, Australie, Antarctique… et les océans', () => {
    expect(landAt(5.36, -4.03)).toBeGreaterThanOrEqual(0.5); // Abidjan
    expect(landAt(0, 20)).toBeGreaterThanOrEqual(0.5); // Congo
    expect(landAt(48.86, 2.35)).toBeGreaterThanOrEqual(0.5); // Paris
    expect(landAt(40, -100)).toBeGreaterThanOrEqual(0.5); // États-Unis
    expect(landAt(-25, 134)).toBeGreaterThanOrEqual(0.5); // Australie
    expect(landAt(-85, 0)).toBeGreaterThanOrEqual(0.5); // Antarctique
    expect(landAt(0, -30)).toBeLessThan(0.5); // Atlantique
    expect(landAt(0, -150)).toBeLessThan(0.5); // Pacifique
    expect(landAt(-40, 80)).toBeLessThan(0.5); // océan Indien
  });

  it('boucle sur la longitude (±180°) et reste borné aux pôles', () => {
    expect(landAt(0, -180)).toBeCloseTo(landAt(0, 180), 5);
    expect(() => landAt(90, 0)).not.toThrow();
    expect(() => landAt(-90, 0)).not.toThrow();
  });
});

describe('projection et itinéraires', () => {
  it('le méridien central, à l’équateur, est au centre de l’image et tourné vers la visiteuse', () => {
    const p = project({ lat: 0, lon: 10 }, 10, 0);
    expect(p.x).toBeCloseTo(0, 6);
    expect(p.y).toBeCloseTo(0, 6);
    expect(p.z).toBeCloseTo(1, 6);
  });

  it('le côté opposé du globe est caché (z < 0) et la projection reste sur la sphère', () => {
    expect(project({ lat: 0, lon: 190 }, 10, 16).z).toBeLessThan(0);
    const p = project({ lat: 37, lon: -62 }, 12, 16);
    expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(1, 6);
  });

  it('un arc de grand cercle part d’Abidjan et arrive à destination', () => {
    for (const destination of DESTINATIONS) {
      const start = greatCircle(ABIDJAN, destination, 0);
      const end = greatCircle(ABIDJAN, destination, 1);
      expect(start.lat).toBeCloseTo(ABIDJAN.lat, 6);
      expect(start.lon).toBeCloseTo(ABIDJAN.lon, 6);
      expect(end.lat).toBeCloseTo(destination.lat, 6);
      expect(end.lon).toBeCloseTo(destination.lon, 6);
    }
    expect(greatCircle(ABIDJAN, ABIDJAN, 0.5)).toEqual(ABIDJAN);
  });
});

describe('rendu du globe', () => {
  const cells = renderGlobe();
  const text = globeToText(cells);

  it('44 colonnes × 22 lignes (une case est deux fois plus haute que large : la sphère est ronde)', () => {
    expect(GLOBE_COLS).toBe(2 * GLOBE_ROWS);
    expect(cells).toHaveLength(GLOBE_ROWS);
    expect(cells.every((line) => line.length === GLOBE_COLS)).toBe(true);
    expect(text.split('\n')).toHaveLength(GLOBE_ROWS);
  });

  it('une vraie sphère : cases vides hors du disque, pleines au centre, symétrie du contour', () => {
    expect(cells[0]![0]!.kind).toBe('void');
    expect(cells[GLOBE_ROWS - 1]![GLOBE_COLS - 1]!.kind).toBe('void');
    expect(cells[Math.floor(GLOBE_ROWS / 2)]![Math.floor(GLOBE_COLS / 2)]!.kind).not.toBe('void');
    const inside = cells.flat().filter((cell) => cell.kind !== 'void').length;
    // aire d'un disque de rayon 1 dans un carré de côté 2 : π/4 ≈ 78,5 %
    expect(inside / (GLOBE_COLS * GLOBE_ROWS)).toBeGreaterThan(0.74);
    expect(inside / (GLOBE_COLS * GLOBE_ROWS)).toBeLessThan(0.83);
  });

  it('montre de la terre ET de la mer, avec des caractères différents', () => {
    expect(countKind(cells, 'land')).toBeGreaterThan(80);
    expect(countKind(cells, 'sea')).toBeGreaterThan(80);
    const seaChars = new Set(cells.flat().filter((c) => c.kind === 'sea').map((c) => c.ch));
    const landChars = new Set(cells.flat().filter((c) => c.kind === 'land').map((c) => c.ch));
    for (const ch of seaChars) expect(landChars.has(ch)).toBe(false);
  });

  it('image fixe (rendu serveur) : Abidjan marqué, les deux itinéraires tracés et leurs arrivées marquées', () => {
    expect(countKind(cells, 'pin')).toBe(1);
    expect(countKind(cells, 'dest')).toBe(2);
    expect(countKind(cells, 'route')).toBeGreaterThan(20);
    expect(GLOBE_REST_LON).toBe(-22);
  });

  it('itinéraires non commencés : seul Abidjan est marqué ; à mi-chemin, pas encore d’arrivée', () => {
    const start = renderGlobe({ routeProgress: 0 });
    expect(countKind(start, 'route')).toBe(0);
    expect(countKind(start, 'dest')).toBe(0);
    expect(countKind(start, 'pin')).toBe(1);
    const half = renderGlobe({ routeProgress: 0.5 });
    expect(countKind(half, 'dest')).toBe(0);
    expect(countKind(half, 'route')).toBeGreaterThan(5);
    expect(countKind(half, 'route')).toBeLessThan(countKind(cells, 'route'));
  });

  it('la rotation change l’image ; deux rendus identiques donnent le même texte (fonction pure)', () => {
    expect(globeToText(renderGlobe({ lon: 20 }))).not.toBe(text);
    expect(globeToText(renderGlobe({ lon: -22 }))).toBe(text);
    expect(globeToText(renderGlobe())).toBe(text);
  });

  it('Abidjan disparaît quand il passe derrière le globe', () => {
    expect(countKind(renderGlobe({ lon: 160 }), 'pin')).toBe(0);
  });

  it('face à l’Afrique, la terre occupe bien plus de cases que face au Pacifique', () => {
    expect(countKind(renderGlobe({ lon: 20 }), 'land')).toBeGreaterThan(countKind(renderGlobe({ lon: -160 }), 'land'));
  });

  it('valeurs hors bornes : aucune erreur (progression bornée à 0–1, longitude quelconque)', () => {
    expect(() => renderGlobe({ lon: 1e6, routeProgress: 7 })).not.toThrow();
    expect(() => renderGlobe({ lon: -1e6, routeProgress: -3 })).not.toThrow();
    expect(countKind(renderGlobe({ routeProgress: 7 }), 'dest')).toBe(countKind(cells, 'dest'));
  });
});

describe('HTML du globe', () => {
  const html = globeToHtml(renderGlobe(), 1);

  it('regroupe les caractères voisins de même nature dans un <span> (mer, terre, itinéraire, arrivée, départ)', () => {
    expect(html).toContain('<span class="g-s">');
    expect(html).toContain('<span class="g-l">');
    expect(html).toContain('<span class="g-r">');
    expect(html).toContain('<span class="g-d">O</span>');
    expect(html).toContain('<span class="g-p g-p1">@</span>');
  });

  it('une ligne par rangée, aucun caractère qui aurait un sens en HTML, tout le texte est conservé', () => {
    expect(html.split('\n')).toHaveLength(GLOBE_ROWS);
    expect(html.replace(/<[^>]*>/g, '')).toBe(globeToText(renderGlobe()));
    expect(globeToText(renderGlobe())).not.toMatch(/[<>&"]/);
  });

  it('la pulsation d’Abidjan alterne trois teintes', () => {
    for (const phase of [0, 1, 2, 3]) expect(globeToHtml(renderGlobe(), phase)).toContain(`g-p g-p${phase % 3}`);
  });
});
