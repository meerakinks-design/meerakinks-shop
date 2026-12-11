import { describe, expect, it } from 'vitest';

// /og : la carte de partage de la marque est bien une image PNG de 1200 × 630.
describe('/og', () => {
  it('répond avec un PNG de 1200 × 630', async () => {
    const { GET } = await import('@/app/og/route');
    const response = await GET();
    expect(response.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Array.from(bytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    expect(view.getUint32(16)).toBe(1200);
    expect(view.getUint32(20)).toBe(630);
  });
});
