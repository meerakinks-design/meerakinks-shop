import { describe, expect, it } from 'vitest';
import { creditSplit, DONUT_LEVEL_COLORS, DONUT_NEUTRAL_COLOR, DONUT_TRACK_COLOR, emailSplit, gaugeModel, levelLegend, RING_RADII, ringArcs, shareText, type SplitInput } from '@/lib/monitoring/donut';

const measured = (overrides: Partial<Parameters<typeof gaugeModel>[0]> = {}) =>
  gaugeModel({ label: 'Taille de la base', unit: 'bytes', used: 4.12e8, limit: 1e9, percent: 41.2, level: 'NORMAL', stale: false, ...overrides } as Parameters<typeof gaugeModel>[0]);

describe('gaugeModel', () => {
  it('une mesure normale : anneau rempli à la valeur, couleur du niveau, pourcentage au centre', () => {
    const model = measured();
    expect(model.state).toBe('measured');
    expect(model.fill).toBeCloseTo(41.2);
    expect(model.percent).toBe(41);
    expect(model.center).toBe('41 %');
    expect(model.color).toBe(DONUT_LEVEL_COLORS.NORMAL);
    expect(model.level).toBe('NORMAL');
    expect(model.segments.map((segment) => segment.key)).toEqual(['used', 'rest']);
    expect(model.segments[1]?.color).toBe(DONUT_TRACK_COLOR);
    expect(model.segments.reduce((sum, segment) => sum + segment.value, 0)).toBeCloseTo(100);
    expect(model.summary).toContain('41 % de la limite');
    expect(model.summary).toContain('niveau Normal');
  });

  it('99,9 % s’affiche 99 % (arrondi vers le bas) mais l’anneau est presque plein', () => {
    const model = measured({ percent: 99.9, level: 'CRITICAL' });
    expect(model.center).toBe('99 %');
    expect(model.fill).toBeCloseTo(99.9);
    expect(model.color).toBe(DONUT_LEVEL_COLORS.CRITICAL);
  });

  it('au-delà de la limite : l’anneau est plein (jamais plus de 100) et le vrai pourcentage reste écrit', () => {
    const model = measured({ percent: 180, level: 'LIMIT' });
    expect(model.fill).toBe(100);
    expect(model.center).toBe('180 %');
    expect(model.segments[1]?.value).toBe(0);
  });

  it('une toute petite consommation reste visible (au moins 1 % de l’anneau) sans changer le chiffre', () => {
    const model = measured({ percent: 0.2, used: 2e6 });
    expect(model.fill).toBe(1);
    expect(model.center).toBe('0 %');
  });

  it('zéro consommation : anneau vide, 0 %', () => {
    const model = measured({ percent: 0, used: 0 });
    expect(model.fill).toBe(0);
    expect(model.center).toBe('0 %');
  });

  it('une mesure ancienne est neutre : ni couleur de niveau, ni niveau', () => {
    const model = measured({ stale: true, level: null });
    expect(model.state).toBe('stale');
    expect(model.level).toBeNull();
    expect(model.color).toBe(DONUT_NEUTRAL_COLOR);
    expect(model.summary).toContain('mesure ancienne');
  });

  it('une mesure absente : anneau vide, « — » au centre, limite connue', () => {
    const model = gaugeModel({ label: 'Requêtes CDN', unit: 'count', missing: true, limit: 1_000_000 });
    expect(model.state).toBe('missing');
    expect(model.fill).toBe(0);
    expect(model.percent).toBeNull();
    expect(model.center).toBe('—');
    expect(model.used).toBeNull();
    expect(model.summary).toBe('Requêtes CDN : pas encore de mesure.');
    expect(model.segments).toHaveLength(1);
  });

  it('un pourcentage nul sur une mesure reçue sans pourcentage est traité comme absent', () => {
    const model = gaugeModel({ label: 'X', unit: 'count', used: 3, limit: null, percent: null, level: null, stale: false });
    expect(model.state).toBe('missing');
  });
});

describe('levelLegend', () => {
  it('liste les cinq niveaux, du plus bas au plus haut, avec leur seuil et leur couleur', () => {
    const legend = levelLegend();
    expect(legend.map((item) => item.level)).toEqual(['NORMAL', 'ATTENTION', 'WARNING', 'CRITICAL', 'LIMIT']);
    expect(legend.map((item) => item.from)).toEqual([0, 70, 85, 95, 100]);
    expect(legend.map((item) => item.color)).toEqual(Object.values(DONUT_LEVEL_COLORS));
    expect(new Set(legend.map((item) => item.color)).size).toBe(5);
  });
});

describe('shareText', () => {
  it('arrondit vers le bas, et dit « < 1 % » tant qu’il reste une trace', () => {
    expect(shareText(33.9)).toBe('33 %');
    expect(shareText(0.4)).toBe('< 1 %');
    expect(shareText(0)).toBe('0 %');
    expect(shareText(100)).toBe('100 %');
    expect(shareText(Number.NaN)).toBe('0 %');
  });
});

const entry = (metric: string, used: number, extra: Partial<SplitInput> = {}): SplitInput => ({ metric, unit: 'count', used, ...extra });

describe('creditSplit', () => {
  const inputs = [entry('storage_bytes', 2.4e9), entry('bandwidth_bytes', 1.2e9), entry('transformations', 600)];

  it('1 crédit = 1 Go de stockage = 1 Go de bande passante = 1 000 transformations', () => {
    const split = creditSplit(inputs);
    expect(split).not.toBeNull();
    const [storage, bandwidth, transformations] = split?.segments ?? [];
    expect(storage?.value).toBeCloseTo(2.4);
    expect(bandwidth?.value).toBeCloseTo(1.2);
    expect(transformations?.value).toBeCloseTo(0.6);
    expect(split?.centerValue).toBe('≈ 4,2');
    expect(split?.centerLabel).toBe('crédits');
    expect(Math.round((split?.segments.reduce((sum, segment) => sum + segment.share, 0) ?? 0) * 1000) / 1000).toBe(100);
    expect(storage?.shown).toBe('≈ 2,4 crédits');
    expect(transformations?.shown).toBe('≈ 0,6 crédit');
    expect(split?.summary).toContain('Stockage 57 %');
  });

  it('pas de répartition si une mesure manque, est ancienne, ou si tout est à zéro', () => {
    expect(creditSplit(inputs.slice(0, 2))).toBeNull();
    expect(creditSplit([...inputs.slice(0, 2), { metric: 'transformations', unit: 'count', missing: true }])).toBeNull();
    expect(creditSplit([inputs[0] as SplitInput, entry('bandwidth_bytes', 1e9, { stale: true }), inputs[2] as SplitInput])).toBeNull();
    expect(creditSplit([entry('storage_bytes', 0), entry('bandwidth_bytes', 0), entry('transformations', 0)])).toBeNull();
  });

  it('ignore les valeurs négatives ou non numériques', () => {
    expect(creditSplit([entry('storage_bytes', Number.NaN), entry('bandwidth_bytes', 1e9), entry('transformations', 1)])).toBeNull();
    const split = creditSplit([entry('storage_bytes', -5), entry('bandwidth_bytes', 1e9), entry('transformations', 0)]);
    expect(split?.segments[0]?.value).toBe(0);
  });
});

describe('emailSplit', () => {
  it('taux de réussite arrondi vers le bas : jamais 100 % tant qu’un e-mail est abandonné', () => {
    const split = emailSplit([entry('emails_month', 1999), entry('emails_failed_month', 1)]);
    expect(split?.centerValue).toBe('99 %');
    expect(split?.centerLabel).toBe('réussite');
    expect(split?.segments.map((segment) => segment.key)).toEqual(['sent', 'failed']);
    expect(split?.segments[1]?.shown).toBe('1 e-mail');
    expect(split?.segments[0]?.shown).toBe('1\u202f999 e-mails');
    expect(split?.segments[1]?.share).toBeCloseTo(0.05);
  });

  it('aucun abandon : 100 % de réussite', () => {
    const split = emailSplit([entry('emails_month', 40), entry('emails_failed_month', 0)]);
    expect(split?.centerValue).toBe('100 %');
    expect(split?.segments[1]?.share).toBe(0);
  });

  it('pas de répartition sans envoi, ou si une des deux mesures manque ou est ancienne', () => {
    expect(emailSplit([entry('emails_month', 0), entry('emails_failed_month', 0)])).toBeNull();
    expect(emailSplit([entry('emails_month', 10)])).toBeNull();
    expect(emailSplit([entry('emails_month', 10), entry('emails_failed_month', 1, { stale: true })])).toBeNull();
    expect(emailSplit([entry('emails_month', 10), { metric: 'emails_failed_month', unit: 'count', missing: true }])).toBeNull();
  });
});

describe('ringArcs (anneau statique du HTML serveur)', () => {
  it('une jauge : l’arc utilisé part du haut, le reste suit, sans espace', () => {
    const { arcs, radius, width } = ringArcs(measured({ percent: 25, used: 2.5e8 }).segments, 'gauge');
    expect(radius).toBe(69.6);
    expect(width).toBe(17.6);
    expect(arcs.map((arc) => arc.key)).toEqual(['used', 'rest']);
    expect(arcs[0]).toMatchObject({ dasharray: '25 75', dashoffset: 0 });
    expect(arcs[1]).toMatchObject({ dasharray: '75 25', dashoffset: -25 });
  });

  it('même géométrie que l’anneau Recharts (76 % et 98 % du rayon pour une jauge, 68 % et 98 % pour une répartition)', () => {
    expect(RING_RADII.gauge).toEqual({ inner: 80 * 0.76, outer: 80 * 0.98 });
    expect(RING_RADII.split.inner).toBeCloseTo(80 * 0.68);
    expect(RING_RADII.split.outer).toBeCloseTo(80 * 0.98);
  });

  it('un anneau plein (100 %) n’a qu’un arc, sans part « reste »', () => {
    const { arcs } = ringArcs(measured({ percent: 180, level: 'LIMIT' }).segments, 'gauge');
    expect(arcs).toHaveLength(1);
    expect(arcs[0]?.dasharray).toBe('100 0');
  });

  it('un anneau vide (0 %) n’a que la part « reste »', () => {
    const { arcs } = ringArcs(measured({ percent: 0, used: 0 }).segments, 'gauge');
    expect(arcs.map((arc) => arc.key)).toEqual(['rest']);
  });

  it('une répartition laisse un espace de 2° entre les parts, réparti de chaque côté', () => {
    const split = emailSplit([entry('emails_month', 50), entry('emails_failed_month', 50)]);
    const { arcs } = ringArcs(split?.segments ?? [], 'split');
    const gap = (2 / 360) * 100;
    expect(arcs).toHaveLength(2);
    expect(Number(arcs[0]?.dasharray.split(' ')[0])).toBeCloseTo(50 - gap, 2);
    expect(arcs[0]?.dashoffset).toBeCloseTo(-gap / 2, 2);
    expect(arcs[1]?.dashoffset).toBeCloseTo(-(50 + gap / 2), 2);
  });

  it('une répartition à une seule part non nulle n’a pas d’espace', () => {
    const split = emailSplit([entry('emails_month', 40), entry('emails_failed_month', 0)]);
    const { arcs } = ringArcs(split?.segments ?? [], 'split');
    expect(arcs).toHaveLength(1);
    expect(arcs[0]?.dasharray).toBe('100 0');
  });

  it('aucune donnée : aucun arc', () => {
    expect(ringArcs([], 'gauge').arcs).toEqual([]);
    expect(ringArcs([{ key: 'x', value: 0, color: '#000' }], 'gauge').arcs).toEqual([]);
  });

  it('les nombres sont arrondis (pas de trigonométrie, donc identiques sur le serveur et dans le navigateur)', () => {
    const { arcs } = ringArcs([{ key: 'a', value: 1, color: '#000' }, { key: 'b', value: 2, color: '#111' }], 'gauge');
    expect(arcs[0]?.dasharray).toBe('33.333 66.667');
    expect(arcs[1]?.dashoffset).toBe(-33.333);
  });
});
