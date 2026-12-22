import { describe, expect, it } from 'vitest';
import { apply, determinant, dot4, identity, multiply, multiplyInto, transpose, sqrDiff, type Mat4 } from './mat4';
import {
  alignmentDistance, bivector, bivectorPlanes, coordinatePlaneRotation, diagonalOrientation, expm, inFrame, isoclinic, isoclinicDecomposition, isRotation,
  orthonormalize, planeRotation, projectionInfo, projectionMatrices, randomSO3, randomSO4, rotation3D, rotationAngles,
  rotationBetween, rotationTowardHidden, sharedSliceNormal, slerpSO4,
} from './rotation4d';
import { qfromAxisAngle, qmul, qconj, qfromMat3 } from './quaternion';
import { createRng } from './random';

const close = (a: Mat4, b: Mat4, eps = 1e-9) => expect(sqrDiff(a, b)).toBeLessThan(eps);

describe('projection matrices', () => {
  it('are orientation-preserving signed permutations', () => {
    for (const set of ['cyclic', 'substitution'] as const) {
      for (const P of projectionMatrices(set)) {
        expect(isRotation(P)).toBe(true);
        expect(determinant(P)).toBeCloseTo(1);
      }
    }
  });
  it('label the shown and hidden axes like the Unity original', () => {
    expect([0, 1, 2, 3].map((i) => projectionInfo('cyclic', i).label)).toEqual(['XYZ', 'YZW', 'ZWX', 'WXY']);
    expect([0, 1, 2, 3].map((i) => projectionInfo('substitution', i).label)).toEqual(['XYZ', 'WYZ', 'XWZ', 'XYW']);
    expect([0, 1, 2, 3].map((i) => projectionInfo('cyclic', i).hidden)).toEqual([3, 0, 1, 2]);
  });
  it('a rotation applied in a projection frame acts on that projection’s display coordinates', () => {
    const P = projectionMatrices('cyclic')[1];
    const A = rotation3D([0.3, -0.2, 0.9], 0.7);
    const R = randomSO4(createRng(1));
    const R2 = multiply(inFrame(P, A), R);
    close(multiply(P, R2), multiply(A, multiply(P, R)));
  });
});

describe('elementary rotations', () => {
  it('plane rotation turns b toward a', () => {
    const R = planeRotation([1, 0, 0, 0], [0, 0, 0, 1], Math.PI / 2);
    const v = apply(R, [0, 0, 0, 1]);
    expect(v[0]).toBeCloseTo(1);
    expect(v[3]).toBeCloseTo(0);
    expect(isRotation(R)).toBe(true);
  });
  it('coordinatePlaneRotation(i, j) turns e_i toward e_j', () => {
    const v = apply(coordinatePlaneRotation(2, 3, Math.PI / 2), [0, 0, 1, 0]);
    expect(v[3]).toBeCloseTo(1);
  });
  it('rotationTowardHidden brings the hidden axis into view along the drag direction', () => {
    const v = apply(rotationTowardHidden([0, 2, 0], Math.PI / 6), [0, 0, 0, 1]);
    expect(v[1]).toBeCloseTo(0.5);
    expect(v[3]).toBeCloseTo(Math.cos(Math.PI / 6));
  });
  it('rotation3D agrees with quaternion conjugation (isoclinic(q, q))', () => {
    const axis = [0.2, 0.5, -0.4];
    const angle = 1.1;
    close(rotation3D(axis, angle), isoclinic(qfromAxisAngle(axis, angle), qfromAxisAngle(axis, angle)));
  });
  it('qfromMat3 recovers the quaternion of a 3D rotation (up to sign)', () => {
    const q = qfromAxisAngle([1, -2, 0.5], 2.4);
    const R = rotation3D([1, -2, 0.5], 2.4);
    const m3 = [R[0], R[1], R[2], R[4], R[5], R[6], R[8], R[9], R[10]];
    const p = qfromMat3(m3);
    const d = Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3]);
    expect(d).toBeCloseTo(1);
  });
});

describe('isoclinic decomposition', () => {
  it('round-trips random SO(4) elements', () => {
    const rng = createRng(7);
    for (let n = 0; n < 50; n++) {
      const R = randomSO4(rng);
      expect(isRotation(R)).toBe(true);
      const { left, right } = isoclinicDecomposition(R);
      close(isoclinic(left, right), R, 1e-18);
    }
  });
  it('left and right multiplications commute', () => {
    const a = qfromAxisAngle([1, 2, 3], 0.4);
    const b = qfromAxisAngle([-1, 0, 2], 1.3);
    close(multiply(isoclinic(a, [0, 0, 0, 1]), isoclinic([0, 0, 0, 1], b)), multiply(isoclinic([0, 0, 0, 1], b), isoclinic(a, [0, 0, 0, 1])));
  });
  it('isoclinic composes like quaternion multiplication', () => {
    const a = qfromAxisAngle([1, 2, 3], 0.4);
    const b = qfromAxisAngle([-1, 0, 2], 1.3);
    const c = qfromAxisAngle([0, 1, 0], 0.9);
    const d = qfromAxisAngle([3, 1, 1], 2.1);
    close(multiply(isoclinic(a, b), isoclinic(c, d)), isoclinic(qmul(a, c), qmul(b, d)));
    expect(qmul(a, qconj(a))[3]).toBeCloseTo(1);
  });
  it('reports the two rotation angles', () => {
    const R = multiply(coordinatePlaneRotation(0, 1, 0.8), coordinatePlaneRotation(2, 3, 0.3));
    const [t1, t2] = rotationAngles(R);
    expect(t1).toBeCloseTo(0.8);
    expect(t2).toBeCloseTo(0.3);
    const [s1, s2] = rotationAngles(rotation3D([1, 1, 0], 1.2));
    expect(s1).toBeCloseTo(1.2);
    expect(s2).toBeCloseTo(0);
  });
});

describe('spin and utilities', () => {
  it('expm of a bivector is the corresponding plane rotation', () => {
    const omega = [0, 0, 0.7, 0, 0, 0]; // xw-plane
    close(expm(bivector(omega)), coordinatePlaneRotation(0, 3, 0.7), 1e-20);
  });
  it('orthonormalize repairs drift', () => {
    const R = randomSO4(createRng(3));
    const noisy = R.map((v) => v + 1e-4 * Math.sin(v * 1000)) as Mat4;
    const fixed = orthonormalize(noisy);
    expect(isRotation(fixed, 1e-9)).toBe(true);
    expect(sqrDiff(fixed, R)).toBeLessThan(1e-6);
  });
  it('rotationBetween maps from onto to', () => {
    const from = [0.2, -0.4, 0.1, 0.8];
    const to = [-0.5, 0.3, 0.6, 0.2];
    const R = rotationBetween(from, to);
    const n = Math.hypot(...from);
    const v = apply(R, from.map((x) => x / n));
    const m = Math.hypot(...to);
    to.forEach((x, i) => expect(v[i]).toBeCloseTo(x / m));
    expect(isRotation(R)).toBe(true);
  });
  it('alignment distance vanishes only for equal rotations', () => {
    const rng = createRng(11);
    const A = randomSO4(rng);
    expect(alignmentDistance(A, A)).toBeCloseTo(0);
    expect(alignmentDistance(A, randomSO4(rng))).toBeGreaterThan(0.1);
    close(multiply(transpose(A), A), identity());
  });
  it('randomSO3 fixes the w axis', () => {
    const R = randomSO3(createRng(5));
    const v = apply(R, [0, 0, 0, 1]);
    expect(v[3]).toBeCloseTo(1);
  });
  it('slerpSO4 interpolates smoothly along SO(4)', () => {
    const rng = createRng(99);
    const A = randomSO4(rng);
    const B = randomSO4(rng);
    close(slerpSO4(A, B, 0), A, 1e-10);
    close(slerpSO4(A, B, 1), B, 1e-10);
    const mid = slerpSO4(A, B, 0.5);
    expect(isRotation(mid, 1e-7)).toBe(true);
    expect(slerpSO4(identity(), identity(), 0.5)).toEqual(identity());
  });
  it('slerpSO4 handles antipodal/180-degree rotations without NaN', () => {
    const A = identity();
    const B = coordinatePlaneRotation(0, 1, Math.PI);
    const mid = slerpSO4(A, B, 0.5);
    expect(isRotation(mid, 1e-7)).toBe(true);
    for (const x of mid) expect(Number.isFinite(x)).toBe(true);
  });
  it('diagonalOrientation aligns (1,1,1,1)/2 with the w axis', () => {
    const R = diagonalOrientation();
    expect(isRotation(R, 1e-9)).toBe(true);
    const v = apply(R, [0.5, 0.5, 0.5, 0.5]);
    expect(v[0]).toBeCloseTo(0);
    expect(v[1]).toBeCloseTo(0);
    expect(v[2]).toBeCloseTo(0);
    expect(v[3]).toBeCloseTo(1);
  });
  it('reports hiddenSign and sharedSliceNormal accurately', () => {
    expect([0, 1, 2, 3].map((i) => projectionInfo('cyclic', i).hiddenSign)).toEqual([1, -1, 1, -1]);
    expect(sharedSliceNormal('cyclic', 0, 0)).toEqual([0, 0, 0, 1]);
    // In view 1 (y, z, w | -x), the hidden axis of view 0 (+w) sits at display index 2 (+z)!
    expect(sharedSliceNormal('cyclic', 0, 1)).toEqual([0, 0, 1, 0]);
    const out = new Float64Array(16);
    const A = randomSO4(createRng(12));
    const B = randomSO4(createRng(13));
    multiplyInto(out, A, B);
    close(out, multiply(A, B), 1e-18);
  });
  it('extracts exact orthogonal invariant planes of a bivector', () => {
    const simple = bivectorPlanes([0, 0, 1.5, 0, 0, 0])!;
    expect(simple.w1).toBeCloseTo(1.5);
    expect(simple.w2).toBeCloseTo(0);
    expect(Math.abs(dot4(simple.u1, simple.v1))).toBeLessThan(1e-9);
    expect(Math.abs(dot4(simple.u1, simple.u2))).toBeLessThan(1e-9);
    const dbl = bivectorPlanes([1.2, 0.3, 0.5, -0.4, 0.2, 0.8])!;
    expect(dbl.w1).toBeGreaterThanOrEqual(dbl.w2);
    expect(Math.abs(dot4(dbl.u1, dbl.u2))).toBeLessThan(1e-8);
    expect(Math.abs(dot4(dbl.v1, dbl.v2))).toBeLessThan(1e-8);
    expect(bivectorPlanes([0, 0, 0, 0, 0, 0])).toBeNull();
  });
});
