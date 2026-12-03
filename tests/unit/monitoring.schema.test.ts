import { describe, expect, it } from 'vitest';
import { monitoringUsageSchema } from '@/lib/validation/monitoring.schema';

const parse = (input: unknown) => monitoringUsageSchema.safeParse(input);

describe('monitoringUsageSchema', () => {
  it('accepte une saisie valide pour chaque mesure', () => {
    expect(parse({ metric: 'fast_data_transfer_bytes', value: 12.5 }).success).toBe(true);
    expect(parse({ metric: 'cdn_requests', value: 250000 }).success).toBe(true);
    expect(parse({ metric: 'function_invocations', value: 0 }).success).toBe(true);
  });
  it('refuse une mesure inconnue', () => {
    const result = parse({ metric: 'cpu', value: 1 });
    expect(result.success).toBe(false);
  });
  it('refuse un nombre négatif, illisible ou infini', () => {
    expect(parse({ metric: 'cdn_requests', value: -1 }).success).toBe(false);
    expect(parse({ metric: 'cdn_requests', value: '12' }).success).toBe(false);
    expect(parse({ metric: 'cdn_requests', value: Number.NaN }).success).toBe(false);
    expect(parse({ metric: 'cdn_requests', value: Infinity }).success).toBe(false);
    expect(parse({ metric: 'cdn_requests' }).success).toBe(false);
  });
  it('refuse une valeur absurde (erreur d’unité probable) avec un message clair', () => {
    const result = parse({ metric: 'fast_data_transfer_bytes', value: 5_000_000 });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toContain('unité');
  });
  it('refuse les champs inattendus', () => {
    expect(parse({ metric: 'cdn_requests', value: 1, service: 'NEON' }).success).toBe(false);
  });
});
