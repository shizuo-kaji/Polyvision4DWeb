import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parsePly, parseP4B } from './ply';
import { CATALOG, defaultParams } from './catalog';
import { biquadraticEscape } from './fractals';
import { kleinBottle, cliffordTorus, hopfFibration } from './surfaces';
import type { PointCloud4D } from './cloud';

const dataDir = resolve(__dirname, '../../public/data');
const load = (f: string) => {
  const b = readFileSync(resolve(dataDir, f));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

function finite(c: PointCloud4D) {
  for (let i = 0; i < c.count * 4; i++) if (!Number.isFinite(c.positions[i])) return false;
  return true;
}

describe('PLY loading', () => {
  it('parses space separated ascii (colord_sphere)', () => {
    const c = parsePly(load('colord_sphere.ply'));
    expect(c.count).toBe(5721);
    expect(finite(c)).toBe(true);
    expect(c.radius).toBeGreaterThan(0.5);
  });

  it('parses newline separated ascii with red/blue/green order (elongated)', () => {
    const c = parsePly(load('elongated_sphere1.4.ply'));
    expect(c.count).toBe(10000);
    expect(finite(c)).toBe(true);
    const nonGrey = Array.from(c.colors).some((v) => v !== 200);
    expect(nonGrey).toBe(true);
  });

  it('parses binary little endian', () => {
    const header = 'ply\nformat binary_little_endian 1.0\nelement vertex 2\nproperty float x\nproperty float y\nproperty float z\nproperty float w\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n';
    const hb = new TextEncoder().encode(header);
    const buf = new ArrayBuffer(hb.length + 2 * 19);
    new Uint8Array(buf).set(hb);
    const v = new DataView(buf);
    let o = hb.length;
    for (const [p, c] of [[[1, 2, 3, 4], [10, 20, 30]], [[-1, 0.5, 0, 2], [255, 0, 7]]] as const) {
      for (const x of p) { v.setFloat32(o, x, true); o += 4; }
      for (const x of c) v.setUint8(o++, x);
    }
    const cloud = parsePly(buf);
    expect(Array.from(cloud.positions)).toEqual([1, 2, 3, 4, -1, 0.5, 0, 2]);
    expect(Array.from(cloud.colors)).toEqual([10, 20, 30, 255, 0, 7]);
  });

  it('parses the bundled P4B bifurcation measure', () => {
    const c = parseP4B(load('bifmeasure.p4b'));
    expect(c.count).toBe(524288);
    expect(c.radius).toBeGreaterThan(1.5);
    expect(c.radius).toBeLessThan(5);
  });
});

describe('generators', () => {
  it('produce finite, non-empty clouds for every procedural catalog entry', async () => {
    for (const def of CATALOG) {
      if (def.category === 'data' && def.id !== 'random-dots') continue;
      if (def.id === 'bifmeasure') continue;
      const params = defaultParams(def);
      // keep the test fast
      if ('resolution' in params) params.resolution = Math.min(Number(params.resolution), 120);
      if ('depth' in params) params.depth = 4;
      const cloud = await def.generate(params, { baseUrl: 'http://localhost/', seed: 42 });
      expect(cloud.count, def.id).toBeGreaterThan(0);
      expect(cloud.positions.length, def.id).toBe(cloud.count * 4);
      expect(cloud.colors.length, def.id).toBe(cloud.count * 3);
      expect(finite(cloud), def.id).toBe(true);
      expect(Number.isFinite(cloud.radius) && cloud.radius > 0, def.id).toBe(true);
    }
  });

  it('Clifford torus lies on the 3-sphere', () => {
    const c = cliffordTorus(40, 0);
    for (let i = 0; i < c.count; i++) {
      const r = Math.hypot(c.positions[i * 4], c.positions[i * 4 + 1], c.positions[i * 4 + 2], c.positions[i * 4 + 3]);
      expect(r).toBeCloseTo(1, 4);
    }
  });

  it('Hopf fibres lie on the 3-sphere', () => {
    const c = hopfFibration(10, 20);
    for (let i = 0; i < c.count; i++) {
      const r = Math.hypot(c.positions[i * 4], c.positions[i * 4 + 1], c.positions[i * 4 + 2], c.positions[i * 4 + 3]);
      expect(r).toBeCloseTo(1, 4);
    }
  });

  it('Klein bottle is bounded', () => {
    const c = kleinBottle(64, 0);
    expect(c.radius).toBeLessThan(3);
  });

  it('biquadratic escape: a = b = 0 never escapes, large parameters escape fast', () => {
    expect(biquadraticEscape(0, 0, 0, 0, 50)).toEqual([-1, -1]);
    const [e0, e1] = biquadraticEscape(5, 0, 5, 0, 50);
    expect(e0).toBeLessThan(3);
    expect(e1).toBeLessThan(3);
  });
});
