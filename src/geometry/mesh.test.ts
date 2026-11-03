import { describe, expect, it } from 'vitest';
import { kleinBottle, cliffordTorus } from './surfaces';
import { tesseract } from './polytopes';
import { createRng } from '../math/random';
import type { SurfaceMesh4D } from './cloud';

function topology(mesh: SurfaceMesh4D) {
  const edges = new Map<string, number>();
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    const [a, b, c] = mesh.triangles.subarray(i, i + 3);
    expect(new Set([a, b, c]).size).toBe(3);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = p < q ? `${p}:${q}` : `${q}:${p}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  return { boundary: [...edges.values()].filter((n) => n !== 2).length, euler: mesh.positions.length / 4 - edges.size + mesh.triangles.length / 3 };
}

describe('connected 4D surfaces', () => {
  it.each([['Clifford torus', cliffordTorus], ['Klein bottle', kleinBottle]] as const)('%s is closed with Euler characteristic zero', (_, generate) => {
    const cloud = generate(32, 0);
    const mesh = cloud.surface!;
    expect(mesh.positions).toBe(cloud.positions);
    expect(mesh.triangles.length / 3).toBe(2 * 32 * 32);
    expect(topology(mesh)).toEqual({ boundary: 0, euler: 0 });
    expect(Math.max(...mesh.triangles)).toBeLessThan(cloud.count);
    expect(Math.max(...mesh.edges)).toBeLessThan(cloud.count);
  });

  it('closes the Klein seam with the half-period reflection, with no long triangles across the surface', () => {
    const n = 32;
    const mesh = kleinBottle(n, 0).surface!;
    const lastRow = (n - 1) * n * 6;
    for (let j = 0; j < n; j++) {
      expect(mesh.triangles[lastRow + j * 6 + 1]).toBe((n / 2 - j + n) % n);
      expect(mesh.triangles[lastRow + j * 6 + 4]).toBe((n / 2 - j - 1 + n) % n);
    }
    let maxEdge = 0;
    for (let i = 0; i < mesh.triangles.length; i += 3) {
      const tri = mesh.triangles.subarray(i, i + 3);
      for (let j = 0; j < 3; j++) {
        const a = tri[j] * 4, b = tri[(j + 1) % 3] * 4;
        maxEdge = Math.max(maxEdge, Math.hypot(...[0, 1, 2, 3].map((k) => mesh.positions[a + k] - mesh.positions[b + k])));
      }
    }
    expect(maxEdge).toBeLessThan(0.4);
    expect(topology(kleinBottle(31, 0).surface!).boundary).toBe(0);
  });

  it('uses a sparse, seam-invariant grid even when resolution is not divisible by 16', () => {
    const n = 60;
    const mesh = kleinBottle(n, 8).surface!;
    const across = new Set<number>();
    for (let i = 0; i < mesh.edges.length; i += 2) {
      const a = mesh.edges[i], b = mesh.edges[i + 1];
      if (Math.floor(a / n) === 0 && Math.floor(b / n) === 1) across.add(a % n);
    }
    for (const j of across) expect(across.has((n / 2 - j + n) % n)).toBe(true);
    expect(mesh.edges.length).toBeLessThan(n * n * 4);
  });

  it('tessellates the tesseract into 24 squares and shows each of its 32 structural edges once', () => {
    const cloud = tesseract([1], 8, 'direction', createRng(1));
    const mesh = cloud.surface!;
    expect(mesh.triangles.length / 3).toBe(48);
    expect(mesh.edges.length / 2).toBe(32);
    const vertices = new Set<string>();
    for (let i = 0; i < mesh.positions.length; i += 4) vertices.add(mesh.positions.subarray(i, i + 4).join(','));
    expect(vertices.size).toBe(16);
    for (let i = 0; i < mesh.edges.length; i += 2) {
      const a = mesh.edges[i] * 4, b = mesh.edges[i + 1] * 4;
      expect([0, 1, 2, 3].filter((k) => mesh.positions[a + k] !== mesh.positions[b + k])).toHaveLength(1);
    }
    expect(cloud.radius).toBe(2);
  });
});
