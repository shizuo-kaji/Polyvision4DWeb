/** A 4D point cloud: interleaved xyzw positions and normalized RGB colors. */
export interface PointCloud4D {
  positions: Float32Array; // 4 * count
  colors: Uint8Array; // 3 * count
  count: number;
  /** Max Euclidean norm of the points (used to normalize every object to the unit 4-ball). */
  radius: number;
  /** Optional connected surface, alongside the original point samples. */
  surface?: SurfaceMesh4D;
}

export interface CellMesh4D {
  /** Vertex positions (xyzw × nVerts). */
  positions: Float32Array;
  /** 4 vertex indices per tetrahedron (4 × nTets). */
  tets: Uint32Array;
  /** RGB color (0..255) per tetrahedron (3 × nTets). */
  cellColors: Uint8Array;
}

export interface SurfaceMesh4D {
  positions: Float32Array; // xyzw; may share the cloud's positions
  colors: Uint8Array; // RGB
  triangles: Uint32Array;
  /** Structural edges or a sparse parameter grid, without triangulation diagonals. */
  edges: Uint32Array;
  /** Optional watertight tetrahedral decomposition of the 3-cell boundary for exact GPU cross-sections. */
  cells?: CellMesh4D;
  /** True when vertices lie on a sphere and edges should be subdivided along great circles in stereographic mode. */
  sphericalEdges?: boolean;
}

export type RGB = [number, number, number];

/** Growable builder for point clouds. Colors are given in [0, 1]. */
export class CloudBuilder {
  private pos: Float32Array;
  private col: Uint8Array;
  private n = 0;

  constructor(capacity = 4096) {
    this.pos = new Float32Array(Math.max(4, capacity) * 4);
    this.col = new Uint8Array(Math.max(4, capacity) * 3);
  }

  get count(): number {
    return this.n;
  }

  private grow(min: number) {
    let cap = this.pos.length / 4;
    if (min <= cap) return;
    while (cap < min) cap *= 2;
    const p = new Float32Array(cap * 4);
    p.set(this.pos);
    const c = new Uint8Array(cap * 3);
    c.set(this.col);
    this.pos = p;
    this.col = c;
  }

  add(x: number, y: number, z: number, w: number, r: number, g: number, b: number): void {
    if (this.n * 4 + 4 > this.pos.length) this.grow(this.n + 1);
    const i = this.n++;
    this.pos[i * 4] = x;
    this.pos[i * 4 + 1] = y;
    this.pos[i * 4 + 2] = z;
    this.pos[i * 4 + 3] = w;
    this.col[i * 3] = clampByte(r);
    this.col[i * 3 + 1] = clampByte(g);
    this.col[i * 3 + 2] = clampByte(b);
  }

  addV(p: ArrayLike<number>, c: ArrayLike<number>): void {
    this.add(p[0], p[1], p[2], p[3], c[0], c[1], c[2]);
  }

  build(): PointCloud4D {
    const positions = this.pos.slice(0, this.n * 4);
    const colors = this.col.slice(0, this.n * 3);
    return { positions, colors, count: this.n, radius: computeRadius(positions) };
  }
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v * 255)));
}

export function computeRadius(positions: Float32Array): number {
  let r2 = 0;
  for (let i = 0; i < positions.length; i += 4) {
    const s = positions[i] ** 2 + positions[i + 1] ** 2 + positions[i + 2] ** 2 + positions[i + 3] ** 2;
    if (Number.isFinite(s) && s > r2) r2 = s;
  }
  return Math.sqrt(r2) || 1;
}

export function merge(...clouds: PointCloud4D[]): PointCloud4D {
  const count = clouds.reduce((s, c) => s + c.count, 0);
  const positions = new Float32Array(count * 4);
  const colors = new Uint8Array(count * 3);
  let o = 0;
  for (const c of clouds) {
    positions.set(c.positions, o * 4);
    colors.set(c.colors, o * 3);
    o += c.count;
  }
  return { positions, colors, count, radius: computeRadius(positions) };
}

export function hsv(h: number, s: number, v: number): RGB {
  h = ((h % 1) + 1) % 1;
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  switch (i % 6) {
    case 0: return [v, t, p];
    case 1: return [q, v, p];
    case 2: return [p, v, t];
    case 3: return [p, q, v];
    case 4: return [t, p, v];
    default: return [v, p, q];
  }
}

/** Position-dependent color that stays readable on dark backgrounds (for points in [-1, 1]^4). */
export function positionColor(x: number, y: number, z: number, w: number): RGB {
  const c = (v: number) => Math.max(0.12, Math.min(1, v));
  return [
    c(0.55 + 0.4 * x - 0.1 * (y + z) + 0.15 * w),
    c(0.55 + 0.4 * y - 0.1 * (x + z) + 0.15 * w),
    c(0.55 + 0.4 * z - 0.1 * (x + y) - 0.2 * w),
  ];
}
