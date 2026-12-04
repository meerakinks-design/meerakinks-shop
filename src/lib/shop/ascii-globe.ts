// Globe terrestre en ASCII (section « guide », carte « Livraison ») : fonctions PURES, sans navigateur ni horloge, donc testables
// et rendables côté serveur. Le composant (TrustStats) ne fait que choisir le méridien central, l'avancement des itinéraires et la
// pulsation, puis afficher le texte rendu ici.
//
// Les continents viennent d'une VRAIE carte : Natural Earth 1:110 m (domaine public, paquet `world-atlas`), rastérisée une fois en grille
// équirectangulaire de 2° (180 × 90 bits, écrite en hexadécimal ci-dessous, ≈ 4 Ko). Chaque case de caractère du globe retrouve sa
// latitude et sa longitude (sphère de rayon 1, légèrement inclinée), puis lit la grille : terre ou mer.
//
// Une case de caractère est deux fois plus haute que large : la grille fait donc 2 fois plus de colonnes que de lignes pour que
// la sphère reste ronde.

export const GLOBE_COLS = 44;
export const GLOBE_ROWS = 22;

export type GlobeKind = 'void' | 'sea' | 'land' | 'route' | 'dest' | 'pin';

export interface GlobeCell {
  ch: string;
  kind: GlobeKind;
}

export interface GeoPoint {
  lat: number;
  lon: number;
}

/** Point de départ de toutes les livraisons. */
export const ABIDJAN: GeoPoint = { lat: 5.36, lon: -4.03 };
/** Deux destinations internationales (stylisées : ce n'est pas la liste exhaustive des pays livrés). */
export const DESTINATIONS: readonly GeoPoint[] = [
  { lat: 48.86, lon: 2.35 }, // Paris
  { lat: 40.71, lon: -74.01 }, // New York
];

/** Inclinaison de l'axe (degrés) : le pôle nord penche vers la visiteuse, on voit un peu plus l'hémisphère nord. */
export const GLOBE_TILT_DEG = 16;
/** Méridien central de l'image fixe (rendu serveur, mouvement réduit) : l'Atlantique, Abidjan, Paris et New York sont visibles. */
export const GLOBE_REST_LON = -22;

const RAD = Math.PI / 180;

// ---------------------------------------------------------------------------------------------------------------
// Carte des terres : 180 colonnes (2° de longitude, de −180° à +180°) × 90 lignes (2° de latitude, de +90° à −90°), 4 bits par caractère.
// ---------------------------------------------------------------------------------------------------------------
const MASK_W = 180;
const MASK_H = 90;
const MASK_HEX: readonly string[] = [
  '000000000000000000000000000000000000000000000', '000000000000000000000000000000000000000000000', '000000000000000000000000000000000000000000000',
  '0000000000007f800ffe0000000000000000000000000', '000000000017ff3fffffe000000000000040000000000', '00000000061df0ffffff0000f8000000003c000000000',
  '000000030027c3ffffff8000200000000006000000000', '0000000038afc007ffff00000000030007ffc001d8000', '0000000e88b7b003fffe000000000c003ffffec000000',
  '80180009fc33fc00fffa00000380041dffffffeffc801', '00fffbfe725d8f00fff800001ff000edfffffffffffdf', 'e0ffffffffff87c1ff8000007ffebffdfffffffffffff',
  '31fffffffffd1f80fc01e000f9ebfffffffffffffffff', '00fffffffff8034078000003e7fffffffffffffffffff', '01fdffffffe01e0038000007e7ffffffffffffffff2f0',
  '007807ffffe01e4000000007e3ffffffffffffff82200', '001001fffff80fe000000182c7fffffffffffffe00f00', '0080007fffff9ff8000003820ffffffffffffffc00e00',
  '0000007fffff9ffc000006cfffffffffffffffffc0800', '0000003ffffffffc000000dfffffffffffffffff40000', '00000017ffffff460000007fffffffffffffffff40000',
  '0000000fffffffc10000007ffffffffffffffffe40000', '0000000fffffff600000007f7f97cffffffffffc00000', '0000000ffffffe00000007f19f03cffffffffff8c0000',
  '0000000ffffffc00000003c26f7fe7ffffffffe080000', '0000000ffffff000000007c02dffe7fffffff84080000', '00000007fffff0000000018740ffe7fffffffe6300000',
  '00000003fffff000000001fe022ffffffffffc4f00000', '00000001ffffc000000003ff000ffffffffffc1800000', '00000000ffff8000000007ffef7ffffffffffe0000000',
  '000000003fc04000000007ffffffdffffffffe0000000', '000000005f80400000001fffffefe7fffffffc0000000', '000000002f80000000001fffffe7f41ffffffc0000000',
  '000000000780c00000003ffffff7ff07fffff20000000', '000000000786100000007ffffffbfe07fcff000000000', '0000000003cc020000003ffffff9fe03f07e800000000',
  '0000000000fc000000003ffffff9f801e07f020000000', '00000000000f000000007ffffffde001c01f020000000', '000000000003000000003ffffffe8001c01f820000000',
  '0000000000010f0000003fffffff3000c013008000000', '000000000000aff000001fffffffe000a012000000000', '0000000000001ff800000fffffffe0002000008000000',
  '0000000000001fff00000687ffffc000002c180000000', '0000000000001fff80000001ffff80000014380000000', '0000000000003fff80000001ffff000000187a0000000',
  '0000000000003fffe0000003fffe0000000c781800000', '0000000000003ffffc000001fffc00000006762b80000', '0000000000007fffff000000fffc000000020101e0000',
  '0000000000003fffff800000fffc00000001c001f0800', '0000000000001fffff000000fffc000000000880d0200', '0000000000001ffffe0000007ffc00000000000000000',
  '0000000000000ffffe000000fffc20000000001c40000', '0000000000000ffffe000000fffc2000000000fc60040', '00000000000003fffc000000fff8e000000001fe60000',
  '00000000000001fffc000000fff0e000000001ffe0000', '00000000000001fffc0000007ff0c00000000ffff8080', '00000000000001fff00000007ff0c00000001ffff8000',
  '00000000000001ffc00000007fe0800000001ffffc000', '00000000000001ffc00000003fc0000000001ffffe000', '00000000000003ff800000003fc0000000001ffffe000',
  '00000000000003ff800000001f80000000000ffffe000', '00000000000003ff000000001f00000000000f07fc000', '00000000000003f8000000000000000000000801f8008',
  '00000000000007fc000000000000000000000000f8004', '00000000000007e000000000000000000000000000006', '00000000000007a00000000000000000000000003000c',
  '00000000000003c000000000000000000000000010018', '000000000000078000000000000000000000000000030', '000000000000078000000000000000000000000000000',
  '0000000000000f0000000000000000080000000000000', '0000000000000e0000000000000000000000000000000', '000000000000070000000000000000000000000000000',
  '000000000000030000000000000000000000000000000', '000000000000000000000000000000000000000000000', '000000000000000000000000000000000000000000000',
  '000000000000000000000000000000000000000000000', '000000000000000000000000000000000000000000000', '000000000000002000000000000000000000000000000',
  '00000000000000c00000000000001e00020ff9ffe0000', '00000000000000c0000000000013fff87fffffffff000', '00000000000003e00000001ffffffff3fffffffffffc0',
  '00000000038400f000001ffffffffffffffffffffffe0', '00000ffff4ffffc000007ffffffffffffffffffffff80', '0001ffffffffe000001ffffffffffffffffffffffff00',
  '004fffffffffe00070fffffffffffffffffffffffff00', '0000fffffffffe0080ffffffffffffffffffffffffc00', '0007fffffffffffffffffffffffffffffffffffffff80',
  'ff803ffffffffffffffffffffffffffffffffffffffff', 'fffffffffffffffffffffffffffffffffffffffffffff', 'fffffffffffffffffffffffffffffffffffffffffffff',];

/** Grille décodée une fois (0 = mer, 1 = terre). */
const LAND: Uint8Array = (() => {
  const cells = new Uint8Array(MASK_W * MASK_H);
  MASK_HEX.forEach((row, y) => {
    for (let x = 0; x < MASK_W; x += 1) {
      const nibble = parseInt(row.charAt(x >> 2), 16);
      cells[y * MASK_W + x] = (nibble >> (3 - (x & 3))) & 1;
    }
  });
  return cells;
})();

const wrap = (value: number, size: number): number => ((value % size) + size) % size;

/** Part de terre (0 à 1) autour d'un point : interpolation bilinéaire de la grille, pour des côtes lisses. */
export function landAt(lat: number, lon: number): number {
  const u = ((lon + 180) / 360) * MASK_W - 0.5;
  const v = Math.min(MASK_H - 1, Math.max(0, ((90 - lat) / 180) * MASK_H - 0.5));
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const fx = u - x0;
  const fy = v - y0;
  const x1 = wrap(x0 + 1, MASK_W);
  const xa = wrap(x0, MASK_W);
  const y1 = Math.min(MASK_H - 1, y0 + 1);
  const at = (x: number, y: number) => LAND[y * MASK_W + x] ?? 0;
  const top = at(xa, y0) * (1 - fx) + at(x1, y0) * fx;
  const bottom = at(xa, y1) * (1 - fx) + at(x1, y1) * fx;
  return top * (1 - fy) + bottom * fy;
}

/** Vecteur unitaire (x droite, y haut, z vers la visiteuse) d'un point du globe dont le méridien central est `lon0`. */
export function project(point: GeoPoint, lon0: number, tiltDeg: number = GLOBE_TILT_DEG): { x: number; y: number; z: number } {
  const lat = point.lat * RAD;
  const dLon = (point.lon - lon0) * RAD;
  const gx = Math.cos(lat) * Math.sin(dLon);
  const gy = Math.sin(lat);
  const gz = Math.cos(lat) * Math.cos(dLon);
  const t = tiltDeg * RAD;
  return { x: gx, y: gy * Math.cos(t) - gz * Math.sin(t), z: gy * Math.sin(t) + gz * Math.cos(t) };
}

/** Point à la fraction `t` (0 à 1) du plus court chemin entre deux points (arc de grand cercle). */
export function greatCircle(from: GeoPoint, to: GeoPoint, t: number): GeoPoint {
  const a = vector(from);
  const b = vector(to);
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const angle = Math.acos(dot);
  if (angle < 1e-9) return { ...from };
  const sin = Math.sin(angle);
  const wa = Math.sin((1 - t) * angle) / sin;
  const wb = Math.sin(t * angle) / sin;
  const x = wa * a[0] + wb * b[0];
  const y = wa * a[1] + wb * b[1];
  const z = wa * a[2] + wb * b[2];
  return { lat: Math.asin(Math.min(1, Math.max(-1, z))) / RAD, lon: Math.atan2(y, x) / RAD };
}

function vector(point: GeoPoint): [number, number, number] {
  const lat = point.lat * RAD;
  const lon = point.lon * RAD;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

// Lumière venue d'en haut à gauche, un peu de face. Le texte est foncé sur fond clair : plus une zone est dans l'ombre, plus elle est « encrée ».
const LIGHT = (() => {
  const v: [number, number, number] = [-0.5, 0.6, 0.65];
  const n = Math.hypot(...v);
  return v.map((c) => c / n) as [number, number, number];
})();
const SEA_RAMP = ['.', '.', ':', ':', '-'] as const;
const LAND_RAMP = ['+', '=', '#', '#', '%'] as const;
const ROUTE_STEPS = 90;

export interface GlobeOptions {
  /** Méridien central (degrés) : c'est ce qui fait tourner le globe. */
  lon?: number;
  /** Part des itinéraires déjà tracée (0 à 1). */
  routeProgress?: number;
  /** Phase de pulsation du point d'Abidjan (0, 1 ou 2). */
  pulse?: number;
}

const BLANK: GlobeCell = { ch: ' ', kind: 'void' };

/** Rend le globe : `GLOBE_ROWS` lignes de `GLOBE_COLS` cases. */
export function renderGlobe(options: GlobeOptions = {}): GlobeCell[][] {
  const lon0 = options.lon ?? GLOBE_REST_LON;
  const progress = Math.min(1, Math.max(0, options.routeProgress ?? 1));
  const t = GLOBE_TILT_DEG * RAD;
  const cosT = Math.cos(t);
  const sinT = Math.sin(t);

  const grid: GlobeCell[][] = [];
  for (let row = 0; row < GLOBE_ROWS; row += 1) {
    const y = 1 - ((row + 0.5) / GLOBE_ROWS) * 2;
    const line: GlobeCell[] = [];
    for (let col = 0; col < GLOBE_COLS; col += 1) {
      const x = ((col + 0.5) / GLOBE_COLS) * 2 - 1;
      const r2 = x * x + y * y;
      if (r2 > 1) {
        line.push(BLANK);
        continue;
      }
      const z = Math.sqrt(1 - r2);
      // Retour au repère du globe (inverse de l'inclinaison), puis latitude et longitude.
      const gy = y * cosT + z * sinT;
      const gz = -y * sinT + z * cosT;
      const lat = Math.asin(Math.min(1, Math.max(-1, gy))) / RAD;
      const lon = lon0 + Math.atan2(x, gz) / RAD;
      const isLand = landAt(lat, lon) >= 0.5;
      const lit = Math.max(0, x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2]);
      const ink = 1 - Math.min(1, 0.12 + 0.88 * lit); // 0 = éclairé, 1 = dans l'ombre
      const ramp = isLand ? LAND_RAMP : SEA_RAMP;
      const index = Math.min(ramp.length - 1, Math.floor(ink * ramp.length));
      line.push({ ch: ramp[index] as string, kind: isLand ? 'land' : 'sea' });
    }
    grid.push(line);
  }

  const put = (point: GeoPoint, cell: GlobeCell, minZ = 0.06): void => {
    const p = project(point, lon0);
    if (p.z < minZ) return; // face cachée
    const col = Math.floor(((p.x + 1) / 2) * GLOBE_COLS);
    const row = Math.floor(((1 - p.y) / 2) * GLOBE_ROWS);
    const line = grid[row];
    if (line && col >= 0 && col < GLOBE_COLS) line[col] = cell;
  };

  // Itinéraires : le tracé avance de 0 à `progress` depuis Abidjan ; l'arrivée n'est marquée que lorsque le tracé est complet.
  for (const destination of DESTINATIONS) {
    const steps = Math.round(ROUTE_STEPS * progress);
    for (let i = 1; i <= steps; i += 1) put(greatCircle(ABIDJAN, destination, i / ROUTE_STEPS), { ch: '*', kind: 'route' });
    if (progress >= 0.999) put(destination, { ch: 'O', kind: 'dest' });
  }
  put(ABIDJAN, { ch: '@', kind: 'pin' });
  return grid;
}

/** Texte brut du globe (une ligne par rangée). */
export const globeToText = (cells: readonly (readonly GlobeCell[])[]): string => cells.map((line) => line.map((cell) => cell.ch).join('')).join('\n');

const CLASS_OF: Record<GlobeKind, string> = { void: '', sea: 'g-s', land: 'g-l', route: 'g-r', dest: 'g-d', pin: 'g-p' };

/**
 * HTML du globe : les caractères voisins de même nature sont regroupés dans un <span> (classe g-s mer, g-l terre, g-r itinéraire,
 * g-d arrivée, g-p départ). Aucun caractère n'a de sens en HTML (ni <, ni >, ni &) : rien à échapper.
 */
export function globeToHtml(cells: readonly (readonly GlobeCell[])[], pulse = 0): string {
  return cells
    .map((line) => {
      let html = '';
      let index = 0;
      while (index < line.length) {
        const kind = (line[index] as GlobeCell).kind;
        let end = index;
        let text = '';
        while (end < line.length && (line[end] as GlobeCell).kind === kind) {
          text += (line[end] as GlobeCell).ch;
          end += 1;
        }
        const className = kind === 'pin' ? `g-p g-p${Math.abs(Math.round(pulse)) % 3}` : CLASS_OF[kind];
        html += className ? `<span class="${className}">${text}</span>` : text;
        index = end;
      }
      return html;
    })
    .join('\n');
}
