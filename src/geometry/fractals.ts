import { CloudBuilder, type PointCloud4D, type RGB } from './cloud';

/** Escape-time colour used by the original slices: (1, t, t) cycling every 10 iterations. */
const escapeColor = (n: number): RGB => {
  const t = (n % 10) / 10;
  return [1, 0.25 + 0.75 * t, 0.25 + 0.75 * t];
};

export interface SliceGrid {
  min: [number, number];
  max: [number, number];
  resolution: number;
  maxIteration: number;
  minIteration: number;
}

function gridValue(g: SliceGrid, axis: 0 | 1, i: number): number {
  return g.min[axis] + ((g.max[axis] - g.min[axis]) * i) / (g.resolution - 1);
}

/**
 * Mandelbrot set M sits in the biquadratic family f(z) = (z² + a)² + b along the complex line a = b = c,
 * since f is then the second iterate of z² + c. Only points escaping after ≥ minIteration steps are kept
 * (the shell around ∂M). With `symmetries`, the two copies obtained from the order-3 symmetry
 * (a, b) ↦ (ωa, ω²b) are added (port of `MandelbrotInBiquadratic`).
 */
export function mandelbrotSlice(g: SliceGrid, symmetries: boolean): PointCloud4D {
  const b = new CloudBuilder(g.resolution * g.resolution);
  const s3 = Math.sqrt(3) / 2;
  for (let i = 0; i < g.resolution; i++) {
    const x = gridValue(g, 0, i);
    for (let j = 0; j < g.resolution; j++) {
      const y = gridValue(g, 1, j);
      let zr = x;
      let zi = y;
      let n = 0;
      for (; n < g.maxIteration; n++) {
        if (zr * zr + zi * zi > 100) break;
        const t = zr * zr - zi * zi + x;
        zi = 2 * zr * zi + y;
        zr = t;
      }
      if (n === g.maxIteration || n < g.minIteration) continue;
      const c = escapeColor(n);
      b.add(x, y, x, y, ...c);
      if (symmetries) {
        const x1 = -x / 2 - y * s3, y1 = x * s3 - y / 2;
        const x2 = -x / 2 + y * s3, y2 = -x * s3 - y / 2;
        b.add(x1, y1, x2, y2, ...c);
        b.add(x2, y2, x1, y1, ...c);
      }
    }
  }
  return b.build();
}

/** Tricorn (z ↦ z̄² + c) appears along a = c, b = c̄ (port of `TricornInBiquadratic`). */
export function tricornSlice(g: SliceGrid): PointCloud4D {
  const b = new CloudBuilder(g.resolution * g.resolution);
  for (let i = 0; i < g.resolution; i++) {
    const x = gridValue(g, 0, i);
    for (let j = 0; j < g.resolution; j++) {
      const y = gridValue(g, 1, j);
      let zr = x;
      let zi = y;
      let n = 0;
      for (; n < g.maxIteration; n++) {
        if (zr * zr + zi * zi > 100) break;
        const t = zr * zr - zi * zi + x;
        zi = -2 * zr * zi + y;
        zr = t;
      }
      if (n === g.maxIteration || n < g.minIteration) continue;
      b.add(x, y, x, -y, ...escapeColor(n));
    }
  }
  return b.build();
}

/** Escape times of the two free critical orbits of f(z) = (z² + a)² + b: from 0 and from the critical value b. */
export function biquadraticEscape(ar: number, ai: number, br: number, bi: number, maxIteration: number): [number, number] {
  const orbit = (zr: number, zi: number) => {
    for (let n = 0; n < maxIteration; n++) {
      if (zr * zr + zi * zi > 100) return n;
      let ur = zr * zr - zi * zi + ar;
      let ui = 2 * zr * zi + ai;
      const t = ur * ur - ui * ui + br;
      ui = 2 * ur * ui + bi;
      ur = t;
      zr = ur;
      zi = ui;
    }
    return -1;
  };
  return [orbit(0, 0), orbit(br, bi)];
}

function biquadraticColor(n: number, m: number): RGB {
  if (n < 0 && m < 0) return [0.9, 0.93, 1];
  const c = (k: number) => (k < 0 ? 0.08 : 0.15 + 0.85 * ((k % 10) / 10));
  return [1, c(n), c(m)];
}

/**
 * Slice of the biquadratic parameter space C² ∋ (a, b): the `free` parameter runs over a grid while the other
 * is fixed. Points where both critical orbits escape quickly are dropped (port of the A/B-slice shaders).
 */
export function biquadraticSlice(free: 'a' | 'b', fixed: [number, number], g: SliceGrid): PointCloud4D {
  const b = new CloudBuilder(g.resolution * g.resolution);
  for (let i = 0; i < g.resolution; i++) {
    const x = gridValue(g, 0, i);
    for (let j = 0; j < g.resolution; j++) {
      const y = gridValue(g, 1, j);
      const [ar, ai, br, bi] = free === 'a' ? [x, y, fixed[0], fixed[1]] : [fixed[0], fixed[1], x, y];
      const [n, m] = biquadraticEscape(ar, ai, br, bi, g.maxIteration);
      if (n >= 0 && m >= 0 && n <= g.minIteration && m <= g.minIteration) continue;
      b.add(ar, ai, br, bi, ...biquadraticColor(n, m));
    }
  }
  return b.build();
}

const DEMI_TESSERACT: number[][] = [
  [1, 1, 1, 1], [1, 1, -1, -1], [1, -1, 1, -1], [-1, 1, 1, -1],
  [1, -1, -1, 1], [-1, 1, -1, 1], [-1, -1, 1, 1], [-1, -1, -1, -1],
];
const IFS_COLORS: RGB[] = [
  [1, 0.3, 0.35], [0.35, 1, 0.45], [0.35, 0.55, 1], [1, 0.9, 0.3],
  [0.3, 1, 1], [1, 0.4, 1], [0.75, 0.75, 0.75], [0.2, 0.65, 1],
];

/**
 * "Imaginary hypercube": attractor of the 8 contractions x ↦ (x + v)/2 towards the vertices of the
 * demi-tesseract (port of `ImaginaryHypercube`, which enumerates all 8^depth compositions).
 */
export function imaginaryHypercube(depth: number): PointCloud4D {
  const total = 8 ** depth;
  const b = new CloudBuilder(total);
  const p = [0, 0, 0, 0];
  for (let code = 0; code < total; code++) {
    p[0] = p[1] = p[2] = p[3] = 0;
    let k = code;
    let last = 0;
    // Apply maps innermost-first so the outermost (last) map determines the colour, as in the original.
    const digits: number[] = [];
    for (let d = 0; d < depth; d++) {
      digits.push(k & 7);
      k >>= 3;
    }
    for (let d = depth - 1; d >= 0; d--) {
      const v = DEMI_TESSERACT[digits[d]];
      for (let a = 0; a < 4; a++) p[a] = 0.5 * (p[a] - v[a]) + v[a];
      last = digits[d];
    }
    b.addV(p, IFS_COLORS[last]);
  }
  return b.build();
}
