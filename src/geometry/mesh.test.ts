import { describe, expect, it } from 'vitest';
import { kleinBottle, cliffordTorus, projectivePlane, linkedSphereCircle, riemannSurface, fermatSurface } from './surfaces';
import { trefoil4D, spunTrefoil } from './knots';
import { tesseract, fiveCell, sixteenCell, twentyFourCell, sixHundredCell, oneTwentyCell, duoprism } from './polytopes';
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

  it('builds exact surface meshes for all remaining regular polytopes and duoprism', () => {
    const c5 = fiveCell([1], 6, createRng(1)).surface!;
    expect(c5.positions.length / 4).toBe(5);
    expect(c5.edges.length / 2).toBe(10);
    expect(c5.triangles.length / 3).toBe(10);

    const c16 = sixteenCell(6).surface!;
    expect(c16.positions.length / 4).toBe(8);
    expect(c16.edges.length / 2).toBe(24);
    expect(c16.triangles.length / 3).toBe(32);

    const c24 = twentyFourCell(6).surface!;
    expect(c24.positions.length / 4).toBe(24);
    expect(c24.edges.length / 2).toBe(96);
    expect(c24.triangles.length / 3).toBe(96);

    const dp = duoprism(5, 7, 4).surface!;
    expect(dp.positions.length / 4).toBe(35);
    expect(dp.edges.length / 2).toBe(70);
    expect(dp.triangles.length / 3).toBe(70);
  });

  it('builds exact 600-cell (120v/720e/1200f) and dual 120-cell (600v/1200e/720 pentagons)', () => {
    const c600 = sixHundredCell(4);
    expect(c600.radius).toBe(1);
    const s600 = c600.surface!;
    expect(s600.positions.length / 4).toBe(120);
    expect(s600.edges.length / 2).toBe(720);
    expect(s600.triangles.length / 3).toBe(1200);
    const phi = (1 + Math.sqrt(5)) / 2;
    const expectedEdge = 1 / phi;
    for (let i = 0; i < s600.edges.length; i += 2) {
      const a = s600.edges[i] * 4, b = s600.edges[i + 1] * 4;
      const d = Math.hypot(...[0, 1, 2, 3].map((k) => s600.positions[a + k] - s600.positions[b + k]));
      expect(d).toBeCloseTo(expectedEdge, 5);
    }

    const c120 = oneTwentyCell(4);
    expect(c120.radius).toBe(1);
    const s120 = c120.surface!;
    expect(s120.positions.length / 4).toBe(600);
    expect(s120.edges.length / 2).toBe(1200);
    expect(s120.triangles.length / 3).toBe(720 * 3);
    for (let i = 0; i < s120.positions.length; i += 4) {
      expect(Math.hypot(s120.positions[i], s120.positions[i + 1], s120.positions[i + 2], s120.positions[i + 3])).toBeCloseTo(1, 5);
    }
  });

  it('builds projectivePlane surface mesh, disjoint 4D linked S2+S1, and exact Riemann surface', () => {
    const rp2 = projectivePlane(20, 0, 1.2);
    expect(rp2.surface!.triangles.length / 3).toBe(2 * 20 * 20);

    const link = linkedSphereCircle(48, 0.52);
    const pos = link.surface!.positions;
    const R = 0.72;
    const nu = Math.max(16, Math.round(48 * 0.6));
    const nv = Math.max(24, 48);
    const split = (nu + 1) * nv;
    let minDist = Infinity;
    for (let i = split; i < pos.length / 4; i++) {
      const px = pos[i * 4], py = pos[i * 4 + 1], pz = pos[i * 4 + 2], pw = pos[i * 4 + 3];
      const dSphere = Math.abs(Math.hypot(px, py, pz) - R);
      const d4 = Math.hypot(dSphere, pw);
      if (d4 < minDist) minDist = d4;
    }
    expect(minDist).toBeGreaterThan(0.25);

    const k = 3;
    const rs = riemannSurface(k, 48, 0);
    const rp = rs.surface!.positions;
    for (let i = 0; i < rp.length; i += 4) {
      const x = rp[i], y = rp[i + 1], z = rp[i + 2], w = rp[i + 3];
      // (z + iw)^k = x + iy
      let ar = 1, ai = 0;
      for (let m = 0; m < k; m++) {
        const nr = ar * z - ai * w;
        const ni = ar * w + ai * z;
        ar = nr;
        ai = ni;
      }
      expect(Math.hypot(ar - x, ai - y)).toBeLessThan(1e-5);
    }
  });

  it('builds exact tetrahedral cells for all 6 regular polytopes and uniform 120-cell edge length', () => {
    expect(fiveCell([1], 4, createRng(1)).surface!.cells!.tets.length / 4).toBe(5);
    expect(tesseract([1], 4, 'direction', createRng(1)).surface!.cells!.tets.length / 4).toBe(40);
    expect(sixteenCell(4).surface!.cells!.tets.length / 4).toBe(16);
    expect(twentyFourCell(4).surface!.cells!.tets.length / 4).toBe(96);
    expect(sixHundredCell(4).surface!.cells!.tets.length / 4).toBe(600);
    const c120 = oneTwentyCell(4);
    expect(c120.surface!.cells!.tets.length / 4).toBe(4320);
    const phi = (1 + Math.sqrt(5)) / 2;
    const expectedEdge120 = 1 / (phi * phi * Math.SQRT2);
    const s120 = c120.surface!;
    for (let i = 0; i < s120.edges.length; i += 2) {
      const a = s120.edges[i] * 4, b = s120.edges[i + 1] * 4;
      const d = Math.hypot(...[0, 1, 2, 3].map((k) => s120.positions[a + k] - s120.positions[b + k]));
      expect(d).toBeCloseTo(expectedEdge120, 4);
    }
  });

  it('builds exact Fermat surface z₁ⁿ + z₂ⁿ = 1, high-order Riemann k=5, trefoil4D and spunTrefoil', () => {
    const n = 3;
    const fs = fermatSurface(n, 8);
    const fp = fs.surface!.positions;
    for (let i = 0; i < fp.length; i += 4) {
      const cpow3 = (re: number, im: number): [number, number] => [re * re * re - 3 * re * im * im, 3 * re * re * im - im * im * im];
      const [a1, b1] = cpow3(fp[i], fp[i + 1]);
      const [a2, b2] = cpow3(fp[i + 2], fp[i + 3]);
      expect(Math.hypot(a1 + a2 - 1, b1 + b2)).toBeLessThan(1e-4);
    }
    const rs5 = riemannSurface(5, 100, 0);
    expect(rs5.surface!.triangles.length).toBeGreaterThan(0);
    const rp5 = rs5.surface!.positions;
    for (let i = 0; i < rp5.length; i += 4) {
      let ar = 1, ai = 0;
      const z = rp5[i + 2], w = rp5[i + 3];
      for (let m = 0; m < 5; m++) {
        const nr = ar * z - ai * w;
        const ni = ar * w + ai * z;
        ar = nr; ai = ni;
      }
      expect(Math.hypot(ar - rp5[i], ai - rp5[i + 1])).toBeLessThan(1e-4);
    }
    const tf = trefoil4D(90, 0.85, 0.5);
    expect(tf.surface!.triangles.length).toBeGreaterThan(0);
    const st = spunTrefoil(60, 24);
    expect(st.surface!.triangles.length).toBeGreaterThan(0);
  });
});
