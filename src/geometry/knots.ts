import { CloudBuilder, hsv, type PointCloud4D } from './cloud';

const TAU = Math.PI * 2;

function norm3(v: [number, number, number]): [number, number, number] {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
}

function cross3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/**
 * Chiral (2, 3) trefoil knot thickened into a tube in ℝ⁴.
 * - `wLift = 0, unknot = 0`: pure 3D trefoil (w = 0), ideal for the 4D chirality flip demo!
 * - `wLift > 0`: lifts a crossing arc into +w so strands pass cleanly without intersecting in 4D.
 * - `unknot ∈ [0, 1]`: flips the crossing sign in z while elevated in w, unknotting the trefoil smoothly.
 */
export function trefoil4D(n = 140, wLift = 0, unknot = 0): PointCloud4D {
  const nt = Math.max(60, Math.round(n));
  const ns = 12;
  const tube = 0.14;
  const lift = Math.max(0, Math.min(1, wLift));
  const u = Math.max(0, Math.min(1, unknot));

  const center = (t: number): [number, number, number, number] => {
    const x = Math.sin(t) + 2 * Math.sin(2 * t);
    const y = Math.cos(t) - 2 * Math.cos(2 * t);
    // Localized crossing bump around t ≈ π/3 (smooth periodic Gaussian window).
    const dt = Math.atan2(Math.sin(t - Math.PI / 3), Math.cos(t - Math.PI / 3));
    const bump = Math.exp(-(dt * dt) / 0.22);
    // At crossing t ≈ π/3, switching z's sign flips over-strand to under-strand, yielding the unknot!
    const zBase = -Math.sin(3 * t);
    const z = zBase * (1 - 2.0 * u * bump);
    const w = lift * 1.65 * bump;
    return [x * 0.34, y * 0.34, z * 0.42, w * 0.45];
  };

  const b = new CloudBuilder(nt * ns);
  const triangles: number[] = [];
  const edges: number[] = [];
  const pts = Array.from({ length: nt }, (_, i) => center((TAU * i) / nt));

  for (let i = 0; i < nt; i++) {
    const pPrev = pts[(i - 1 + nt) % nt];
    const pCur = pts[i];
    const pNext = pts[(i + 1) % nt];
    const tang = norm3([pNext[0] - pPrev[0], pNext[1] - pPrev[1], pNext[2] - pPrev[2]]);
    const ref: [number, number, number] = Math.abs(tang[2]) < 0.85 ? [0, 0, 1] : [1, 0, 0];
    const n1 = norm3(cross3(tang, ref));
    const n2 = cross3(tang, n1);
    const t = i / nt;
    const baseCol = hsv(t, 0.8, 1);
    for (let j = 0; j < ns; j++) {
      const s = (TAU * j) / ns;
      const cs = Math.cos(s), ss = Math.sin(s);
      b.add(
        pCur[0] + tube * (cs * n1[0] + ss * n2[0]),
        pCur[1] + tube * (cs * n1[1] + ss * n2[1]),
        pCur[2] + tube * (cs * n1[2] + ss * n2[2]),
        pCur[3],
        ...baseCol,
      );
    }
  }
  const tStep = Math.max(1, Math.round(nt / 36));
  for (let i = 0; i < nt; i++) {
    const inxt = (i + 1) % nt;
    for (let j = 0; j < ns; j++) {
      const jn = (j + 1) % ns;
      const a = i * ns + j, bb = inxt * ns + j, c = inxt * ns + jn, d = i * ns + jn;
      triangles.push(a, bb, c, a, c, d);
      if (j % 3 === 0) edges.push(a, bb);
      if (i % tStep === 0) edges.push(a, d);
    }
  }
  const cloud = b.build();
  cloud.surface = {
    positions: cloud.positions,
    colors: cloud.colors,
    triangles: Uint32Array.from(triangles),
    edges: Uint32Array.from(edges),
  };
  return cloud;
}

/**
 * Artin spun trefoil: a genuinely knotted 2-sphere S² smoothly embedded in ℝ⁴!
 * Spins an open trefoil arc in the half-space x₃ ≥ 0 (endpoints on x₃ = 0) around the x₁x₂-plane.
 */
export function spunTrefoil(nu = 96, nv = 40): PointCloud4D {
  const m = Math.max(40, Math.round(nu));
  const n = Math.max(20, Math.round(nv));

  // Open knotted trefoil arc with radius r(u) = x₃(u) ≥ 0 vanishing at u = 0 and u = 1.
  const arc = (u: number): [number, number, number] => {
    const t = u * TAU;
    // Closed trefoil shifted into positive x₃ region, smoothly tapered to r = 0 at endpoints.
    const env = Math.sin(u * Math.PI);
    const x = (Math.sin(t) + 2 * Math.sin(2 * t)) * 0.25 * env;
    const y = (Math.cos(t) - 2 * Math.cos(2 * t)) * 0.25 * env;
    const zBase = (-Math.sin(3 * t) * 0.22 + 0.58) * Math.pow(env, 0.72);
    // Keep endpoints strictly on the spin axis r = 0; interior strictly r > 0.
    return [x, y, Math.max(0, zBase)];
  };

  const b = new CloudBuilder((m + 1) * n);
  const triangles: number[] = [];
  const edges: number[] = [];

  for (let i = 0; i <= m; i++) {
    const u = i / m;
    const [ax, ay, r] = arc(u);
    for (let j = 0; j < n; j++) {
      const v = (TAU * j) / n;
      const col = hsv(0.55 + 0.45 * u, 0.72, 0.65 + 0.35 * Math.cos(v) ** 2);
      b.add(ax, ay, r * Math.cos(v), r * Math.sin(v), ...col);
    }
  }
  const uStep = Math.max(1, Math.round(m / 18));
  const vStep = Math.max(1, Math.round(n / 10));
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      const jn = (j + 1) % n;
      const a = i * n + j, bb = (i + 1) * n + j, c = (i + 1) * n + jn, d = i * n + jn;
      if (i > 0) triangles.push(a, bb, c);
      if (i < m - 1) triangles.push(a, c, d);
      if (i > 0 && i % uStep === 0) edges.push(a, d);
      if (j % vStep === 0) edges.push(a, bb);
    }
  }
  const cloud = b.build();
  cloud.surface = {
    positions: cloud.positions,
    colors: cloud.colors,
    triangles: Uint32Array.from(triangles),
    edges: Uint32Array.from(edges),
  };
  return cloud;
}
