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
  const evalPt = (x: number, y: number): [number, number, number, number] => {
    const t0 = Math.cos(x) * Math.sin(y) * elongation;
    const t1 = Math.sin(x) * Math.sin(y);
    const t2 = Math.cos(y);
    return [t0 * t1, t0 * t2, t1 * t1 - t2 * t2, 2 * t1 * t2];
  };
  const b = new CloudBuilder(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const q = evalPt((i * Math.PI) / n, (j * Math.PI) / n);
      b.addV(q, gridColor(i, j, n, n, gridLines));
    }
  }
  const cloud = b.build();
  const s = n + 1;
  const sb = new CloudBuilder(s * s);
  const triangles: number[] = [];
  const edges: number[] = [];
  const step = Math.max(1, Math.round(n / 14));
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n; j++) {
      sb.addV(evalPt((i * Math.PI) / n, (j * Math.PI) / n), gridColor(i, j, n, n, 0));
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * s + j, bb = (i + 1) * s + j, c = (i + 1) * s + (j + 1), d = i * s + (j + 1);
      triangles.push(a, bb, c, a, c, d);
      if (j % step === 0) edges.push(a, bb);
      if (i % step === 0) edges.push(a, d);
    }
  }
  const sCloud = sb.build();
  cloud.radius = Math.max(cloud.radius, sCloud.radius);
  cloud.surface = {
    positions: sCloud.positions,
    colors: sCloud.colors,
    triangles: Uint32Array.from(triangles),
    edges: Uint32Array.from(edges),
  };
  return cloud;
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

/**
 * 4D topological link: a 2-sphere S² in xyz linked with a thickened circle S¹ in the xw-plane.
 * Strictly disjoint in ℝ⁴ (min distance > 0.25 for ringRadius ∈ [0.28, 0.64]) yet linking number = 1.
 */
export function linkedSphereCircle(n: number, ringRadius = 0.52): PointCloud4D {
  const R = 0.72;
  const r = Math.max(0.28, Math.min(0.64, ringRadius));
  const tube = 0.055;
  const nu = Math.max(16, Math.round(n * 0.6));
  const nv = Math.max(24, n);
  const nt = Math.max(36, n);
  const ns = 12;

  const sb = new CloudBuilder((nu + 1) * nv + nt * ns);
  const triangles: number[] = [];
  const edges: number[] = [];

  // S² in xyz (w = 0)
  const suStep = Math.max(1, Math.round(nu / 10));
  const svStep = Math.max(1, Math.round(nv / 14));
  for (let i = 0; i <= nu; i++) {
    const u = (Math.PI * i) / nu;
    const sinU = Math.sin(u), cosU = Math.cos(u);
    for (let j = 0; j < nv; j++) {
      const v = (TAU * j) / nv;
      const t = i / nu;
      const col: RGB = [0.22 + 0.2 * t, 0.72 + 0.2 * Math.sin(v) * 0.5, 1.0];
      sb.add(R * sinU * Math.cos(v), R * cosU, R * sinU * Math.sin(v), 0, ...col);
    }
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const jn = (j + 1) % nv;
      const a = i * nv + j, bb = (i + 1) * nv + j, c = (i + 1) * nv + jn, d = i * nv + jn;
      triangles.push(a, bb, c, a, c, d);
      if (i % suStep === 0 && i > 0) edges.push(a, d);
      if (j % svStep === 0) edges.push(a, bb);
    }
  }

  // S¹ tube in xw-plane centered at (R, 0, 0, 0)
  const base = (nu + 1) * nv;
  const tStep = Math.max(1, Math.round(nt / 18));
  for (let i = 0; i < nt; i++) {
    const t = (TAU * i) / nt;
    const cx = R + r * Math.cos(t);
    const cw = r * Math.sin(t);
    const col = hsv(0.06 + 0.08 * Math.sin(t), 0.85, 1);
    for (let j = 0; j < ns; j++) {
      const s = (TAU * j) / ns;
      sb.add(cx, tube * Math.cos(s), tube * Math.sin(s), cw, ...col);
    }
  }
  for (let i = 0; i < nt; i++) {
    const inxt = (i + 1) % nt;
    for (let j = 0; j < ns; j++) {
      const jn = (j + 1) % ns;
      const a = base + i * ns + j, bb = base + inxt * ns + j, c = base + inxt * ns + jn, d = base + i * ns + jn;
      triangles.push(a, bb, c, a, c, d);
      if (j % 3 === 0) edges.push(a, bb);
      if (i % tStep === 0) edges.push(a, d);
    }
  }

  const cloud = sb.build();
  cloud.surface = {
    positions: cloud.positions,
    colors: cloud.colors,
    triangles: Uint32Array.from(triangles),
    edges: Uint32Array.from(edges),
  };
  return cloud;
}

/**
 * Riemann surface of w = z^(1/sheets) embedded smoothly in ℂ² ≅ ℝ⁴:
 *   (x, y, z, w) = (ρ^k cos(kθ), ρ^k sin(kθ), ρ cos θ, ρ sin θ)
 * uniformly sampled in ρ = |w| so grid lines and shading stay balanced for any k.
 * Satisfies (z + iw)^k = x + iy everywhere.
 */
export function riemannSurface(sheets: number, n: number, gridLines: number): PointCloud4D {
  const k = Math.max(2, Math.min(5, Math.round(sheets)));
  const nr = Math.max(12, Math.round(n * 0.4));
  const nt = Math.min(480, Math.max(36, Math.round((n * k) / 2)));
  const pb = new CloudBuilder((nr + 1) * nt);
  const surfaceColors = new Uint8Array((nr + 1) * nt * 3);
  const triangles: number[] = [];
  const edges: number[] = [];
  const rStep = Math.max(1, Math.round(nr / 6));
  const tStep = Math.max(1, Math.round(nt / (k * 6)));

  for (let i = 0; i <= nr; i++) {
    const rho = i / nr;
    const r = Math.pow(rho, k);
    for (let j = 0; j < nt; j++) {
      const theta = (TAU * j) / nt;
      const baseCol = hsv(j / nt, 0.72, 0.48 + 0.52 * rho);
      const isGrid = gridLines > 0 && (i % rStep === 0 || j % tStep === 0);
      const ptCol: RGB = isGrid ? [1, 1, 1] : baseCol;
      const x = r * Math.cos(k * theta);
      const y = r * Math.sin(k * theta);
      const z = rho * Math.cos(theta);
      const w = rho * Math.sin(theta);
      pb.add(x, y, z, w, ...ptCol);
      const off = (i * nt + j) * 3;
      surfaceColors[off] = Math.round(baseCol[0] * 255);
      surfaceColors[off + 1] = Math.round(baseCol[1] * 255);
      surfaceColors[off + 2] = Math.round(baseCol[2] * 255);
    }
  }
  for (let i = 0; i < nr; i++) {
    for (let j = 0; j < nt; j++) {
      const jn = (j + 1) % nt;
      const a = i * nt + j, bb = (i + 1) * nt + j, c = (i + 1) * nt + jn, d = i * nt + jn;
      triangles.push(a, bb, c, a, c, d);
      if (i > 0 && i % rStep === 0) edges.push(a, d);
      if (j % tStep === 0) edges.push(a, bb);
    }
  }
  const cloud = pb.build();
  cloud.surface = {
    positions: cloud.positions,
    colors: surfaceColors,
    triangles: Uint32Array.from(triangles),
    edges: Uint32Array.from(edges),
  };
  return cloud;
}

/** Complex power (re + i im)^p using principal branch. */
function cpow(re: number, im: number, p: number): [number, number] {
  const r = Math.hypot(re, im);
  if (r < 1e-12) return [0, 0];
  const th = Math.atan2(im, re);
  const rp = Math.pow(r, p);
  return [rp * Math.cos(p * th), rp * Math.sin(p * th)];
}

/**
 * Fermat / Calabi-Yau cross-section surface z₁^n + z₂^n = 1 embedded in ℂ² ≅ ℝ⁴ (Hanson visualization).
 * Built from n² patches parameterized by cos(a+ib) and sin(a+ib).
 */
export function fermatSurface(degree: number, n = 14): PointCloud4D {
  const d = Math.max(2, Math.min(5, Math.round(degree)));
  const seg = Math.max(8, Math.min(24, Math.round(n)));
  const bMax = 0.85;
  const totalVerts = d * d * (seg + 1) * (seg + 1);
  const pb = new CloudBuilder(totalVerts);
  const triangles: number[] = [];
  const edges: number[] = [];
  const pow = 2 / d;

  let patch = 0;
  for (let k1 = 0; k1 < d; k1++) {
    const phi1 = (TAU * k1) / d;
    const c1 = Math.cos(phi1), s1 = Math.sin(phi1);
    for (let k2 = 0; k2 < d; k2++) {
      const phi2 = (TAU * k2) / d;
      const c2 = Math.cos(phi2), s2 = Math.sin(phi2);
      const base = pb.count;
      const hue = patch / (d * d);
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * (Math.PI / 2);
        const ca = Math.cos(a), sa = Math.sin(a);
        for (let j = 0; j <= seg; j++) {
          const bv = -bMax + (2 * bMax * j) / seg;
          const chb = Math.cosh(bv), shb = Math.sinh(bv);
          // cos(a + ib) = cos a cosh b - i sin a sinh b
          const cr = ca * chb, ci = -sa * shb;
          // sin(a + ib) = sin a cosh b + i cos a sinh b
          const sr = sa * chb, si = ca * shb;
          const [p1r, p1i] = cpow(cr, ci, pow);
          const [p2r, p2i] = cpow(sr, si, pow);
          const z1r = c1 * p1r - s1 * p1i;
          const z1i = c1 * p1i + s1 * p1r;
          const z2r = c2 * p2r - s2 * p2i;
          const z2i = c2 * p2i + s2 * p2r;
          const col = hsv(hue + 0.04 * (j / seg), 0.72, 0.72 + 0.28 * (i / seg));
          pb.add(z1r, z1i, z2r, z2i, ...col);
        }
      }
      const stride = seg + 1;
      const step = Math.max(1, Math.round(seg / 3));
      for (let i = 0; i < seg; i++) {
        for (let j = 0; j < seg; j++) {
          const v00 = base + i * stride + j;
          const v10 = v00 + stride;
          const v11 = v10 + 1;
          const v01 = v00 + 1;
          triangles.push(v00, v10, v11, v00, v11, v01);
          if (i === 0 || i === seg - 1 || i % step === 0) edges.push(v00, v01);
          if (j === 0 || j === seg - 1 || j % step === 0) edges.push(v00, v10);
          if (i === seg - 1) edges.push(v10, v11);
          if (j === seg - 1) edges.push(v01, v11);
        }
      }
      patch++;
    }
  }
  const cloud = pb.build();
  cloud.surface = {
    positions: cloud.positions,
    colors: cloud.colors,
    triangles: Uint32Array.from(triangles),
    edges: Uint32Array.from(edges),
  };
  return cloud;
}
