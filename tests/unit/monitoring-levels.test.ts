import { describe, expect, it } from 'vitest';
import { CLOUDINARY_LIMITS, NEON_LIMITS, RESEND_LIMITS, USAGE_THRESHOLDS, VERCEL_LIMITS } from '@/lib/constants/service-limits';
import { formatBytes, formatBytesCompact, formatUsage, formatUsageOfLimit, parseManualNumber, roundTo } from '@/lib/monitoring/format';
import { alertDedupeKey, barPercent, displayPercent, highestLevel, isAlertLevel, levelFor, monthKey, parseAlertDedupeKey, usagePercent } from '@/lib/monitoring/levels';
import { isServiceKey, limitFor, metricDefinition, METRICS, SERVICES } from '@/lib/monitoring/metrics';

const plain = (value: string) => value.replace(/[\u202f\u00a0]/g, ' ');

describe('usagePercent', () => {
  it('rapporte la consommation à la limite', () => {
    expect(usagePercent(50, 100)).toBe(50);
    expect(usagePercent(250, 100)).toBe(250);
  });
  it('vaut 0 pour une consommation nulle, négative ou illisible', () => {
    expect(usagePercent(0, 100)).toBe(0);
    expect(usagePercent(-5, 100)).toBe(0);
    expect(usagePercent(Number.NaN, 100)).toBe(0);
  });
  it('vaut null sans limite exploitable : pas de limite, pas de niveau', () => {
    expect(usagePercent(10, null)).toBeNull();
    expect(usagePercent(10, undefined)).toBeNull();
    expect(usagePercent(10, 0)).toBeNull();
    expect(usagePercent(10, -3)).toBeNull();
    expect(usagePercent(10, Number.NaN)).toBeNull();
  });
});

describe('levelFor : bornes exactes des niveaux', () => {
  const cases: [number, string][] = [
    [0, 'NORMAL'],
    [69.99, 'NORMAL'],
    [70, 'ATTENTION'],
    [84.99, 'ATTENTION'],
    [85, 'WARNING'],
    [94.99, 'WARNING'],
    [95, 'CRITICAL'],
    [99.99, 'CRITICAL'],
    [100, 'LIMIT'],
    [250, 'LIMIT'],
  ];
  for (const [percent, level] of cases) {
    it(`${percent} % → ${level}`, () => expect(levelFor(percent)).toBe(level));
  }
  it('sans pourcentage, pas de niveau', () => expect(levelFor(null)).toBeNull());
  it('les seuils viennent des constantes', () => {
    expect(USAGE_THRESHOLDS).toEqual({ ATTENTION: 70, WARNING: 85, CRITICAL: 95, LIMIT: 100 });
  });
  it('se calcule sur le pourcentage exact : 69,9 % de 100 reste Normal', () => {
    expect(levelFor(usagePercent(69.9, 100))).toBe('NORMAL');
    expect(levelFor(usagePercent(70, 100))).toBe('ATTENTION');
  });
});

describe('affichage du pourcentage', () => {
  it('arrondit vers le bas : jamais « 100 % » avant la limite', () => {
    expect(displayPercent(69.9)).toBe(69);
    expect(displayPercent(99.99)).toBe(99);
    expect(displayPercent(100)).toBe(100);
    expect(displayPercent(0)).toBe(0);
  });
  it('borne la barre entre 0 et 100', () => {
    expect(barPercent(-4)).toBe(0);
    expect(barPercent(42.5)).toBe(42.5);
    expect(barPercent(180)).toBe(100);
  });
});

describe('niveaux d’alerte', () => {
  it('une alerte à partir d’Attention, jamais en Normal ni sans niveau', () => {
    expect(isAlertLevel('NORMAL')).toBe(false);
    expect(isAlertLevel(null)).toBe(false);
    for (const level of ['ATTENTION', 'WARNING', 'CRITICAL', 'LIMIT'] as const) expect(isAlertLevel(level)).toBe(true);
  });
  it('retient le niveau le plus élevé', () => {
    expect(highestLevel('ATTENTION', 'CRITICAL')).toBe('CRITICAL');
    expect(highestLevel('LIMIT', 'WARNING')).toBe('LIMIT');
    expect(highestLevel(null, 'WARNING')).toBe('WARNING');
    expect(highestLevel('WARNING', null)).toBe('WARNING');
    expect(highestLevel(null, null)).toBeNull();
  });
});

describe('clé d’alerte : une fois par seuil, par métrique et par mois', () => {
  const day = new Date('2026-12-01T10:00:00Z');
  it('a la forme monitor:SERVICE:MESURE:NIVEAU:AAAA-MM', () => {
    expect(alertDedupeKey('RESEND', 'emails_day', 'ATTENTION', day)).toBe('monitor:RESEND:emails_day:ATTENTION:2026-12');
  });
  it('change de mois à minuit UTC', () => {
    expect(monthKey(new Date('2026-12-31T23:59:59Z'))).toBe('2026-12');
    expect(monthKey(new Date('2027-01-01T00:00:00Z'))).toBe('2027-01');
    expect(alertDedupeKey('NEON', 'storage_bytes', 'LIMIT', new Date('2027-01-01T00:00:00Z'))).not.toBe(alertDedupeKey('NEON', 'storage_bytes', 'LIMIT', new Date('2026-12-31T23:59:59Z')));
  });
  it('est différente pour chaque niveau, chaque mesure et chaque service', () => {
    const keys = new Set([
      alertDedupeKey('RESEND', 'emails_day', 'ATTENTION', day),
      alertDedupeKey('RESEND', 'emails_day', 'WARNING', day),
      alertDedupeKey('RESEND', 'emails_month', 'ATTENTION', day),
      alertDedupeKey('NEON', 'emails_day', 'ATTENTION', day),
    ]);
    expect(keys.size).toBe(4);
  });
  it('se relit sans perte', () => {
    expect(parseAlertDedupeKey(alertDedupeKey('VERCEL', 'cdn_requests', 'CRITICAL', day))).toEqual({ service: 'VERCEL', metric: 'cdn_requests', level: 'CRITICAL', month: '2026-12' });
  });
  it('refuse une clé qui n’a pas la forme attendue', () => {
    for (const key of ['', 'monitor', 'NEW_VISITOR:abc', 'monitor:RESEND:emails_day:ATTENTION', 'monitor:RESEND:emails_day:ATTENTION:2026-12:x', 'monitor:INCONNU:emails_day:ATTENTION:2026-12', 'monitor:RESEND:emails_day:ENORME:2026-12', 'monitor:RESEND:emails_day:ATTENTION:2026-1', 'monitor:RESEND::ATTENTION:2026-12']) {
      expect(parseAlertDedupeKey(key)).toBeNull();
    }
  });
});

describe('catalogue des métriques', () => {
  it('connaît les quatre services', () => {
    expect([...SERVICES]).toEqual(['NEON', 'CLOUDINARY', 'VERCEL', 'RESEND']);
    expect(isServiceKey('NEON')).toBe(true);
    expect(isServiceKey('AWS')).toBe(false);
    expect(isServiceKey(undefined)).toBe(false);
  });
  it('a des clés uniques par service et des limites strictement positives', () => {
    for (const service of SERVICES) {
      const keys = METRICS[service].map((metric) => metric.key);
      expect(new Set(keys).size).toBe(keys.length);
      for (const metric of METRICS[service]) if (metric.limit !== null) expect(metric.limit).toBeGreaterThan(0);
    }
  });
  it('lit toutes ses limites dans service-limits.ts (un seul endroit à modifier)', () => {
    expect(limitFor('RESEND', 'emails_day')).toBe(RESEND_LIMITS.emails_day);
    expect(limitFor('RESEND', 'emails_month')).toBe(RESEND_LIMITS.emails_month);
    expect(limitFor('NEON', 'storage_bytes')).toBe(NEON_LIMITS.storage_bytes);
    expect(limitFor('NEON', 'compute_cu_hours')).toBe(NEON_LIMITS.compute_cu_hours);
    expect(limitFor('NEON', 'transfer_bytes')).toBe(NEON_LIMITS.transfer_bytes);
    expect(limitFor('CLOUDINARY', 'credits')).toBe(CLOUDINARY_LIMITS.credits);
    expect(limitFor('VERCEL', 'fast_data_transfer_bytes')).toBe(VERCEL_LIMITS.fast_data_transfer_bytes);
    expect(limitFor('VERCEL', 'cdn_requests')).toBe(VERCEL_LIMITS.cdn_requests);
    expect(limitFor('VERCEL', 'function_invocations')).toBe(VERCEL_LIMITS.function_invocations);
  });
  it('limites vérifiées le 2026-12-01 : Resend 100 par jour et 3 000 par mois', () => {
    expect(RESEND_LIMITS).toEqual({ emails_day: 100, emails_month: 3000 });
  });
  it('les mesures sans limite propre n’ont pas de limite', () => {
    expect(limitFor('CLOUDINARY', 'storage_bytes')).toBeNull();
    expect(limitFor('RESEND', 'emails_failed_month')).toBeNull();
    expect(limitFor('NEON', 'inconnue')).toBeNull();
    expect(metricDefinition('NEON', 'inconnue')).toBeNull();
  });
});

describe('mise en forme', () => {
  it('octets en base 1 000', () => {
    expect(formatBytes(0)).toBe('0 o');
    expect(formatBytes(950)).toBe('950 o');
    expect(formatBytes(412_000_000)).toBe('412 Mo');
    expect(formatBytes(1_300_000_000)).toBe('1,3 Go');
    expect(formatBytes(-1)).toBe('—');
    expect(formatBytes(Number.NaN)).toBe('—');
    expect(formatBytesCompact(2_500_000_000)).toBe('2,5 Go');
  });
  it('valeurs par unité', () => {
    expect(formatUsage(7.5, 'hours')).toBe('7,5 h');
    expect(formatUsage(3.4, 'credits')).toBe('3,4');
    expect(plain(formatUsage(1500, 'count'))).toBe('1 500');
    expect(formatUsage(Number.NaN, 'count')).toBe('—');
  });
  it('« X sur Y »', () => {
    expect(plain(formatUsageOfLimit(82, 100, 'count'))).toBe('82 sur 100');
    expect(formatUsageOfLimit(82, null, 'count')).toBe('82');
  });
  it('arrondit sans artefact de virgule flottante', () => {
    expect(roundTo(0.1 + 0.2, 2)).toBe(0.3);
    expect(roundTo(12.345, 1)).toBe(12.3);
  });
});

describe('parseManualNumber (saisie manuelle)', () => {
  it('lit les nombres à la française', () => {
    expect(parseManualNumber('12,5')).toBe(12.5);
    expect(parseManualNumber('12.5')).toBe(12.5);
    expect(parseManualNumber('1 234')).toBe(1234);
    expect(parseManualNumber('1\u202f234,5')).toBe(1234.5);
    expect(parseManualNumber('0')).toBe(0);
  });
  it('ignore un champ vide', () => {
    expect(parseManualNumber('')).toBeNull();
    expect(parseManualNumber('   ')).toBeNull();
  });
  it('refuse ce qui n’est pas un nombre positif', () => {
    expect(Number.isNaN(parseManualNumber('abc'))).toBe(true);
    expect(Number.isNaN(parseManualNumber('-3'))).toBe(true);
    expect(Number.isNaN(parseManualNumber('1,2,3'))).toBe(true);
    expect(Number.isNaN(parseManualNumber('Infinity'))).toBe(true);
  });
});
