import {
  identity, multiply, transpose, fromRows, zeros, add, scale, type Mat4, type Vec4, dot4, normalize4, determinant,
} from './mat4';
import { qmul, qconj, qnormalize, type Quat } from './quaternion';
import { randomUnitQuaternion, type Rng } from './random';

/** Coordinate names of R⁴, in storage order. */
export const AXES = ['x', 'y', 'z', 'w'] as const;

export type ProjectionSet = 'cyclic' | 'substitution';

/**
 * Each projection shows three of the four coordinates. P maps object coordinates to
 * "display" coordinates whose first three components are drawn and whose fourth is hidden.
 * Both sets are orientation preserving (det P = +1), exactly as in the Unity original
 * (`Manipulator4D.permutationMatrices` / `permutationMatricesAlternative`).
 */
const CYCLIC: Mat4[] = [
  identity(),
  fromRows([[0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [-1, 0, 0, 0]]), // (y, z, w | -x)
  fromRows([[0, 0, 1, 0], [0, 0, 0, 1], [1, 0, 0, 0], [0, 1, 0, 0]]), // (z, w, x | y)
  fromRows([[0, 0, 0, 1], [1, 0, 0, 0], [0, 1, 0, 0], [0, 0, -1, 0]]), // (w, x, y | -z)
];

const SUBSTITUTION: Mat4[] = [
  identity(),
  fromRows([[0, 0, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0], [-1, 0, 0, 0]]), // (w, y, z | -x)
  fromRows([[1, 0, 0, 0], [0, 0, 0, 1], [0, 0, 1, 0], [0, -1, 0, 0]]), // (x, w, z | -y)
  fromRows([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 1], [0, 0, -1, 0]]), // (x, y, w | -z)
];

export function projectionMatrices(set: ProjectionSet): Mat4[] {
  return set === 'cyclic' ? CYCLIC : SUBSTITUTION;
}

export interface ProjectionInfo {
  /** e.g. "XYZ" */
  label: string;
  /** For each displayed axis (screen x, y, z) the object axis index (0..3). */
  shown: [number, number, number];
  /** Object axis index that is hidden in this projection. */
  hidden: number;
  /** Sign of the hidden display coordinate relative to the positive object axis (+1 or -1). */
  hiddenSign: 1 | -1;
}

export function projectionInfo(set: ProjectionSet, i: number): ProjectionInfo {
  const P = projectionMatrices(set)[i];
  const axisOfRow = (r: number) => [0, 1, 2, 3].find((c) => P[r * 4 + c] !== 0)!;
  const shown: [number, number, number] = [axisOfRow(0), axisOfRow(1), axisOfRow(2)];
  const hidden = axisOfRow(3);
  const hiddenSign: 1 | -1 = P[12 + hidden] < 0 ? -1 : 1;
  return { label: shown.map((a) => AXES[a].toUpperCase()).join(''), shown, hidden, hiddenSign };
}

/**
 * Unit normal in `targetView`'s display coordinates corresponding to the hidden axis of `selectedView`.
 * Returns (0, 0, 0, 1) when targetView === selectedView.
 */
export function sharedSliceNormal(set: ProjectionSet, selectedView: number, targetView: number): Vec4 {
  const Ps = projectionMatrices(set);
  const Pdef = Ps[selectedView];
  const Ptgt = Ps[targetView];
  // Object-space normal = P_selected^T * e_w = 4th row of P_selected
  const nObj: Vec4 = [Pdef[12], Pdef[13], Pdef[14], Pdef[15]];
  // Transform into targetView's display frame
  return [
    Ptgt[0] * nObj[0] + Ptgt[1] * nObj[1] + Ptgt[2] * nObj[2] + Ptgt[3] * nObj[3],
    Ptgt[4] * nObj[0] + Ptgt[5] * nObj[1] + Ptgt[6] * nObj[2] + Ptgt[7] * nObj[3],
    Ptgt[8] * nObj[0] + Ptgt[9] * nObj[1] + Ptgt[10] * nObj[2] + Ptgt[11] * nObj[3],
    Ptgt[12] * nObj[0] + Ptgt[13] * nObj[1] + Ptgt[14] * nObj[2] + Ptgt[15] * nObj[3],
  ];
}

/** Conjugate a rotation acting in display coordinates of a projection back to object coordinates: Pᵀ A P. */
export function inFrame(P: Mat4, A: Mat4): Mat4 {
  return multiply(multiply(transpose(P), A), P);
}

/**
 * Rotation by `angle` in the oriented plane spanned by orthonormal a, b, turning b towards a:
 * b ↦ cos θ·b + sin θ·a,  a ↦ cos θ·a − sin θ·b.
 */
export function planeRotation(a: ArrayLike<number>, b: ArrayLike<number>, angle: number): Mat4 {
  const s = Math.sin(angle);
  const c1 = Math.cos(angle) - 1;
  const m = identity();
  for (let r = 0; r < 4; r++) {
    for (let k = 0; k < 4; k++) {
      m[r * 4 + k] += s * (a[r] * b[k] - b[r] * a[k]) + c1 * (a[r] * a[k] + b[r] * b[k]);
    }
  }
  return m;
}

/** Rotation in the coordinate plane (i, j) turning e_i towards e_j. */
export function coordinatePlaneRotation(i: number, j: number, angle: number): Mat4 {
  const ei = [0, 0, 0, 0];
  const ej = [0, 0, 0, 0];
  ei[i] = 1;
  ej[j] = 1;
  return planeRotation(ej, ei, angle);
}

/** 3D rotation about `axis` (in the xyz subspace, w fixed). Right-handed. */
export function rotation3D(axis: ArrayLike<number>, angle: number): Mat4 {
  const n = Math.hypot(axis[0], axis[1], axis[2]);
  if (n < 1e-12 || angle === 0) return identity();
  const x = axis[0] / n, y = axis[1] / n, z = axis[2] / n;
  const c = Math.cos(angle), s = Math.sin(angle), d = 1 - c;
  return fromRows([
    [c + x * x * d, x * y * d - z * s, x * z * d + y * s, 0],
    [y * x * d + z * s, c + y * y * d, y * z * d - x * s, 0],
    [z * x * d - y * s, z * y * d + x * s, c + z * z * d, 0],
    [0, 0, 0, 1],
  ]);
}

/**
 * 4D rotation in the plane spanned by the 3D direction `dir` (w = 0) and the hidden axis e_w,
 * bringing the hidden direction towards `dir`. This is the 4D analogue of the trackball:
 * dragging by v makes the point "facing" from the 4th dimension move along v
 * (`CalcRotation4DByTranslation` in the original).
 */
export function rotationTowardHidden(dir: ArrayLike<number>, angle: number): Mat4 {
  const n = Math.hypot(dir[0], dir[1], dir[2]);
  if (n < 1e-12 || angle === 0) return identity();
  return planeRotation([dir[0] / n, dir[1] / n, dir[2] / n, 0], [0, 0, 0, 1], angle);
}

/** Matrix of x ↦ q·x (quaternion left multiplication; x = (x, y, z, w) ↔ xi + yj + zk + w). */
export function leftMul(q: ArrayLike<number>): Mat4 {
  const m = zeros();
  for (let k = 0; k < 4; k++) {
    const e = [0, 0, 0, 0];
    e[k] = 1;
    const v = qmul(q, e);
    for (let r = 0; r < 4; r++) m[r * 4 + k] = v[r];
  }
  return m;
}

/** Matrix of x ↦ x·q (quaternion right multiplication). */
export function rightMul(q: ArrayLike<number>): Mat4 {
  const m = zeros();
  for (let k = 0; k < 4; k++) {
    const e = [0, 0, 0, 0];
    e[k] = 1;
    const v = qmul(e, q);
    for (let r = 0; r < 4; r++) m[r * 4 + k] = v[r];
  }
  return m;
}

/** x ↦ qL · x · conj(qR) — every element of SO(4) has this form (S³×S³ → SO(4) is a double cover). */
export function isoclinic(qL: ArrayLike<number>, qR: ArrayLike<number>): Mat4 {
  return multiply(leftMul(qL), rightMul(qconj(qR)));
}

/**
 * Inverse of `isoclinic`: returns unit quaternions (qL, qR), determined up to a common sign,
 * with R = isoclinic(qL, qR). Uses the associate matrix (van Elfrinkhof), which is the rank-one
 * matrix qL ⊗ qR in a suitable basis.
 */
export function isoclinicDecomposition(R: Mat4): { left: Quat; right: Quat } {
  // Coefficients: R = Σ_{a,b} qL[a]·qR[b]·B_ab where B_ab = isoclinic(e_a, e_b) (bilinear in qL, qR).
  // Since B_ab form an orthogonal basis of M4(R) with |B_ab|² = 4, the associate matrix is
  // M_ab = <R, B_ab>/4 = qL[a]·qR[b].
  const M: number[][] = [];
  for (let a = 0; a < 4; a++) {
    M.push([]);
    for (let b = 0; b < 4; b++) {
      const ea = [0, 0, 0, 0];
      const eb = [0, 0, 0, 0];
      ea[a] = 1;
      eb[b] = 1;
      const B = isoclinic(ea, eb);
      let s = 0;
      for (let i = 0; i < 16; i++) s += R[i] * B[i];
      M[a].push(s / 4);
    }
  }
  let best = 0;
  let bestNorm = -1;
  for (let a = 0; a < 4; a++) {
    const n = Math.hypot(...M[a]);
    if (n > bestNorm) {
      bestNorm = n;
      best = a;
    }
  }
  const right = qnormalize(M[best]);
  const left = qnormalize([0, 1, 2, 3].map((a) => M[a][0] * right[0] + M[a][1] * right[1] + M[a][2] * right[2] + M[a][3] * right[3]));
  return { left, right };
}

/**
 * The two rotation angles (θ₁ ≥ θ₂ ≥ 0, radians) of R ∈ SO(4): R is a rotation by θ₁ in some plane
 * and by θ₂ in the orthogonal plane. θ₂ = 0 means a simple (3D-like) rotation; θ₁ = θ₂ means isoclinic.
 */
export function rotationAngles(R: Mat4): [number, number] {
  const { left, right } = isoclinicDecomposition(R);
  const a = Math.acos(Math.max(-1, Math.min(1, left[3])));
  const b = Math.acos(Math.max(-1, Math.min(1, right[3])));
  const t1 = Math.abs(a + b);
  const t2 = Math.abs(a - b);
  const wrap = (t: number) => (t > Math.PI ? 2 * Math.PI - t : t);
  const angles = [wrap(t1), wrap(t2)].sort((x, y) => y - x);
  return [angles[0], angles[1]];
}

/** Uniform (Haar) random element of SO(4). */
export function randomSO4(rng: Rng): Mat4 {
  return isoclinic(randomUnitQuaternion(rng), randomUnitQuaternion(rng));
}

/** Uniform random 3D rotation (w fixed). */
export function randomSO3(rng: Rng): Mat4 {
  const q = randomUnitQuaternion(rng);
  return isoclinic(q, q);
}

/** Random rotation in SO(2)×SO(2) acting on the xy- and zw-planes. */
export function randomXYZW(rng: Rng): Mat4 {
  return multiply(coordinatePlaneRotation(0, 1, rng.next() * 2 * Math.PI), coordinatePlaneRotation(2, 3, rng.next() * 2 * Math.PI));
}

/** Coordinate planes in the order used for angular velocities (as in `AutoRotator`). */
export const PLANES: ReadonlyArray<[number, number]> = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
export const PLANE_LABELS = PLANES.map(([i, j]) => `${AXES[i]}${AXES[j]}`);

/** Skew-symmetric generator from six plane angular velocities. */
export function bivector(omega: ArrayLike<number>): Mat4 {
  const B = zeros();
  PLANES.forEach(([i, j], k) => {
    B[i * 4 + j] = -omega[k];
    B[j * 4 + i] = omega[k];
  });
  return B;
}

/** Matrix exponential of a (small or moderate) matrix by scaling and squaring + Taylor series. */
export function expm(A: Mat4): Mat4 {
  let norm = 0;
  for (let i = 0; i < 16; i++) norm = Math.max(norm, Math.abs(A[i]));
  const sq = Math.max(0, Math.ceil(Math.log2(norm * 4 + 1e-300)) + 1);
  const As = scale(A, 1 / 2 ** sq);
  let term = identity();
  let sum = identity();
  for (let k = 1; k <= 12; k++) {
    term = scale(multiply(term, As), 1 / k);
    sum = add(sum, term);
  }
  for (let i = 0; i < sq; i++) sum = multiply(sum, sum);
  return sum;
}

/** Re-orthonormalize (Gram–Schmidt on columns) to keep a rotation in SO(4) despite rounding drift. */
export function orthonormalize(R: Mat4): Mat4 {
  const cols: Vec4[] = [0, 1, 2, 3].map((c) => [R[c], R[4 + c], R[8 + c], R[12 + c]] as Vec4);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < i; j++) {
      const d = dot4(cols[i], cols[j]);
      for (let k = 0; k < 4; k++) cols[i][k] -= d * cols[j][k];
    }
    cols[i] = normalize4(cols[i]);
  }
  const out = zeros();
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) out[r * 4 + c] = cols[c][r];
  return out;
}

/**
 * Rotation taking unit vector `from` to unit vector `to` in the plane they span (composition of two
 * reflections, as in `PVPManager2.SetRotation`). Identity when from ≈ to.
 */
export function rotationBetween(from: ArrayLike<number>, to: ArrayLike<number>): Mat4 {
  const f = normalize4(from);
  const t = normalize4(to);
  const mid = normalize4([f[0] + t[0], f[1] + t[1], f[2] + t[2], f[3] + t[3]]);
  const reflect = (v: Vec4, n: Vec4): Vec4 => {
    const d = 2 * dot4(v, n);
    return [v[0] - d * n[0], v[1] - d * n[1], v[2] - d * n[2], v[3] - d * n[3]];
  };
  const m = zeros();
  for (let i = 0; i < 4; i++) {
    const e: Vec4 = [0, 0, 0, 0];
    e[i] = 1;
    const v = reflect(reflect(e, f), mid);
    for (let r = 0; r < 4; r++) m[r * 4 + i] = v[r];
  }
  return m;
}

/** Mirror image (chirality flip) of the object: negates the w coordinate. */
export const MIRROR: Mat4 = fromRows([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, -1]]);

export function isRotation(R: Mat4, eps = 1e-6): boolean {
  const RtR = multiply(transpose(R), R);
  const I = identity();
  for (let i = 0; i < 16; i++) if (Math.abs(RtR[i] - I[i]) > eps) return false;
  return Math.abs(determinant(R) - 1) < eps;
}

/** Squared distance used by the alignment task: ‖Bᵀ A − I‖²_F (= ‖A − B‖²_F for rotations). */
export function alignmentDistance(A: Mat4, B: Mat4): number {
  const C = multiply(transpose(B), A);
  let s = 0;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) s += (C[r * 4 + c] - (r === c ? 1 : 0)) ** 2;
  return s;
}

/** Geodesic-ish angle (degrees) between two rotations, from the largest rotation angle of Bᵀ A. */
export function rotationDifferenceDegrees(A: Mat4, B: Mat4): number {
  return (rotationAngles(multiply(transpose(B), A))[0] * 180) / Math.PI;
}

/** Shortest geodesic power q^t of a unit quaternion. */
function qpow(q: Quat, t: number): Quat {
  const w = Math.max(-1, Math.min(1, q[3]));
  const theta = Math.acos(w);
  const s = Math.hypot(q[0], q[1], q[2]);
  if (s < 1e-10) {
    return w < 0 ? [Math.sin(Math.PI * t), 0, 0, Math.cos(Math.PI * t)] : [0, 0, 0, 1];
  }
  const nt = theta * t;
  const k = Math.sin(nt) / s;
  return [q[0] * k, q[1] * k, q[2] * k, Math.cos(nt)];
}

/** Smooth geodesic interpolation in SO(4) using the double cover S³ × S³. */
export function slerpSO4(A: Mat4, B: Mat4, t: number): Mat4 {
  if (t <= 0) return orthonormalize(A);
  if (t >= 1) return orthonormalize(B);
  const D = multiply(transpose(A), B);
  let { left, right } = isoclinicDecomposition(D);
  if (left[3] + right[3] < 0) {
    left = [-left[0], -left[1], -left[2], -left[3]];
    right = [-right[0], -right[1], -right[2], -right[3]];
  }
  return orthonormalize(multiply(A, isoclinic(qpow(left, t), qpow(right, t))));
}

/** Aligns the main diagonal (1, 1, 1, 1) with the w-axis (classic vertex-first 4D slice). */
export function diagonalOrientation(): Mat4 {
  return rotationBetween([0.5, 0.5, 0.5, 0.5], [0, 0, 0, 1]);
}

/** Balanced 45° tilt in both xw and yz planes. */
export function isoclinicTiltOrientation(): Mat4 {
  return multiply(coordinatePlaneRotation(0, 3, Math.PI / 4), coordinatePlaneRotation(1, 2, Math.PI / 4));
}

export interface InvariantPlanes {
  u1: Vec4;
  v1: Vec4;
  u2: Vec4;
  v2: Vec4;
  w1: number;
  w2: number;
}

/**
 * Exact orthogonal invariant rotation planes of a skew-symmetric 4D bivector `omega = [xy, xz, xw, yz, yw, zw]`.
 * Uses the exact invariants w₁²+w₂² = Σω² and w₁w₂ = |Pf(B)| so (M − w₂²I) projects onto the w₁ plane directly.
 */
export function bivectorPlanes(omega: ArrayLike<number>): InvariantPlanes | null {
  const s2 =
    omega[0] * omega[0] + omega[1] * omega[1] + omega[2] * omega[2] +
    omega[3] * omega[3] + omega[4] * omega[4] + omega[5] * omega[5];
  if (s2 < 1e-12) return null;
  const pf = Math.abs(omega[0] * omega[5] - omega[1] * omega[4] + omega[2] * omega[3]);
  const sum = Math.sqrt(Math.max(0, s2 + 2 * pf));
  const diff = Math.sqrt(Math.max(0, s2 - 2 * pf));
  const w1 = (sum + diff) * 0.5;
  const w2 = (sum - diff) * 0.5;
  const B = bivector(omega);
  const M = multiply(transpose(B), B);
  const mulB = (v: Vec4): Vec4 => [
    B[0] * v[0] + B[1] * v[1] + B[2] * v[2] + B[3] * v[3],
    B[4] * v[0] + B[5] * v[1] + B[6] * v[2] + B[7] * v[3],
    B[8] * v[0] + B[9] * v[1] + B[10] * v[2] + B[11] * v[3],
    B[12] * v[0] + B[13] * v[1] + B[14] * v[2] + B[15] * v[3],
  ];

  // Pick u1 from the column of (M - w2^2 I) with largest norm; for isoclinic (w1 ≈ w2), pick e_0.
  let u1: Vec4 = [1, 0, 0, 0];
  if (w1 - w2 > 1e-6) {
    const w2sq = w2 * w2;
    let bestNorm = -1;
    for (let c = 0; c < 4; c++) {
      const col: Vec4 = [M[c], M[4 + c], M[8 + c], M[12 + c]];
      col[c] -= w2sq;
      const n = Math.hypot(col[0], col[1], col[2], col[3]);
      if (n > bestNorm) {
        bestNorm = n;
        u1 = [col[0] / n, col[1] / n, col[2] / n, col[3] / n];
      }
    }
  }
  const bu1 = mulB(u1);
  const v1 = normalize4(bu1);

  // Build u2 orthogonal to {u1, v1}.
  let u2: Vec4 = [0, 0, 1, 0];
  let bestOrth = -1;
  for (let k = 0; k < 4; k++) {
    const e: Vec4 = [0, 0, 0, 0];
    e[k] = 1;
    const d1 = dot4(e, u1), d2 = dot4(e, v1);
    const o: Vec4 = [e[0] - d1 * u1[0] - d2 * v1[0], e[1] - d1 * u1[1] - d2 * v1[1], e[2] - d1 * u1[2] - d2 * v1[2], e[3] - d1 * u1[3] - d2 * v1[3]];
    const n = Math.hypot(o[0], o[1], o[2], o[3]);
    if (n > bestOrth) {
      bestOrth = n;
      u2 = [o[0] / n, o[1] / n, o[2] / n, o[3] / n];
    }
  }
  let v2: Vec4;
  if (w2 > 1e-6) {
    v2 = normalize4(mulB(u2));
  } else {
    // Orthogonal complement of {u1, v1, u2}
    v2 = [0, 0, 0, 1];
    let bestV = -1;
    for (let k = 0; k < 4; k++) {
      const e: Vec4 = [0, 0, 0, 0];
      e[k] = 1;
      const d1 = dot4(e, u1), d2 = dot4(e, v1), d3 = dot4(e, u2);
      const o: Vec4 = [
        e[0] - d1 * u1[0] - d2 * v1[0] - d3 * u2[0],
        e[1] - d1 * u1[1] - d2 * v1[1] - d3 * u2[1],
        e[2] - d1 * u1[2] - d2 * v1[2] - d3 * u2[2],
        e[3] - d1 * u1[3] - d2 * v1[3] - d3 * u2[3],
      ];
      const n = Math.hypot(o[0], o[1], o[2], o[3]);
      if (n > bestV) {
        bestV = n;
        v2 = [o[0] / n, o[1] / n, o[2] / n, o[3] / n];
      }
    }
  }
  return { u1, v1, u2, v2, w1, w2 };
}

/** Shortcut used by the Lab (`SqrDist`), kept public for tests. */
export { qnormalize as normalizeQuat };
