import type { PointCloud4D, SurfaceMesh4D } from './cloud';

/** Periodic parameter grid; a Klein u-seam identifies (2π, v) with (0, π − v). */
export function gridSurface(cloud: PointCloud4D, n: number, klein = false, colors = cloud.colors): SurfaceMesh4D {
  if (klein && n % 2) throw new Error('A Klein grid needs an even resolution');
  const triangles = new Uint32Array(n * n * 6);
  const edges: number[] = [];
  const uLines = new Set(Array.from({ length: Math.min(n, 16) }, (_, i) => Math.floor(i * n / Math.min(n, 16))));
  const vLines = new Set(uLines);
  // Include the reflection of each wire so it continues across the twisted seam.
  if (klein) for (const j of vLines) vLines.add((n / 2 - j + n) % n);
  const at = (i: number, j: number) => {
    if (i === n) {
      i = 0;
      if (klein) j = n / 2 - j;
    }
    return i * n + (j % n + n) % n;
  };
  let k = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
      triangles.set([a, b, d, b, c, d], k);
      k += 6;
      if (vLines.has(j)) edges.push(a, b);
      if (uLines.has(i)) edges.push(a, d);
    }
  }
  return { positions: cloud.positions, colors, triangles, edges: Uint32Array.from(edges) };
}
