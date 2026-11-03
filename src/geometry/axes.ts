import { CloudBuilder, type PointCloud4D, type RGB } from './cloud';

export interface AxesSpec {
  /** Direction of axis i (need not be unit length; it is normalized). Row i of the original `Axes.matrix`. */
  directions: number[][];
  /** Length of axis i. */
  lengths: number[];
  /** Colour of axis i. */
  colors: RGB[];
}

/**
 * Four coordinate-axis segments drawn as dotted lines from the origin (port of `Pcx4D.Axes.CreateMesh`).
 * The radius is fixed to the nominal length so that a longer/shorter axis is not normalized away.
 */
export function axesCloud(spec: AxesSpec, pointsPerUnit = 140, originDot = true): PointCloud4D {
  const b = new CloudBuilder();
  for (let i = 0; i < 4; i++) {
    const d = spec.directions[i];
    const n = Math.hypot(d[0], d[1], d[2], d[3]) || 1;
    const u = d.map((x) => x / n);
    const steps = Math.max(2, Math.round(pointsPerUnit * spec.lengths[i]));
    for (let l = 1; l <= steps; l++) {
      const t = (spec.lengths[i] * l) / steps;
      b.add(u[0] * t, u[1] * t, u[2] * t, u[3] * t, ...spec.colors[i]);
    }
  }
  if (originDot) for (let k = 0; k < 4; k++) b.add(0, 0, 0, 0, 1, 1, 1);
  const cloud = b.build();
  cloud.radius = 1.25;
  return cloud;
}

export function standardAxes(colors: RGB[], length = 1): PointCloud4D {
  return axesCloud({
    directions: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]],
    lengths: [length, length, length, length],
    colors,
  });
}
