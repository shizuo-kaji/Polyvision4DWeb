/**
 * 4×4 real matrices stored row-major in a Float64Array.
 * Points are column vectors: p' = M p.
 */
export type Mat4 = Float64Array;
export type Vec4 = [number, number, number, number];
export type Vec3 = [number, number, number];

export function identity(): Mat4 {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

export function zeros(): Mat4 {
  return new Float64Array(16);
}

export function clone(a: Mat4): Mat4 {
  return new Float64Array(a);
}

export function copy(out: Mat4, a: Mat4): Mat4 {
  out.set(a);
  return out;
}

export function fromRows(rows: ArrayLike<ArrayLike<number>>): Mat4 {
  const m = new Float64Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) m[r * 4 + c] = rows[r][c];
  return m;
}

export function fromArray(values: ArrayLike<number>): Mat4 {
  if (values.length !== 16) throw new Error('Mat4 needs 16 values');
  return new Float64Array(Array.from(values));
}

export function get(m: Mat4, r: number, c: number): number {
  return m[r * 4 + c];
}

export function row(m: Mat4, r: number): Vec4 {
  return [m[r * 4], m[r * 4 + 1], m[r * 4 + 2], m[r * 4 + 3]];
}

export function col(m: Mat4, c: number): Vec4 {
  return [m[c], m[4 + c], m[8 + c], m[12 + c]];
}

export function multiply(a: Mat4, b: Mat4, out: Mat4 = new Float64Array(16)): Mat4 {
  const t = out === a || out === b ? new Float64Array(16) : out;
  for (let r = 0; r < 4; r++) {
    const a0 = a[r * 4], a1 = a[r * 4 + 1], a2 = a[r * 4 + 2], a3 = a[r * 4 + 3];
    for (let c = 0; c < 4; c++) {
      t[r * 4 + c] = a0 * b[c] + a1 * b[4 + c] + a2 * b[8 + c] + a3 * b[12 + c];
    }
  }
  if (t !== out) out.set(t);
  return out;
}

/** Zero-allocation matrix multiply: out = a · b (safe when out aliases a or b). */
export function multiplyInto(out: Mat4, a: Mat4, b: Mat4): Mat4 {
  return multiply(a, b, out);
}

/** Product of several matrices, left to right. */
export function mul(...ms: Mat4[]): Mat4 {
  let acc = identity();
  for (const m of ms) acc = multiply(acc, m);
  return acc;
}

export function transpose(a: Mat4, out: Mat4 = new Float64Array(16)): Mat4 {
  const t = out === a ? new Float64Array(16) : out;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) t[c * 4 + r] = a[r * 4 + c];
  if (t !== out) out.set(t);
  return out;
}

export function apply(m: Mat4, v: ArrayLike<number>): Vec4 {
  const out: Vec4 = [0, 0, 0, 0];
  for (let r = 0; r < 4; r++) {
    out[r] = m[r * 4] * v[0] + m[r * 4 + 1] * v[1] + m[r * 4 + 2] * v[2] + m[r * 4 + 3] * v[3];
  }
  return out;
}

export function add(a: Mat4, b: Mat4): Mat4 {
  const out = new Float64Array(16);
  for (let i = 0; i < 16; i++) out[i] = a[i] + b[i];
  return out;
}

export function scale(a: Mat4, s: number): Mat4 {
  const out = new Float64Array(16);
  for (let i = 0; i < 16; i++) out[i] = a[i] * s;
  return out;
}

export function trace(a: Mat4): number {
  return a[0] + a[5] + a[10] + a[15];
}

function det3(a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number): number {
  return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
}

export function determinant(m: Mat4): number {
  let d = 0;
  for (let c = 0; c < 4; c++) {
    const cols = [0, 1, 2, 3].filter((k) => k !== c);
    const minor = det3(
      m[4 + cols[0]], m[4 + cols[1]], m[4 + cols[2]],
      m[8 + cols[0]], m[8 + cols[1]], m[8 + cols[2]],
      m[12 + cols[0]], m[12 + cols[1]], m[12 + cols[2]],
    );
    d += (c % 2 === 0 ? 1 : -1) * m[c] * minor;
  }
  return d;
}

/** Squared Frobenius norm of (a - b). */
export function sqrDiff(a: Mat4, b: Mat4): number {
  let s = 0;
  for (let i = 0; i < 16; i++) s += (a[i] - b[i]) ** 2;
  return s;
}

export function isFiniteMat(m: Mat4): boolean {
  for (let i = 0; i < 16; i++) if (!Number.isFinite(m[i])) return false;
  return true;
}

/** Column-major Float32 copy, ready for WebGL uniforms / THREE.Matrix4.fromArray. */
export function toColumnMajor(m: Mat4, out: Float32Array = new Float32Array(16)): Float32Array {
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out[c * 4 + r] = m[r * 4 + c];
  return out;
}

export function dot4(a: ArrayLike<number>, b: ArrayLike<number>): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}

export function normalize4(v: ArrayLike<number>): Vec4 {
  const n = Math.hypot(v[0], v[1], v[2], v[3]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n, v[3] / n];
}

export function format(m: Mat4, digits = 3): string[][] {
  const rows: string[][] = [];
  for (let r = 0; r < 4; r++) {
    rows.push([0, 1, 2, 3].map((c) => {
      const v = m[r * 4 + c];
      const s = (Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v).toFixed(digits);
      return s.startsWith('-') ? s : `\u2007${s}`;
    }));
  }
  return rows;
}
