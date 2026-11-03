import { fromRows, identity, type Mat4 } from '../math/mat4';
import { randomSO4 } from '../math/rotation4d';
import { onUnitSphere, randomUnitQuaternion, type Rng } from '../math/random';
import { axesCloud } from '../geometry/axes';
import { hsv, type PointCloud4D, type RGB } from '../geometry/cloud';

/** Names match `AxesRandomizer.RandomizeMethod` so that CSV logs and problem lists stay compatible. */
export type Method = 'None' | 'OneDifferentLength' | 'LongestLength' | 'NonOrthogonalAxis' | 'OrthogonalPair';
export type TaskKind = 'length' | 'angle' | 'pair' | 'alignment';

export const TASK_METHOD: Record<TaskKind, Method> = {
  length: 'OneDifferentLength',
  angle: 'NonOrthogonalAxis',
  pair: 'OrthogonalPair',
  alignment: 'None',
};

/** Original colour list: HSV hues 0, 0.25, 0.5, 0.75 (red, chartreuse, cyan, violet). */
export const LAB_COLORS: RGB[] = [0, 0.25, 0.5, 0.75].map((h) => hsv(h, 1, 1));
export const LAB_COLOR_CSS = LAB_COLORS.map(([r, g, b]) => `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`);
export const LAB_COLOR_NAMES = [
  { en: 'Red', ja: '赤' },
  { en: 'Lime', ja: '黄緑' },
  { en: 'Cyan', ja: '水色' },
  { en: 'Violet', ja: '紫' },
];

export interface Problem {
  method: Method;
  /** 1 = selected projection only, 3 = all but selected, 4 = all (original `ProjectionType`). */
  projectionType: number;
  length: [number, number, number, number];
  /** Row i is the direction of axis i. */
  matrix: Mat4;
  /** indices[i] = colour index of axis i. */
  indices: [number, number, number, number];
  initRotation: Mat4;
}

export interface RandomizerOptions {
  lengthRange: [number, number];
  allowShorter: boolean;
  maxAngle: number;
  maxAngleWithSubspace: number;
}

export const DEFAULT_RANDOMIZER: RandomizerOptions = {
  lengthRange: [1.2, 1.5],
  allowShorter: true,
  maxAngle: 75,
  maxAngleWithSubspace: 75,
};

const randomSign = (rng: Rng) => (rng.int(0, 2) * 2 - 1);

/** Port of `AxesRandomizer.ShuffleColor` (deliberately the same, slightly biased, swap shuffle). */
function shuffledIndices(rng: Rng): [number, number, number, number] {
  const idx: [number, number, number, number] = [0, 1, 2, 3];
  for (let i = 0; i < 4; i++) {
    const j = rng.int(0, 4);
    const k = idx[i];
    idx[i] = idx[j];
    idx[j] = k;
  }
  return idx;
}

/** Random unit 4-vector as Unity's `Random.rotation` quaternion components (uniform on S³). */
const randomS3 = (rng: Rng) => randomUnitQuaternion(rng);

export function randomProblem(method: Method, rng: Rng, opt: RandomizerOptions = DEFAULT_RANDOMIZER, projectionType = 4): Problem {
  const indices = shuffledIndices(rng);
  const length: [number, number, number, number] = [1, 1, 1, 1];
  let matrix = identity();
  const h1 = Math.cos((opt.maxAngle * Math.PI) / 180);
  const h2 = Math.cos((opt.maxAngleWithSubspace * Math.PI) / 180);

  switch (method) {
    case 'OneDifferentLength': {
      let l = opt.lengthRange[0] + rng.next() * (opt.lengthRange[1] - opt.lengthRange[0]);
      if (opt.allowShorter && randomSign(rng) === 1) l = 1 / l;
      length[0] = l;
      break;
    }
    case 'LongestLength':
      length[0] = opt.lengthRange[1];
      length[1] = opt.lengthRange[0];
      length[2] = 1;
      length[3] = 1 / opt.lengthRange[0];
      break;
    case 'NonOrthogonalAxis': {
      let v: number[];
      let guard = 0;
      do {
        v = randomS3(rng);
      } while (!(Math.abs(v[1]) > h1 && Math.abs(v[2]) > h1 && Math.abs(v[3]) > h1 && Math.abs(v[0]) > h2) && ++guard < 1e6);
      matrix = fromRows([v, [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]);
      break;
    }
    case 'OrthogonalPair': {
      let v1: number[];
      let v2: number[];
      let guard = 0;
      do {
        v2 = randomS3(rng);
        v1 = [...onUnitSphere(rng, 3), 0];
        const b1 = Math.abs(v1[0]) > h1 && Math.abs(v1[1]) > h1 && Math.abs(v1[2]) > h2;
        const dot = v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2] + v1[3] * v2[3];
        const b2 = Math.abs(v2[0]) > h1 && Math.abs(v2[1]) > h1 && Math.abs(dot) > h1 && v2[3] > h2;
        if (b1 && b2) break;
      } while (++guard < 1e6);
      matrix = fromRows([[1, 0, 0, 0], [0, 1, 0, 0], v1, v2]);
      break;
    }
    case 'None':
      break;
  }
  return { method, projectionType, length, matrix, indices, initRotation: randomSO4(rng) };
}

/** Answer as a bitmask X = 1, Y = 2, Z = 4, W = 8 of colour indices (`ExperimentTimekeeper.CorrectAnswer`). */
export function correctAnswer(p: Problem): number {
  switch (p.method) {
    case 'OneDifferentLength':
    case 'LongestLength':
    case 'NonOrthogonalAxis':
      return 1 << p.indices[0];
    case 'OrthogonalPair':
      return (1 << p.indices[0]) | (1 << p.indices[1]);
    default:
      return 0;
  }
}

/** Axes object of a problem: axis i points along row i of `matrix`, is `length[i]` long and has colour `indices[i]`. */
export function problemCloud(p: Problem): PointCloud4D {
  const rows = [0, 1, 2, 3].map((r) => [p.matrix[r * 4], p.matrix[r * 4 + 1], p.matrix[r * 4 + 2], p.matrix[r * 4 + 3]]);
  return axesCloud({ directions: rows, lengths: p.length, colors: p.indices.map((i) => LAB_COLORS[i]) });
}

// ---------------------------------------------------------------------------------------------
// Problem list CSV (original Polyvision format): method, projectionType, length×4, matrix 16 (rows),
// indices×4, initRotation 16 (rows) [, answer]. One problem per line.

const METHODS: Method[] = ['None', 'OneDifferentLength', 'LongestLength', 'NonOrthogonalAxis', 'OrthogonalPair'];

export function parseProblemList(text: string): Problem[] {
  const problems: Problem[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const v = line.split(',').map((s) => s.trim());
    const method = (METHODS.find((m) => m === v[0]) ?? 'None') as Method;
    if (!METHODS.includes(v[0] as Method) && Number.isNaN(Number(v[1]))) continue; // header or garbage
    const n = (i: number) => Number(v[i]) || 0;
    const seq = (start: number, count: number) => Array.from({ length: count }, (_, k) => n(start + k));
    problems.push({
      method,
      projectionType: n(1) || 4,
      length: seq(2, 4) as Problem['length'],
      matrix: fromRows([seq(6, 4), seq(10, 4), seq(14, 4), seq(18, 4)]),
      indices: seq(22, 4).map((x) => Math.trunc(x)) as Problem['indices'],
      initRotation: fromRows([seq(26, 4), seq(30, 4), seq(34, 4), seq(38, 4)]),
    });
  }
  return problems;
}

const f6 = (x: number) => x.toFixed(6);
const rowsOf = (m: Mat4) => [0, 1, 2, 3].map((r) => [m[r * 4], m[r * 4 + 1], m[r * 4 + 2], m[r * 4 + 3]]);

export function serializeProblem(p: Problem): string {
  return [
    p.method,
    p.projectionType,
    ...p.length.map((x) => x.toFixed(4)),
    ...rowsOf(p.matrix).flat().map(f6),
    ...p.indices,
    ...rowsOf(p.initRotation).flat().map(f6),
  ].join(',');
}

/** Rotation that the target copy of the alignment task should have (independent random orientation). */
export function alignmentTarget(rng: Rng): Mat4 {
  return randomSO4(rng);
}

