import { CloudBuilder, hsv, type PointCloud4D, type RGB } from './cloud';
import type { Rng } from '../math/random';
import { gridSurface } from './mesh';

const TAU = Math.PI * 2;

/** Grid colouring used by the original surface generators: (u, v, 1) with white grid lines. */
function gridColor(i: number, j: number, n: number, m: number, lines: number): RGB {
  if (lines > 0 && (i % lines === 0 || j % lines === 0)) return [1, 1, 1];
  return [0.25 + 0.75 * (i / n), 0.25 + 0.75 * (j / m), 1];
}

/** Klein bottle embedded in R⁴ (port of `KleinBottle.kleinbottle2`, R = 0.25, P = 1, ε = 0.25). */
export function kleinBottle(n: number, gridLines: number): PointCloud4D {
  // The reflected seam has a half-period shift; an even grid closes it exactly.
  n = Math.max(4, Math.round(n / 2) * 2);
  const R = 0.25;
  const P = 1;
  const eps = 0.25;
  const b = new CloudBuilder(n * n);
  const surfaceColors = new Uint8Array(n * n * 3);
  for (let i = 0; i < n; i++) {
    const u = (TAU * i) / n;
    for (let j = 0; j < n; j++) {
      const v = (TAU * j) / n;
      const cu2 = Math.cos(u / 2), su2 = Math.sin(u / 2);
      const p = [
        R * (cu2 * Math.cos(v) - su2 * Math.sin(2 * v)),
        R * (su2 * Math.cos(v) + cu2 * Math.sin(2 * v)),
        P * Math.cos(u) * (1 + eps * Math.sin(v)),
        P * Math.sin(u) * (1 + eps * Math.sin(v)),
      ];
      // Same axis assignment as the Unity scene: (z, x, w | y).
      b.addV([p[2], p[0], p[3], p[1]], gridColor(i, j, n, n, gridLines));
      surfaceColors.set(gridColor(i, j, n, n, 0).map((c) => Math.round(c * 255)), (i * n + j) * 3);
    }
  }
  const cloud = b.build();
  cloud.surface = gridSurface(cloud, n, true, surfaceColors);
  return cloud;
}

/** Real projective plane via the Veronese-type map S² → R⁴ (port of Pcx4D `RP2`). */
export function projectivePlane(n: number, gridLines: number, elongation = 1): PointCloud4D {
  const b = new CloudBuilder(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = (i * Math.PI) / n;
      const y = (j * Math.PI) / n;
      const t = [Math.cos(x) * Math.sin(y) * elongation, Math.sin(x) * Math.sin(y), Math.cos(y)];
      const q = [t[0] * t[1], t[0] * t[2], t[1] * t[1] - t[2] * t[2], 2 * t[1] * t[2]];
      b.addV(q, gridColor(i, j, n, n, gridLines));
    }
  }
  return b.build();
}

/** Flat Clifford torus S¹(1/√2) × S¹(1/√2) ⊂ S³. */
export function cliffordTorus(n: number, gridLines: number): PointCloud4D {
  const r = Math.SQRT1_2;
  const b = new CloudBuilder(n * n);
  const surfaceColors = new Uint8Array(n * n * 3);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const u = (TAU * i) / n;
      const v = (TAU * j) / n;
      const c: RGB = gridLines > 0 && (i % gridLines === 0 || j % gridLines === 0) ? [1, 1, 1] : hsv(i / n, 0.55, 0.65 + 0.35 * Math.cos(v) ** 2);
      b.add(r * Math.cos(u), r * Math.sin(u), r * Math.cos(v), r * Math.sin(v), ...c);
      surfaceColors.set(hsv(i / n, 0.55, 0.65 + 0.35 * Math.cos(v) ** 2).map((x) => Math.round(x * 255)), (i * n + j) * 3);
    }
  }
  const cloud = b.build();
  cloud.surface = gridSurface(cloud, n, false, surfaceColors);
  return cloud;
}

/**
 * Hopf fibration: great circles of S³ over a set of base points on S².
 * Fibres over a latitude/longitude grid of the base sphere, coloured by base point.
 */
export function hopfFibration(fibres: number, pointsPerFibre: number): PointCloud4D {
  const b = new CloudBuilder(fibres * pointsPerFibre);
  const rings = Math.max(2, Math.round(Math.sqrt(fibres / 2)));
  const base: [number, number][] = [];
  for (let r = 1; r < rings; r++) {
    const theta = (Math.PI * r) / rings;
    const count = Math.max(3, Math.round((fibres / rings) * Math.sin(theta) * 1.4));
    for (let k = 0; k < count; k++) base.push([theta, (TAU * k) / count + r * 0.37]);
  }
  for (const [theta, phi] of base) {
    // Base point (θ, φ) on S²; fibre = {(cos(θ/2)e^{i(ψ+φ)}, sin(θ/2)e^{iψ})}.
    const ct = Math.cos(theta / 2);
    const st = Math.sin(theta / 2);
    const col = hsv(phi / TAU, 0.35 + 0.65 * Math.sin(theta), 1);
    for (let k = 0; k < pointsPerFibre; k++) {
      const psi = (TAU * k) / pointsPerFibre;
      b.add(ct * Math.cos(psi + phi), ct * Math.sin(psi + phi), st * Math.cos(psi), st * Math.sin(psi), ...col);
    }
  }
  return b.build();
}

/** Uniform random points on the unit 3-sphere, coloured by Hopf base point. */
export function threeSphere(n: number, rng: Rng): PointCloud4D {
  const b = new CloudBuilder(n);
  for (let i = 0; i < n; i++) {
    const v = [rng.gaussian(), rng.gaussian(), rng.gaussian(), rng.gaussian()];
    const r = Math.hypot(...v);
    const p = v.map((x) => x / r);
    const z1 = Math.hypot(p[0], p[1]);
    const arg = Math.atan2(p[1], p[0]) - Math.atan2(p[3], p[2]);
    b.addV(p, hsv(arg / TAU, 0.8, 0.45 + 0.55 * z1));
  }
  return b.build();
}

/** A Swiss roll in xz extended by two flat directions y, w (port of `SwissRoll4D`). */
export function swissRoll4D(n: number, rng: Rng): PointCloud4D {
  const b = new CloudBuilder(n);
  for (let i = 0; i < n; i++) {
    const x = rng.next();
    const s = x * 2 + 1;
    const wx = 0.5 * s * Math.cos(TAU * s);
    const wy = 0.5 * s * Math.sin(TAU * s);
    b.addV([wx, rng.next() * 2 - 1, wy, rng.next() * 2 - 1], hsv(x, 1, 1));
  }
  return b.build();
}
