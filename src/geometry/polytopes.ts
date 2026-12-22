import { CloudBuilder, hsv, type CellMesh4D, type PointCloud4D, type RGB, type SurfaceMesh4D } from './cloud';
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

function makeCells(verts: number[][], tetIndices: number[][], tetColors: RGB[]): CellMesh4D {
  const positions = new Float32Array(verts.length * 4);
  for (let i = 0; i < verts.length; i++) {
    positions[i * 4] = verts[i][0];
    positions[i * 4 + 1] = verts[i][1];
    positions[i * 4 + 2] = verts[i][2];
    positions[i * 4 + 3] = verts[i][3];
  }
  const tets = new Uint32Array(tetIndices.length * 4);
  const cellColors = new Uint8Array(tetIndices.length * 3);
  for (let i = 0; i < tetIndices.length; i++) {
    tets[i * 4] = tetIndices[i][0];
    tets[i * 4 + 1] = tetIndices[i][1];
    tets[i * 4 + 2] = tetIndices[i][2];
    tets[i * 4 + 3] = tetIndices[i][3];
    const c = tetColors[i];
    cellColors[i * 3] = Math.max(0, Math.min(255, Math.round(c[0] * 255)));
    cellColors[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(c[1] * 255)));
    cellColors[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(c[2] * 255)));
  }
  return { positions, tets, cellColors };
}

/** Subdivide edge segments along great circles on S³ so stereographic projection draws true circular arcs. */
export function subdivideEdgesOnS3(positions: Float32Array, colors: Uint8Array, edges: Uint32Array, segments = 8): { positions: Float32Array; colors: Uint8Array } {
  const outPos = new Float32Array((edges.length / 2) * segments * 2 * 4);
  const outCol = new Uint8Array((edges.length / 2) * segments * 2 * 3);
  let wp = 0, wc = 0;
  for (let i = 0; i < edges.length; i += 2) {
    const ia = edges[i] * 4, ib = edges[i + 1] * 4;
    const ca = edges[i] * 3, cb = edges[i + 1] * 3;
    const ax = positions[ia], ay = positions[ia + 1], az = positions[ia + 2], aw = positions[ia + 3];
    const bx = positions[ib], by = positions[ib + 1], bz = positions[ib + 2], bw = positions[ib + 3];
    const ra = Math.hypot(ax, ay, az, aw) || 1;
    const rb = Math.hypot(bx, by, bz, bw) || 1;
    const a0 = ax / ra, a1 = ay / ra, a2 = az / ra, a3 = aw / ra;
    const b0 = bx / rb, b1 = by / rb, b2 = bz / rb, b3 = bw / rb;
    const dot = Math.max(-1, Math.min(1, a0 * b0 + a1 * b1 + a2 * b2 + a3 * b3));
    const omega = Math.acos(dot);
    const sinO = Math.sin(omega);
    const emit = (t: number) => {
      let k0: number, k1: number;
      if (sinO < 1e-4) { k0 = 1 - t; k1 = t; }
      else { k0 = Math.sin((1 - t) * omega) / sinO; k1 = Math.sin(t * omega) / sinO; }
      const r = ra + (rb - ra) * t;
      outPos[wp++] = (k0 * a0 + k1 * b0) * r;
      outPos[wp++] = (k0 * a1 + k1 * b1) * r;
      outPos[wp++] = (k0 * a2 + k1 * b2) * r;
      outPos[wp++] = (k0 * a3 + k1 * b3) * r;
      outCol[wc++] = Math.round(colors[ca] + (colors[cb] - colors[ca]) * t);
      outCol[wc++] = Math.round(colors[ca + 1] + (colors[cb + 1] - colors[ca + 1]) * t);
      outCol[wc++] = Math.round(colors[ca + 2] + (colors[cb + 2] - colors[ca + 2]) * t);
    };
    for (let s = 0; s < segments; s++) {
      emit(s / segments);
      emit((s + 1) / segments);
    }
  }
  return { positions: outPos, colors: outCol };
}

/** The 24 square faces (48 triangles) + 8 cubic cells decomposed into 40 exact tetrahedra. */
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
  // 16 hypercube corners + 40 tetrahedra (5 per cubic cell: 1 central + 4 corners).
  const cubeVerts: number[][] = [];
  for (let m = 0; m < 16; m++) {
    cubeVerts.push([m & 1 ? 1 : -1, m & 2 ? 1 : -1, m & 4 ? 1 : -1, m & 8 ? 1 : -1]);
  }
  const tetIdx: number[][] = [];
  const tetCols: RGB[] = [];
  let cellId = 0;
  for (let fixedAxis = 0; fixedAxis < 4; fixedAxis++) {
    const free = [0, 1, 2, 3].filter((k) => k !== fixedAxis);
    for (const sign of [0, 1]) {
      const idxOf = (u: number, v: number, w: number) =>
        (sign << fixedAxis) | (u << free[0]) | (v << free[1]) | (w << free[2]);
      const col = coloring === 'rainbow'
        ? hsv(cellId / 8, 0.78, 0.98)
        : coloring === 'direction'
          ? mix([AXIS_COLORS[fixedAxis], [0.95, 0.95, 0.98]], [0.8, 0.2])
          : hsv(cellId / 8, 0.68, 0.95);
      // Standard 5-tet decomposition of [0,1]^3 with alternating parity
      const v000 = idxOf(0, 0, 0), v100 = idxOf(1, 0, 0), v010 = idxOf(0, 1, 0), v110 = idxOf(1, 1, 0);
      const v001 = idxOf(0, 0, 1), v101 = idxOf(1, 0, 1), v011 = idxOf(0, 1, 1), v111 = idxOf(1, 1, 1);
      tetIdx.push(
        [v000, v110, v101, v011],
        [v100, v000, v110, v101],
        [v010, v000, v011, v110],
        [v001, v000, v101, v011],
        [v111, v110, v101, v011],
      );
      for (let k = 0; k < 5; k++) tetCols.push(col);
      cellId++;
    }
  }
  const cloud = vertices.build();
  return {
    positions: cloud.positions,
    colors: cloud.colors,
    triangles: Uint32Array.from(triangles),
    edges: Uint32Array.from([...edges.values()].flat()),
    cells: makeCells(cubeVerts, tetIdx, tetCols),
    sphericalEdges: true,
  };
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

function polytopeSurface(verts: number[][], colors: RGB[], triangles: number[], edges: number[]): SurfaceMesh4D {
  const vb = new CloudBuilder(verts.length);
  verts.forEach((v, i) => vb.addV(v, colors[i]));
  const built = vb.build();
  return {
    positions: built.positions,
    colors: built.colors,
    triangles: Uint32Array.from(triangles),
    edges: Uint32Array.from(edges),
  };
}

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
  const cloud = b.build();
  cloud.radius = 1;
  const triangles = combinations(5, 3).flat();
  const edges = combinations(5, 2).flat();
  const tetIdx = combinations(5, 4);
  const tetCols = tetIdx.map((_, i) => hsv(i / 5, 0.76, 0.96));
  cloud.surface = {
    ...polytopeSurface(FIVE_CELL_VERTICES, FIVE_CELL_COLORS, triangles, edges),
    cells: makeCells(FIVE_CELL_VERTICES, tetIdx, tetCols),
    sphericalEdges: true,
  };
  return cloud;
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
  const cloud = edgeSkeleton(verts, Math.SQRT2, pointsPerEdge, dirColor, true);
  cloud.radius = 1;
  const edges: number[] = [];
  const triangles: number[] = [];
  for (let i = 0; i < verts.length; i++) {
    for (let j = i + 1; j < verts.length; j++) {
      const dotIJ = verts[i][0] * verts[j][0] + verts[i][1] * verts[j][1] + verts[i][2] * verts[j][2] + verts[i][3] * verts[j][3];
      if (Math.abs(dotIJ) < 1e-6) edges.push(i, j);
    }
  }
  for (const [a, b, c] of combinations(4, 3)) {
    for (const sa of [0, 1]) for (const sb of [0, 1]) for (const sc of [0, 1]) {
      triangles.push(a * 2 + sa, b * 2 + sb, c * 2 + sc);
    }
  }
  const tetIdx: number[][] = [];
  const tetCols: RGB[] = [];
  let cId = 0;
  for (const sa of [0, 1]) for (const sb of [0, 1]) for (const sc of [0, 1]) for (const sd of [0, 1]) {
    tetIdx.push([sa, 2 + sb, 4 + sc, 6 + sd]);
    tetCols.push(hsv(cId++ / 16, 0.74, 0.95));
  }
  cloud.surface = {
    ...polytopeSurface(verts, verts.map(dirColor), triangles, edges),
    cells: makeCells(verts, tetIdx, tetCols),
    sphericalEdges: true,
  };
  return cloud;
}

export function twentyFourCell(pointsPerEdge: number): PointCloud4D {
  const verts: number[][] = [];
  for (const [i, j] of combinations(4, 2)) for (const si of [1, -1]) for (const sj of [1, -1]) {
    const v = [0, 0, 0, 0];
    v[i] = si / Math.SQRT2;
    v[j] = sj / Math.SQRT2;
    verts.push(v);
  }
  const colorFn = (v: number[]): RGB => {
    const h = (Math.atan2(v[1] + v[3] * 0.5, v[0] + v[2] * 0.5) / (2 * Math.PI) + 1) % 1;
    return hsv(h, 0.65, 1);
  };
  const cloud = edgeSkeleton(verts, 1, pointsPerEdge, colorFn, true);
  cloud.radius = 1;
  const adj: Set<number>[] = verts.map(() => new Set());
  const edges: number[] = [];
  const eps = 1e-6;
  for (let i = 0; i < verts.length; i++) {
    for (let j = i + 1; j < verts.length; j++) {
      const d = Math.hypot(verts[i][0] - verts[j][0], verts[i][1] - verts[j][1], verts[i][2] - verts[j][2], verts[i][3] - verts[j][3]);
      if (Math.abs(d - 1) < eps) {
        adj[i].add(j);
        adj[j].add(i);
        edges.push(i, j);
      }
    }
  }
  const triangles: number[] = [];
  for (let i = 0; i < verts.length; i++) {
    for (const j of adj[i]) {
      if (j <= i) continue;
      for (const k of adj[j]) {
        if (k > j && adj[i].has(k)) triangles.push(i, j, k);
      }
    }
  }
  // 24 octahedral cells = dual 24-cell vertices (8 axis ±e_k + 16 half-diagonals (±½,±½,±½,±½)).
  // Each octahedron splits cleanly into 4 tetrahedra sharing one opposing vertex pair.
  const octCenters: number[][] = [];
  for (let k = 0; k < 4; k++) for (const s of [1, -1]) {
    const n = [0, 0, 0, 0];
    n[k] = s;
    octCenters.push(n);
  }
  for (const s0 of [0.5, -0.5]) for (const s1 of [0.5, -0.5]) for (const s2 of [0.5, -0.5]) for (const s3 of [0.5, -0.5]) {
    octCenters.push([s0, s1, s2, s3]);
  }
  const tetIdx24: number[][] = [];
  const tetCols24: RGB[] = [];
  octCenters.forEach((n, ci) => {
    const cellVerts: number[] = [];
    for (let i = 0; i < verts.length; i++) {
      const dot = verts[i][0] * n[0] + verts[i][1] * n[1] + verts[i][2] * n[2] + verts[i][3] * n[3];
      if (dot > 0.7) cellVerts.push(i);
    }
    if (cellVerts.length !== 6) return;
    const p0 = cellVerts[0];
    // Find opposing vertex (non-adjacent to p0) and the 4 equatorial vertices (adjacent to p0).
    const opp = cellVerts.find((v) => v !== p0 && !adj[p0].has(v))!;
    const eq = cellVerts.filter((v) => v !== p0 && v !== opp);
    // Order equatorial 4-cycle by edge adjacency.
    const ring = [eq[0]];
    const used = new Set([eq[0]]);
    while (ring.length < 4) {
      const cur = ring[ring.length - 1];
      const nxt = eq.find((v) => !used.has(v) && adj[cur].has(v));
      if (nxt === undefined) break;
      ring.push(nxt);
      used.add(nxt);
    }
    const col = hsv(ci / 24, 0.72, 0.96);
    for (let k = 0; k < 4; k++) {
      tetIdx24.push([p0, opp, ring[k], ring[(k + 1) % 4]]);
      tetCols24.push(col);
    }
  });
  cloud.surface = {
    ...polytopeSurface(verts, verts.map(colorFn), triangles, edges),
    cells: makeCells(verts, tetIdx24, tetCols24),
    sphericalEdges: true,
  };
  return cloud;
}

const EVEN_PERMS_4: ReadonlyArray<[number, number, number, number]> = [
  [0, 1, 2, 3], [0, 2, 3, 1], [0, 3, 1, 2],
  [1, 0, 3, 2], [1, 2, 0, 3], [1, 3, 2, 0],
  [2, 0, 1, 3], [2, 1, 3, 0], [2, 3, 0, 1],
  [3, 0, 2, 1], [3, 1, 0, 2], [3, 2, 1, 0],
];

const hopfColor = (v: number[]): RGB => {
  const h = (Math.atan2(v[1], v[0]) - Math.atan2(v[3], v[2])) / (2 * Math.PI);
  return hsv(h, 0.62, 0.96);
};

interface SixHundredCellData {
  verts: number[][];
  adj: number[][];
  edges: [number, number][];
}

function sixHundredCellData(): SixHundredCellData {
  const phi = (1 + Math.sqrt(5)) / 2;
  const a = phi / 2;
  const b = 0.5;
  const c = 1 / (2 * phi);
  const verts: number[][] = [];
  for (let k = 0; k < 4; k++) for (const s of [1, -1]) {
    const v = [0, 0, 0, 0];
    v[k] = s;
    verts.push(v);
  }
  for (const s0 of [0.5, -0.5]) for (const s1 of [0.5, -0.5]) for (const s2 of [0.5, -0.5]) for (const s3 of [0.5, -0.5]) {
    verts.push([s0, s1, s2, s3]);
  }
  for (const perm of EVEN_PERMS_4) {
    for (const s0 of [1, -1]) for (const s1 of [1, -1]) for (const s2 of [1, -1]) {
      const vals = [s0 * a, s1 * b, s2 * c, 0];
      const v = [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) v[perm[i]] = vals[i];
      verts.push(v);
    }
  }
  const adj: number[][] = verts.map(() => []);
  const edges: [number, number][] = [];
  for (let i = 0; i < verts.length; i++) {
    const u = verts[i];
    for (let j = i + 1; j < verts.length; j++) {
      const w = verts[j];
      const dot = u[0] * w[0] + u[1] * w[1] + u[2] * w[2] + u[3] * w[3];
      if (dot > 0.8) {
        adj[i].push(j);
        adj[j].push(i);
        edges.push([i, j]);
      }
    }
  }
  return { verts, adj, edges };
}

/** Regular 600-cell: 120 vertices, 720 edges, 1200 triangular faces on S³. */
export function sixHundredCell(pointsPerEdge: number): PointCloud4D {
  const { verts, adj, edges } = sixHundredCellData();
  const adjSet = adj.map((list) => new Set(list));
  const cols = verts.map(hopfColor);
  const nPts = Math.max(2, Math.min(60, Math.round(pointsPerEdge)));
  const b = new CloudBuilder(edges.length * nPts);
  for (const [i, j] of edges) addSegment(b, verts[i], verts[j], cols[i], cols[j], nPts);
  const cloud = b.build();
  cloud.radius = 1;
  const triangles: number[] = [];
  for (let i = 0; i < verts.length; i++) {
    for (const j of adj[i]) {
      if (j <= i) continue;
      for (const k of adj[j]) {
        if (k > j && adjSet[i].has(k)) triangles.push(i, j, k);
      }
    }
  }
  // 600 tetrahedral cells (4-cliques) for exact GPU cross-sections.
  const tetIdx600: number[][] = [];
  const tetCols600: RGB[] = [];
  for (let a = 0; a < verts.length; a++) {
    const na = adj[a];
    for (let bi = 0; bi < na.length; bi++) {
      const b = na[bi];
      if (b <= a) continue;
      for (let ci = bi + 1; ci < na.length; ci++) {
        const c = na[ci];
        if (c <= b || !adjSet[b].has(c)) continue;
        for (let di = ci + 1; di < na.length; di++) {
          const d = na[di];
          if (d <= c || !adjSet[b].has(d) || !adjSet[c].has(d)) continue;
          tetIdx600.push([a, b, c, d]);
          const cen = [
            (verts[a][0] + verts[b][0] + verts[c][0] + verts[d][0]) * 0.25,
            (verts[a][1] + verts[b][1] + verts[c][1] + verts[d][1]) * 0.25,
            (verts[a][2] + verts[b][2] + verts[c][2] + verts[d][2]) * 0.25,
            (verts[a][3] + verts[b][3] + verts[c][3] + verts[d][3]) * 0.25,
          ];
          tetCols600.push(hopfColor(cen));
        }
      }
    }
  }
  cloud.surface = {
    ...polytopeSurface(verts, cols, triangles, edges.flat()),
    cells: makeCells(verts, tetIdx600, tetCols600),
    sphericalEdges: true,
  };
  return cloud;
}

/** Regular 120-cell (exact combinatorial dual of the 600-cell): 600 vertices, 1200 edges, 720 pentagonal faces. */
export function oneTwentyCell(pointsPerEdge: number): PointCloud4D {
  const { verts: dualVerts, adj } = sixHundredCellData();
  const adjSet = adj.map((list) => new Set(list));

  // Enumerate all 600 tetrahedral cells (4-cliques in the 600-cell).
  const verts: number[][] = [];
  const faceToCells = new Map<string, number[]>();
  const edgeToCells = new Map<string, number[]>();
  const addMap = (map: Map<string, number[]>, key: string, cell: number) => {
    let list = map.get(key);
    if (!list) { list = []; map.set(key, list); }
    list.push(cell);
  };

  for (let a = 0; a < dualVerts.length; a++) {
    const na = adj[a];
    for (let bi = 0; bi < na.length; bi++) {
      const b = na[bi];
      if (b <= a) continue;
      for (let ci = bi + 1; ci < na.length; ci++) {
        const c = na[ci];
        if (c <= b || !adjSet[b].has(c)) continue;
        for (let di = ci + 1; di < na.length; di++) {
          const d = na[di];
          if (d <= c || !adjSet[b].has(d) || !adjSet[c].has(d)) continue;
          const id = verts.length;
          const va = dualVerts[a], vb = dualVerts[b], vc = dualVerts[c], vd = dualVerts[d];
          const sx = va[0] + vb[0] + vc[0] + vd[0];
          const sy = va[1] + vb[1] + vc[1] + vd[1];
          const sz = va[2] + vb[2] + vc[2] + vd[2];
          const sw = va[3] + vb[3] + vc[3] + vd[3];
          const inv = 1 / Math.hypot(sx, sy, sz, sw);
          verts.push([sx * inv, sy * inv, sz * inv, sw * inv]);
          addMap(faceToCells, `${a}:${b}:${c}`, id);
          addMap(faceToCells, `${a}:${b}:${d}`, id);
          addMap(faceToCells, `${a}:${c}:${d}`, id);
          addMap(faceToCells, `${b}:${c}:${d}`, id);
          addMap(edgeToCells, `${a}:${b}`, id);
          addMap(edgeToCells, `${a}:${c}`, id);
          addMap(edgeToCells, `${a}:${d}`, id);
          addMap(edgeToCells, `${b}:${c}`, id);
          addMap(edgeToCells, `${b}:${d}`, id);
          addMap(edgeToCells, `${c}:${d}`, id);
        }
      }
    }
  }

  // Build 1200 edges: pairs of tetrahedral cells sharing a triangular face.
  const edges: [number, number][] = [];
  const cellAdj: Set<number>[] = verts.map(() => new Set());
  for (const pair of faceToCells.values()) {
    if (pair.length === 2) {
      const [u, v] = pair;
      edges.push([u, v]);
      cellAdj[u].add(v);
      cellAdj[v].add(u);
    }
  }

  // Build 720 pentagonal faces (2160 triangles): 5 cells around each 600-cell edge, ordered cyclically.
  const triangles: number[] = [];
  const pentagons: number[][] = [];
  for (const ring of edgeToCells.values()) {
    if (ring.length !== 5) continue;
    const ordered = [ring[0]];
    let prev = -1;
    let cur = ring[0];
    while (ordered.length < 5) {
      const next = ring.find((x) => x !== cur && x !== prev && cellAdj[cur].has(x));
      if (next === undefined) break;
      ordered.push(next);
      prev = cur;
      cur = next;
    }
    if (ordered.length === 5) {
      pentagons.push(ordered);
      triangles.push(
        ordered[0], ordered[1], ordered[2],
        ordered[0], ordered[2], ordered[3],
        ordered[0], ordered[3], ordered[4],
      );
    }
  }

  // 120 dodecahedral cells × 36 tetrahedra each = 4,320 tets for exact GPU cross-sections.
  const allVerts = verts.concat(dualVerts);
  const cellTets: number[][] = [];
  const cellCols: RGB[] = [];
  const vertToCells = dualVerts.map(() => [] as number[]);
  for (let fi = 0; fi < pentagons.length; fi++) {
    const p = pentagons[fi];
    // Find which dual vertex (600-cell vertex) has highest dot product with this pentagon's centroid.
    const cx = (verts[p[0]][0] + verts[p[1]][0] + verts[p[2]][0] + verts[p[3]][0] + verts[p[4]][0]) * 0.2;
    const cy = (verts[p[0]][1] + verts[p[1]][1] + verts[p[2]][1] + verts[p[3]][1] + verts[p[4]][1]) * 0.2;
    const cz = (verts[p[0]][2] + verts[p[1]][2] + verts[p[2]][2] + verts[p[3]][2] + verts[p[4]][2]) * 0.2;
    const cw = (verts[p[0]][3] + verts[p[1]][3] + verts[p[2]][3] + verts[p[3]][3] + verts[p[4]][3]) * 0.2;
    // Actually each pentagon is incident to the two endpoints of its dual 600-cell edge!
    // We can simply match by dot > 0.78 (max is phi/2 ≈ 0.809 * r_pent ≈ 0.77 for exact vertices).
    const cLen = Math.hypot(cx, cy, cz, cw) || 1;
    const nx = cx / cLen, ny = cy / cLen, nz = cz / cLen, nw = cw / cLen;
    // Sort top 2 dual vertices by dot product.
    let best1 = -1, best2 = -1, d1 = -2, d2 = -2;
    for (let vi = 0; vi < dualVerts.length; vi++) {
      const dv = dualVerts[vi];
      const dot = dv[0] * nx + dv[1] * ny + dv[2] * nz + dv[3] * nw;
      if (dot > d1) { d2 = d1; best2 = best1; d1 = dot; best1 = vi; }
      else if (dot > d2) { d2 = dot; best2 = vi; }
    }
    if (best1 >= 0) vertToCells[best1].push(fi);
    if (best2 >= 0) vertToCells[best2].push(fi);
  }
  const baseCenter = verts.length;
  for (let vi = 0; vi < dualVerts.length; vi++) {
    const centerIdx = baseCenter + vi;
    const col = hopfColor(dualVerts[vi]);
    for (const fi of vertToCells[vi]) {
      const p = pentagons[fi];
      cellTets.push(
        [centerIdx, p[0], p[1], p[2]],
        [centerIdx, p[0], p[2], p[3]],
        [centerIdx, p[0], p[3], p[4]],
      );
      cellCols.push(col, col, col);
    }
  }

  const cols = verts.map(hopfColor);
  const nPts = Math.max(2, Math.min(40, Math.round(pointsPerEdge)));
  const b = new CloudBuilder(edges.length * nPts);
  for (const [i, j] of edges) addSegment(b, verts[i], verts[j], cols[i], cols[j], nPts);
  const cloud = b.build();
  cloud.radius = 1;
  cloud.surface = {
    ...polytopeSurface(verts, cols, triangles, edges.flat()),
    cells: makeCells(allVerts, cellTets, cellCols),
    sphericalEdges: true,
  };
  return cloud;
}

/** p-q duoprism: product of a regular p-gon (xy-plane) and q-gon (zw-plane). */
export function duoprism(p: number, q: number, pointsPerEdge: number): PointCloud4D {
  const b = new CloudBuilder();
  const r = 1 / Math.SQRT2;
  const P = (i: number) => [r * Math.cos((2 * Math.PI * i) / p), r * Math.sin((2 * Math.PI * i) / p)];
  const Q = (j: number) => [r * Math.cos((2 * Math.PI * j) / q), r * Math.sin((2 * Math.PI * j) / q)];
  const verts: number[][] = [];
  const cols: RGB[] = [];
  const triangles: number[] = [];
  const edges: number[] = [];
  const idx = (i: number, j: number) => ((i % p) + p) % p * q + ((j % q) + q) % q;
  for (let i = 0; i < p; i++) for (let j = 0; j < q; j++) {
    const a = [...P(i), ...Q(j)];
    const ca = hsv(i / p, 0.7, 1);
    const cb = hsv(0.55 + (0.3 * j) / q, 0.6, 1);
    addSegment(b, a, [...P(i + 1), ...Q(j)], ca, hsv((i + 1) / p, 0.7, 1), pointsPerEdge);
    addSegment(b, a, [...P(i), ...Q(j + 1)], cb, hsv(0.55 + (0.3 * (j + 1)) / q, 0.6, 1), pointsPerEdge);
    verts.push(a);
    cols.push(mix([ca, cb], [1, 1]));
    const v00 = idx(i, j), v10 = idx(i + 1, j), v11 = idx(i + 1, j + 1), v01 = idx(i, j + 1);
    triangles.push(v00, v10, v11, v00, v11, v01);
    edges.push(v00, v10, v00, v01);
  }
  const cloud = b.build();
  cloud.radius = 1;
  cloud.surface = polytopeSurface(verts, cols, triangles, edges);
  return cloud;
}

/** Uniform random points in [-1, 1]^4 (port of `RandomDots4D`). */
export function randomDots(n: number, rng: Rng): PointCloud4D {
  const b = new CloudBuilder(n);
  for (let i = 0; i < n; i++) {
    b.addV([rng.next() * 2 - 1, rng.next() * 2 - 1, rng.next() * 2 - 1, rng.next() * 2 - 1], hsv(rng.next(), 1, 1));
  }
  return b.build();
}
