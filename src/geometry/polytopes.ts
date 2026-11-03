import { CloudBuilder, hsv, type PointCloud4D, type RGB, type SurfaceMesh4D } from './cloud';
import type { Rng } from '../math/random';

/** Shared palette for the four coordinate directions (x, y, z, w). */
export const AXIS_COLORS: RGB[] = [
  [1.0, 0.36, 0.42],
  [0.42, 0.95, 0.55],
  [0.36, 0.62, 1.0],
  [1.0, 0.78, 0.3],
];

function mix(colors: RGB[], weights: number[]): RGB {
  const out: RGB = [0, 0, 0];
  let s = 0;
  weights.forEach((w, i) => {
    s += w;
    for (let k = 0; k < 3; k++) out[k] += w * colors[i][k];
  });
  return s > 0 ? [out[0] / s, out[1] / s, out[2] / s] : out;
}

export type CubeColoring = 'direction' | 'position' | 'rainbow';

/**
 * Points sampled on the k-dimensional cells of the tesseract [-1, 1]^4 for each k in `dims`
 * (port of Pcx4D `Hypercube.CreateMesh2`; k = 1 with even spacing reproduces `CreateMesh`).
 */
export function tesseract(dims: number[], pointsPerCell: number, coloring: CubeColoring, rng: Rng): PointCloud4D {
  const b = new CloudBuilder();
  const cellIndex = new Map<string, number>();
  for (const dim of dims) {
    for (let mask = 0; mask < 16; mask++) {
      const free = [0, 1, 2, 3].filter((k) => mask & (1 << k));
      if (free.length !== dim) continue;
      const fixedAxes = [0, 1, 2, 3].filter((k) => !(mask & (1 << k)));
      const nFixed = 1 << fixedAxes.length;
      for (let s = 0; s < nFixed; s++) {
        const v = [0, 0, 0, 0];
        fixedAxes.forEach((k, i) => (v[k] = s & (1 << i) ? 1 : -1));
        const key = `${mask}:${s}`;
        if (!cellIndex.has(key)) cellIndex.set(key, cellIndex.size);
        const cellHue = cellIndex.get(key)! / 32;
        const n = dim === 0 ? 1 : dim === 1 ? pointsPerCell : Math.round(pointsPerCell * (dim === 2 ? 4 : 10));
        for (let i = 0; i < n; i++) {
          const p = v.slice();
          if (dim === 1) {
            p[free[0]] = n === 1 ? 0 : -1 + (2 * i) / (n - 1);
          } else {
            for (const k of free) p[k] = rng.next() * 2 - 1;
          }
          let c: RGB;
          if (coloring === 'direction') {
            c = dim === 0 ? [0.95, 0.95, 0.95] : mix(AXIS_COLORS, [0, 1, 2, 3].map((k) => (free.includes(k) ? 1 : 0)));
          } else if (coloring === 'rainbow') {
            c = hsv(cellHue, 0.75, 1);
          } else {
            c = mix(AXIS_COLORS, p.map((x) => (x + 1) / 2 + 0.05));
          }
          b.addV(p, c);
        }
      }
    }
  }
  const cloud = b.build();
  cloud.radius = 2; // Same normalization for point samples and all 16 mesh corners.
  cloud.surface = tesseractSurface(coloring);
  return cloud;
}

/** The 24 square faces (48 triangles), with separate vertices for per-face colours. */
function tesseractSurface(coloring: CubeColoring): SurfaceMesh4D {
  const vertices = new CloudBuilder(96);
  const triangles: number[] = [];
  const edges = new Map<string, [number, number]>();
  let face = 0;
  for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
    const fixed = [0, 1, 2, 3].filter((k) => k !== a && k !== b);
    for (let s = 0; s < 4; s++) {
      const start = vertices.count;
      const corners: number[][] = [];
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0, 0];
        p[a] = u; p[b] = v;
        fixed.forEach((k, i) => { p[k] = s & (1 << i) ? 1 : -1; });
        const color = coloring === 'direction' ? mix(AXIS_COLORS, [0, 1, 2, 3].map((k) => k === a || k === b ? 1 : 0))
          : coloring === 'rainbow' ? hsv(face / 24, 0.75, 1) : mix(AXIS_COLORS, p.map((x) => (x + 1) / 2 + 0.05));
        vertices.addV(p, color);
        corners.push(p);
      }
      triangles.push(start, start + 1, start + 2, start, start + 2, start + 3);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        const key = [corners[i].join(','), corners[j].join(',')].sort().join('|');
        if (!edges.has(key)) edges.set(key, [start + i, start + j]);
      }
      face++;
    }
  }
  const cloud = vertices.build();
  return { positions: cloud.positions, colors: cloud.colors, triangles: Uint32Array.from(triangles), edges: Uint32Array.from([...edges.values()].flat()) };
}

function addSegment(b: CloudBuilder, p: number[], q: number[], cp: RGB, cq: RGB, n: number) {
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    b.add(
      p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, p[3] + (q[3] - p[3]) * t,
      cp[0] + (cq[0] - cp[0]) * t, cp[1] + (cq[1] - cp[1]) * t, cp[2] + (cq[2] - cp[2]) * t,
    );
  }
}

/** Random barycentric point on the simplex spanned by `verts`. */
function addSimplexSample(b: CloudBuilder, verts: number[][], colors: RGB[], rng: Rng) {
  const t = verts.map(() => -Math.log(1 - rng.next()));
  const s = t.reduce((a, x) => a + x, 0);
  const p = [0, 0, 0, 0];
  const c: RGB = [0, 0, 0];
  verts.forEach((v, i) => {
    const w = t[i] / s;
    for (let k = 0; k < 4; k++) p[k] += w * v[k];
    for (let k = 0; k < 3; k++) c[k] += w * colors[i][k];
  });
  b.addV(p, c);
}

function combinations(n: number, k: number): number[][] {
  const out: number[][] = [];
  const rec = (start: number, acc: number[]) => {
    if (acc.length === k) {
      out.push(acc.slice());
      return;
    }
    for (let i = start; i < n; i++) {
      acc.push(i);
      rec(i + 1, acc);
      acc.pop();
    }
  };
  rec(0, []);
  return out;
}

const SQ5 = Math.sqrt(5);
const RADIUS_5CELL = Math.sqrt(3.2);
export const FIVE_CELL_VERTICES: number[][] = [
  [1, 1, 1, -1 / SQ5],
  [1, -1, -1, -1 / SQ5],
  [-1, 1, -1, -1 / SQ5],
  [-1, -1, 1, -1 / SQ5],
  [0, 0, 0, SQ5 - 1 / SQ5],
].map((v) => v.map((x) => x / RADIUS_5CELL));

const FIVE_CELL_COLORS: RGB[] = [
  [255, 75, 0], [255, 241, 0], [3, 175, 122], [0, 90, 255], [77, 196, 255],
].map((c) => c.map((x) => x / 255) as RGB);

/** Regular 5-cell (4-simplex): port of `Polytope_5Cell` with the same vertices and colors. */
export function fiveCell(dims: number[], pointsPerCell: number, rng: Rng): PointCloud4D {
  const b = new CloudBuilder();
  for (const dim of dims) {
    for (const face of combinations(5, dim + 1)) {
      const verts = face.map((i) => FIVE_CELL_VERTICES[i]);
      const cols = face.map((i) => FIVE_CELL_COLORS[i]);
      if (dim === 0) b.addV(verts[0], cols[0]);
      else if (dim === 1) addSegment(b, verts[0], verts[1], cols[0], cols[1], pointsPerCell);
      else {
        const n = Math.round(pointsPerCell * (dim === 2 ? 3 : 6));
        for (let i = 0; i < n; i++) addSimplexSample(b, verts, cols, rng);
      }
    }
  }
  return b.build();
}

/** Edge skeleton of a polytope given by vertices and an edge length. */
function edgeSkeleton(verts: number[][], edgeLength: number, pointsPerEdge: number, color: (v: number[]) => RGB, withVertices: boolean): PointCloud4D {
  const b = new CloudBuilder();
  const eps = 1e-6;
  for (let i = 0; i < verts.length; i++) {
    for (let j = i + 1; j < verts.length; j++) {
      const d = Math.hypot(...verts[i].map((x, k) => x - verts[j][k]));
      if (Math.abs(d - edgeLength) < eps) addSegment(b, verts[i], verts[j], color(verts[i]), color(verts[j]), pointsPerEdge);
    }
  }
  if (withVertices) for (const v of verts) for (let r = 0; r < 6; r++) b.addV(v, [1, 1, 1]);
  return b.build();
}

const dirColor = (v: number[]): RGB => mix(AXIS_COLORS, v.map((x) => Math.abs(x) + 0.08));

export function sixteenCell(pointsPerEdge: number): PointCloud4D {
  const verts: number[][] = [];
  for (let k = 0; k < 4; k++) for (const s of [1, -1]) {
    const v = [0, 0, 0, 0];
    v[k] = s;
    verts.push(v);
  }
  return edgeSkeleton(verts, Math.SQRT2, pointsPerEdge, dirColor, true);
}

export function twentyFourCell(pointsPerEdge: number): PointCloud4D {
  const verts: number[][] = [];
  for (const [i, j] of combinations(4, 2)) for (const si of [1, -1]) for (const sj of [1, -1]) {
    const v = [0, 0, 0, 0];
    v[i] = si / Math.SQRT2;
    v[j] = sj / Math.SQRT2;
    verts.push(v);
  }
  return edgeSkeleton(verts, 1, pointsPerEdge, (v) => {
    const h = (Math.atan2(v[1] + v[3] * 0.5, v[0] + v[2] * 0.5) / (2 * Math.PI) + 1) % 1;
    return hsv(h, 0.65, 1);
  }, true);
}

/** p-q duoprism: product of a regular p-gon (xy-plane) and q-gon (zw-plane), edges only. */
export function duoprism(p: number, q: number, pointsPerEdge: number): PointCloud4D {
  const b = new CloudBuilder();
  const r = 1 / Math.SQRT2;
  const P = (i: number) => [r * Math.cos((2 * Math.PI * i) / p), r * Math.sin((2 * Math.PI * i) / p)];
  const Q = (j: number) => [r * Math.cos((2 * Math.PI * j) / q), r * Math.sin((2 * Math.PI * j) / q)];
  for (let i = 0; i < p; i++) for (let j = 0; j < q; j++) {
    const a = [...P(i), ...Q(j)];
    const ca = hsv(i / p, 0.7, 1);
    const cb = hsv(0.55 + (0.3 * j) / q, 0.6, 1);
    addSegment(b, a, [...P(i + 1), ...Q(j)], ca, hsv((i + 1) / p, 0.7, 1), pointsPerEdge);
    addSegment(b, a, [...P(i), ...Q(j + 1)], cb, hsv(0.55 + (0.3 * (j + 1)) / q, 0.6, 1), pointsPerEdge);
  }
  return b.build();
}

/** Uniform random points in [-1, 1]^4 (port of `RandomDots4D`). */
export function randomDots(n: number, rng: Rng): PointCloud4D {
  const b = new CloudBuilder(n);
  for (let i = 0; i < n; i++) {
    b.addV([rng.next() * 2 - 1, rng.next() * 2 - 1, rng.next() * 2 - 1, rng.next() * 2 - 1], hsv(rng.next(), 1, 1));
  }
  return b.build();
}
