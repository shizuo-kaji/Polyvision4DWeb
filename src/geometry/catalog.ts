import type { PointCloud4D } from './cloud';
import { createRng } from '../math/random';
import { tesseract, fiveCell, sixteenCell, twentyFourCell, sixHundredCell, oneTwentyCell, duoprism, randomDots, AXIS_COLORS, type CubeColoring } from './polytopes';
import { kleinBottle, projectivePlane, cliffordTorus, hopfFibration, threeSphere, swissRoll4D, linkedSphereCircle, riemannSurface, fermatSurface } from './surfaces';
import { trefoil4D, spunTrefoil } from './knots';
import { mandelbrotSlice, tricornSlice, biquadraticSlice, imaginaryHypercube } from './fractals';
import { standardAxes } from './axes';
import { parsePly, parseP4B } from './ply';

export interface I18n { en: string; ja: string }

export type ParamValue = number | boolean | string | number[];
export type Params = Record<string, ParamValue>;

export type ParamDef =
  | { kind: 'range'; key: string; label: I18n; min: number; max: number; step: number; default: number }
  | { kind: 'select'; key: string; label: I18n; options: { value: string; label: I18n }[]; default: string }
  | { kind: 'toggle'; key: string; label: I18n; default: boolean }
  | { kind: 'multi'; key: string; label: I18n; options: { value: number; label: I18n }[]; default: number[] };

export type Category = 'polytopes' | 'manifolds' | 'dynamics' | 'data';

export interface GenerateContext {
  /** Absolute base URL for bundled data files. */
  baseUrl: string;
  seed: number;
}

export interface ObjectInvariants {
  schlafli?: string;
  fVector?: string;
  euler?: string;
  orientable?: I18n;
}

export interface ObjectDef {
  id: string;
  category: Category;
  name: I18n;
  description: I18n;
  /** Suggested point size (px at 1× zoom on a ~900 px tall viewport). */
  pointSize: number;
  /** Has connected surface geometry in addition to point samples. */
  surface?: boolean;
  /** Optional topological / combinatorial invariants displayed in the Inspector. */
  invariants?: ObjectInvariants;
  params: ParamDef[];
  /** Approximate download size for data objects. */
  download?: string;
  /** Glyph shown on the library card. */
  glyph: string;
  generate(params: Params, ctx: GenerateContext): PointCloud4D | Promise<PointCloud4D>;
}

const density = (d: number): ParamDef => ({ kind: 'range', key: 'density', label: { en: 'Density', ja: '密度' }, min: 10, max: 200, step: 5, default: d });
const resolution = (d: number, min = 40, max = 400): ParamDef => ({ kind: 'range', key: 'resolution', label: { en: 'Resolution', ja: '解像度' }, min, max, step: 10, default: d });
const gridLines: ParamDef = { kind: 'toggle', key: 'grid', label: { en: 'Grid lines', ja: 'グリッド線' }, default: true };
const cellDims = (d: number[]): ParamDef => ({
  kind: 'multi', key: 'dims', label: { en: 'Cells', ja: '表示するセル' },
  options: [
    { value: 0, label: { en: 'Vertices', ja: '頂点' } },
    { value: 1, label: { en: 'Edges', ja: '辺' } },
    { value: 2, label: { en: 'Faces', ja: '面' } },
    { value: 3, label: { en: 'Cells', ja: '胞' } },
  ],
  default: d,
});
const iterations = (d: number): ParamDef => ({ kind: 'range', key: 'maxIteration', label: { en: 'Max iterations', ja: '最大反復回数' }, min: 20, max: 300, step: 10, default: d });
const minIter = (d: number): ParamDef => ({ kind: 'range', key: 'minIteration', label: { en: 'Min escape time', ja: '最小脱出時間' }, min: 0, max: 40, step: 1, default: d });

async function fetchBuffer(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url} (${res.status})`);
  return res.arrayBuffer();
}

const plyObject = (id: string, file: string, name: I18n, description: I18n, size: string): ObjectDef => ({
  id, category: 'data', name, description, pointSize: 4, params: [], download: size, glyph: '◍',
  generate: async (_p, ctx) => parsePly(await fetchBuffer(new URL(`data/${file}`, ctx.baseUrl).href)),
});

const num = (p: Params, k: string) => Number(p[k]);
const bool = (p: Params, k: string) => Boolean(p[k]);
const nums = (p: Params, k: string) => (Array.isArray(p[k]) ? (p[k] as number[]) : []);

export const CATALOG: ObjectDef[] = [
  {
    id: 'tesseract', category: 'polytopes', glyph: '⧈', pointSize: 3, surface: true,
    invariants: { schlafli: '{4, 3, 3}', fVector: '(16, 32, 24, 8)', euler: 'χ = 0 (S³)', orientable: { en: 'Orientable', ja: '向き付け可能' } },
    name: { en: 'Tesseract', ja: '正八胞体（超立方体）' },
    description: {
      en: 'The 4D hypercube [−1, 1]⁴: 16 vertices, 32 edges, 24 squares and 8 cubic cells.',
      ja: '4次元超立方体 [−1, 1]⁴。16頂点・32辺・24面・8個の立方体セルからなる。',
    },
    params: [
      cellDims([1]),
      density(90),
      { kind: 'select', key: 'coloring', label: { en: 'Coloring', ja: '配色' }, default: 'direction', options: [
        { value: 'direction', label: { en: 'By direction', ja: '方向別' } },
        { value: 'position', label: { en: 'By position', ja: '位置別' } },
        { value: 'rainbow', label: { en: 'Per cell', ja: 'セル別' } },
      ] },
    ],
    generate: (p, ctx) => tesseract(nums(p, 'dims'), num(p, 'density'), p.coloring as CubeColoring, createRng(ctx.seed)),
  },
  {
    id: 'five-cell', category: 'polytopes', glyph: '◬', pointSize: 3, surface: true,
    invariants: { schlafli: '{3, 3, 3}', fVector: '(5, 10, 10, 5)', euler: 'χ = 0 (S³)', orientable: { en: 'Orientable', ja: '向き付け可能' } },
    name: { en: '5-cell', ja: '正五胞体' },
    description: {
      en: 'The 4-simplex: five mutually equidistant vertices. Every pair is joined by an edge.',
      ja: '4次元単体。5つの頂点が互いに等距離にあり、すべての頂点の組が辺で結ばれる。',
    },
    params: [cellDims([1]), density(90)],
    generate: (p, ctx) => fiveCell(nums(p, 'dims'), num(p, 'density'), createRng(ctx.seed)),
  },
  {
    id: 'sixteen-cell', category: 'polytopes', glyph: '✦', pointSize: 3, surface: true,
    invariants: { schlafli: '{3, 3, 4}', fVector: '(8, 24, 32, 16)', euler: 'χ = 0 (S³)', orientable: { en: 'Orientable', ja: '向き付け可能' } },
    name: { en: '16-cell', ja: '正十六胞体' },
    description: {
      en: 'The 4D cross-polytope: ±eᵢ for the four unit vectors; dual of the tesseract.',
      ja: '4次元正軸体。単位ベクトル ±eᵢ を頂点とし、超立方体と双対。',
    },
    params: [density(80)],
    generate: (p) => sixteenCell(num(p, 'density')),
  },
  {
    id: 'twentyfour-cell', category: 'polytopes', glyph: '❖', pointSize: 2.5, surface: true,
    invariants: { schlafli: '{3, 4, 3}', fVector: '(24, 96, 96, 24)', euler: 'χ = 0 (S³)', orientable: { en: 'Orientable', ja: '向き付け可能' } },
    name: { en: '24-cell', ja: '正二十四胞体' },
    description: {
      en: 'A self-dual regular polytope with no 3D analogue, made of 24 octahedra.',
      ja: '3次元に類似物のない自己双対な正多胞体。24個の正八面体からなる。',
    },
    params: [density(60)],
    generate: (p) => twentyFourCell(num(p, 'density')),
  },
  {
    id: 'six-hundred-cell', category: 'polytopes', glyph: '✶', pointSize: 2.2, surface: true,
    invariants: { schlafli: '{3, 3, 5}', fVector: '(120, 720, 1200, 600)', euler: 'χ = 0 (S³)', orientable: { en: 'Orientable', ja: '向き付け可能' } },
    name: { en: '600-cell', ja: '正六百胞体' },
    description: {
      en: 'The 4D analogue of the icosahedron: 120 vertices, 720 edges, 1,200 triangles and 600 tetrahedra with golden-ratio symmetry.',
      ja: '正二十面体の4次元版。120頂点・720辺・1,200面・600個の正四面体からなる黄金対称の正多胞体。',
    },
    params: [{ kind: 'range', key: 'density', label: { en: 'Density', ja: '密度' }, min: 6, max: 60, step: 2, default: 25 }],
    generate: (p) => sixHundredCell(num(p, 'density')),
  },
  {
    id: 'one-twenty-cell', category: 'polytopes', glyph: '❂', pointSize: 2.0, surface: true,
    invariants: { schlafli: '{5, 3, 3}', fVector: '(600, 1200, 720, 120)', euler: 'χ = 0 (S³)', orientable: { en: 'Orientable', ja: '向き付け可能' } },
    name: { en: '120-cell', ja: '正百二十胞体' },
    description: {
      en: 'Dual of the 600-cell and 4D analogue of the dodecahedron: 600 vertices, 1,200 edges and 720 pentagonal faces.',
      ja: '正六百胞体の双対で正十二面体の4次元版。600頂点・1,200辺・720個の正五角形面からなる。',
    },
    params: [{ kind: 'range', key: 'density', label: { en: 'Density', ja: '密度' }, min: 4, max: 40, step: 2, default: 16 }],
    generate: (p) => oneTwentyCell(num(p, 'density')),
  },
  {
    id: 'duoprism', category: 'polytopes', glyph: '⊞', pointSize: 2.5, surface: true,
    name: { en: 'Duoprism', ja: 'デュオプリズム' },
    description: {
      en: 'The product of a p-gon in the xy-plane and a q-gon in the zw-plane (4-4 is the tesseract).',
      ja: 'xy 平面の p 角形と zw 平面の q 角形の直積（4-4 は超立方体）。',
    },
    params: [
      { kind: 'range', key: 'p', label: { en: 'p (xy-polygon)', ja: 'p（xy 多角形）' }, min: 3, max: 12, step: 1, default: 5 },
      { kind: 'range', key: 'q', label: { en: 'q (zw-polygon)', ja: 'q（zw 多角形）' }, min: 3, max: 12, step: 1, default: 7 },
      density(50),
    ],
    generate: (p) => duoprism(num(p, 'p'), num(p, 'q'), num(p, 'density')),
  },
  {
    id: 'axes', category: 'polytopes', glyph: '✚', pointSize: 3.5,
    name: { en: 'Coordinate axes', ja: '座標軸' },
    description: {
      en: 'The four positive half-axes x, y, z, w — the reference object of the original perception experiments.',
      ja: 'x, y, z, w の4本の正の半軸。オリジナル版の知覚実験で用いられた基準オブジェクト。',
    },
    params: [],
    generate: () => standardAxes(AXIS_COLORS),
  },
  {
    id: 'clifford-torus', category: 'manifolds', glyph: '◎', pointSize: 2.5, surface: true,
    invariants: { euler: 'χ = 0 (T²)', orientable: { en: 'Orientable', ja: '向き付け可能' } },
    name: { en: 'Clifford torus', ja: 'クリフォードトーラス' },
    description: {
      en: 'The flat torus S¹ × S¹ sitting inside the 3-sphere. It has no curvature at all.',
      ja: '3次元球面に含まれる平坦なトーラス S¹ × S¹。曲率がまったくない。',
    },
    params: [resolution(140), gridLines],
    generate: (p) => cliffordTorus(num(p, 'resolution'), bool(p, 'grid') ? 10 : 0),
  },
  {
    id: 'klein-bottle', category: 'manifolds', glyph: '∞', pointSize: 2, surface: true,
    invariants: { euler: 'χ = 0 (K²)', orientable: { en: 'Non-orientable', ja: '向き付け不可能' } },
    name: { en: 'Klein bottle', ja: 'クラインの壺' },
    description: {
      en: 'A one-sided closed surface. In 3D it must pass through itself; in 4D it does not.',
      ja: '表裏のない閉曲面。3次元では自己交差が避けられないが、4次元では交差せずに埋め込める。',
    },
    params: [resolution(220, 60, 400), gridLines],
    generate: (p) => kleinBottle(num(p, 'resolution'), bool(p, 'grid') ? 8 : 0),
  },
  {
    id: 'rp2', category: 'manifolds', glyph: '◐', pointSize: 2.5, surface: true,
    invariants: { euler: 'χ = 1 (ℝP²)', orientable: { en: 'Non-orientable', ja: '向き付け不可能' } },
    name: { en: 'Projective plane', ja: '実射影平面' },
    description: {
      en: 'ℝP² embedded via (x, y, z) ↦ (xy, xz, y² − z², 2yz). Elongating the sphere breaks its symmetry.',
      ja: '(x, y, z) ↦ (xy, xz, y² − z², 2yz) による ℝP² の埋め込み。球を引き伸ばすと対称性が崩れる。',
    },
    params: [
      resolution(200, 40, 400), gridLines,
      { kind: 'range', key: 'elongation', label: { en: 'Elongation', ja: '引き伸ばし' }, min: 1, max: 2, step: 0.05, default: 1 },
    ],
    generate: (p) => projectivePlane(num(p, 'resolution'), bool(p, 'grid') ? 8 : 0, num(p, 'elongation')),
  },
  {
    id: 'linked-s2-s1', category: 'manifolds', glyph: '⛓', pointSize: 2.4, surface: true,
    invariants: { euler: 'χ = 2 (S² ∪ S¹)', orientable: { en: 'Orientable', ja: '向き付け可能' } },
    name: { en: 'Linked S² ∪ S¹', ja: '球面と円環の絡み目' },
    description: {
      en: 'A 2-sphere and a ring linked in 4D: they never intersect in ℝ⁴, yet cannot be pulled apart. Only in 4D can a circle link a sphere!',
      ja: '4次元で絡み合う2次元球面 S² と円環 S¹。ℝ⁴ では一度も交わらないのに、引き剥がすことができない。',
    },
    params: [
      resolution(64, 32, 120),
      { kind: 'range', key: 'ringRadius', label: { en: 'Ring radius', ja: '円環の半径' }, min: 0.3, max: 0.62, step: 0.02, default: 0.52 },
    ],
    generate: (p) => linkedSphereCircle(num(p, 'resolution'), num(p, 'ringRadius')),
  },
  {
    id: 'riemann-surface', category: 'manifolds', glyph: '∿', pointSize: 2.2, surface: true,
    invariants: { euler: 'χ = 1 (disk)', orientable: { en: 'Orientable', ja: '向き付け可能' } },
    name: { en: 'Riemann surface w = z^(1/k)', ja: 'リーマン面 w = z^(1/k)' },
    description: {
      en: 'The graph of the multi-valued root function in ℂ² ≅ ℝ⁴. Views keeping z and w show one smooth embedded sheet.',
      ja: 'ℂ² ≅ ℝ⁴ の中の多価関数 w = z^(1/k) のグラフ。z と w を残す投影では自己交差のない1枚の曲面に見える。',
    },
    params: [
      { kind: 'range', key: 'sheets', label: { en: 'Sheets (k)', ja: 'シート数 (k)' }, min: 2, max: 5, step: 1, default: 2 },
      resolution(120, 48, 220),
      gridLines,
    ],
    generate: (p) => riemannSurface(num(p, 'sheets'), num(p, 'resolution'), bool(p, 'grid') ? 8 : 0),
  },
  {
    id: 'trefoil-4d', category: 'manifolds', glyph: '☘', pointSize: 2.5, surface: true,
    invariants: { euler: 'χ = 0 (T² tube)', orientable: { en: 'Orientable', ja: '向き付け可能' } },
    name: { en: 'Trefoil knot in 4D', ja: '4次元の中の三葉結び目' },
    description: {
      en: 'A chiral 3D trefoil embedded in ℝ⁴. Flip it 180° in the xw-plane to mirror it, or lift one arc into w to unknot it!',
      ja: '4次元に置かれたキラルな三葉結び目。xw 平面で180°回すと鏡像になり、w 方向に持ち上げるとほどけます。',
    },
    params: [
      resolution(140, 60, 220),
      { kind: 'range', key: 'wLift', label: { en: 'w-Lift', ja: 'w 方向リフト' }, min: 0, max: 1, step: 0.02, default: 0 },
      { kind: 'range', key: 'unknot', label: { en: 'Crossing flip', ja: '交差の反転' }, min: 0, max: 1, step: 0.02, default: 0 },
    ],
    generate: (p) => trefoil4D(num(p, 'resolution'), num(p, 'wLift'), num(p, 'unknot')),
  },
  {
    id: 'spun-trefoil', category: 'manifolds', glyph: '◌', pointSize: 2.4, surface: true,
    invariants: { euler: 'χ = 2 (knotted S²)', orientable: { en: 'Orientable', ja: '向き付け可能' } },
    name: { en: 'Spun trefoil (knotted S²)', ja: '回転三葉結び目（結ばれた球面）' },
    description: {
      en: 'Artin’s spun trefoil: circles cannot knot in 4D, but 2-spheres can! Spun from a trefoil arc in half-space x₃ ≥ 0.',
      ja: 'アルティンの回転三葉結び目。4次元では円環は結べませんが、2次元球面 S² は真に結ぶことができます。',
    },
    params: [
      { kind: 'range', key: 'uRes', label: { en: 'Arc resolution', ja: '弧の解像度' }, min: 48, max: 160, step: 8, default: 96 },
      { kind: 'range', key: 'vRes', label: { en: 'Spin resolution', ja: '回転の解像度' }, min: 20, max: 80, step: 4, default: 40 },
    ],
    generate: (p) => spunTrefoil(num(p, 'uRes'), num(p, 'vRes')),
  },
  {
    id: 'fermat-surface', category: 'manifolds', glyph: '⬡', pointSize: 2.2, surface: true,
    invariants: { euler: 'χ = 2−(n−1)(n−2)', orientable: { en: 'Orientable', ja: '向き付け可能' } },
    name: { en: 'Fermat curve z₁ⁿ + z₂ⁿ = 1', ja: 'フェルマー曲線 z₁ⁿ + z₂ⁿ = 1' },
    description: {
      en: 'Complex curve in ℂ² ≅ ℝ⁴ (Hanson / Calabi–Yau cross-section): n² patches glued smoothly along complex phase seams.',
      ja: 'ℂ² ≅ ℝ⁴ の中の複素代数曲線（カラビ–ヤウ多様体の断面モデル）。n² 個のパッチが滑らかに繋がります。',
    },
    params: [
      { kind: 'range', key: 'degree', label: { en: 'Degree (n)', ja: '次数 (n)' }, min: 2, max: 5, step: 1, default: 3 },
      { kind: 'range', key: 'seg', label: { en: 'Patch resolution', ja: 'パッチ解像度' }, min: 8, max: 22, step: 2, default: 14 },
    ],
    generate: (p) => fermatSurface(num(p, 'degree'), num(p, 'seg')),
  },
  {
    id: 'hopf', category: 'manifolds', glyph: '⌾', pointSize: 2,
    name: { en: 'Hopf fibration', ja: 'ホップファイブレーション' },
    description: {
      en: 'The 3-sphere as a bundle of great circles, one over each point of the 2-sphere. Any two fibres are linked.',
      ja: '3次元球面を、2次元球面の各点上の大円の束として見たもの。どの2本のファイバーも絡み合っている。',
    },
    params: [
      { kind: 'range', key: 'fibres', label: { en: 'Fibres', ja: 'ファイバー数' }, min: 20, max: 600, step: 10, default: 180 },
      { kind: 'range', key: 'points', label: { en: 'Points per fibre', ja: 'ファイバーあたりの点数' }, min: 40, max: 400, step: 10, default: 160 },
    ],
    generate: (p) => hopfFibration(num(p, 'fibres'), num(p, 'points')),
  },
  {
    id: 'three-sphere', category: 'manifolds', glyph: '●', pointSize: 2,
    name: { en: '3-sphere', ja: '3次元球面' },
    description: {
      en: 'Uniform random points on S³, coloured by their Hopf projection to S².',
      ja: 'S³ 上の一様乱数点。ホップ写像による S² 上の像で色付けしている。',
    },
    params: [{ kind: 'range', key: 'count', label: { en: 'Points', ja: '点数' }, min: 2000, max: 100000, step: 1000, default: 30000 }],
    generate: (p, ctx) => threeSphere(num(p, 'count'), createRng(ctx.seed)),
  },
  {
    id: 'swiss-roll', category: 'manifolds', glyph: '🌀', pointSize: 2.5,
    name: { en: 'Swiss roll × square', ja: 'スイスロール × 正方形' },
    description: {
      en: 'A rolled-up strip in the xz-plane, thickened in the y and w directions.',
      ja: 'xz 平面で巻かれた帯を y と w の方向に厚みをもたせたもの。',
    },
    params: [{ kind: 'range', key: 'count', label: { en: 'Points', ja: '点数' }, min: 2000, max: 80000, step: 1000, default: 20000 }],
    generate: (p, ctx) => swissRoll4D(num(p, 'count'), createRng(ctx.seed)),
  },
  {
    id: 'mandelbrot', category: 'dynamics', glyph: '✺', pointSize: 1.6,
    name: { en: 'Mandelbrot in ℂ²', ja: 'ℂ² の中のマンデルブロ集合' },
    description: {
      en: 'Copies of the Mandelbrot set inside the biquadratic family (z² + a)² + b ⊂ ℂ² ≅ ℝ⁴, along a = b and its order-3 symmetric images.',
      ja: '双二次多項式族 (z² + a)² + b のパラメータ空間 ℂ² ≅ ℝ⁴ に現れるマンデルブロ集合（a = b とその3回対称な像）。',
    },
    params: [
      resolution(400, 150, 700), iterations(100), minIter(15),
      { kind: 'toggle', key: 'symmetries', label: { en: 'Symmetric copies', ja: '対称なコピー' }, default: true },
    ],
    generate: (p) => mandelbrotSlice({ min: [-2.25, -1.75], max: [1.25, 1.75], resolution: num(p, 'resolution'), maxIteration: num(p, 'maxIteration'), minIteration: num(p, 'minIteration') }, bool(p, 'symmetries')),
  },
  {
    id: 'tricorn', category: 'dynamics', glyph: '⟁', pointSize: 1.6,
    name: { en: 'Tricorn in ℂ²', ja: 'ℂ² の中のトリコーン' },
    description: {
      en: 'The tricorn of z ↦ z̄² + c appears in the biquadratic family along a = c, b = c̄.',
      ja: 'z ↦ z̄² + c のトリコーンは、双二次多項式族の a = c, b = c̄ の上に現れる。',
    },
    params: [resolution(400, 150, 700), iterations(100), minIter(15)],
    generate: (p) => tricornSlice({ min: [-2.25, -1.75], max: [1.25, 1.75], resolution: num(p, 'resolution'), maxIteration: num(p, 'maxIteration'), minIteration: num(p, 'minIteration') }),
  },
  {
    id: 'biquadratic-a', category: 'dynamics', glyph: '⧉', pointSize: 1.8,
    name: { en: 'Biquadratic a-slice', ja: '双二次族 a-スライス' },
    description: {
      en: 'Parameters a ∈ ℂ with b fixed, coloured by the escape times of both critical orbits of (z² + a)² + b.',
      ja: 'b を固定して a ∈ ℂ を動かしたスライス。(z² + a)² + b の2つの臨界軌道の脱出時間で色付け。',
    },
    params: [
      { kind: 'range', key: 're', label: { en: 'Re b', ja: 'Re b' }, min: -2, max: 2, step: 0.01, default: -0.12 },
      { kind: 'range', key: 'im', label: { en: 'Im b', ja: 'Im b' }, min: -2, max: 2, step: 0.01, default: 0.75 },
      resolution(260, 100, 500), iterations(50), minIter(15),
    ],
    generate: (p) => biquadraticSlice('a', [num(p, 're'), num(p, 'im')], { min: [-2, -2], max: [2, 2], resolution: num(p, 'resolution'), maxIteration: num(p, 'maxIteration'), minIteration: num(p, 'minIteration') }),
  },
  {
    id: 'biquadratic-b', category: 'dynamics', glyph: '⧇', pointSize: 1.8,
    name: { en: 'Biquadratic b-slice', ja: '双二次族 b-スライス' },
    description: {
      en: 'Parameters b ∈ ℂ with a fixed. Move a and watch the slice reshape inside ℝ⁴.',
      ja: 'a を固定して b ∈ ℂ を動かしたスライス。a を変えると ℝ⁴ の中でスライスが変形する。',
    },
    params: [
      { kind: 'range', key: 're', label: { en: 'Re a', ja: 'Re a' }, min: -2, max: 2, step: 0.01, default: -1 },
      { kind: 'range', key: 'im', label: { en: 'Im a', ja: 'Im a' }, min: -2, max: 2, step: 0.01, default: 0 },
      resolution(260, 100, 500), iterations(50), minIter(15),
    ],
    generate: (p) => biquadraticSlice('b', [num(p, 're'), num(p, 'im')], { min: [-2, -2], max: [2, 2], resolution: num(p, 'resolution'), maxIteration: num(p, 'maxIteration'), minIteration: num(p, 'minIteration') }),
  },
  {
    id: 'imaginary-hypercube', category: 'dynamics', glyph: '❋', pointSize: 1.5,
    name: { en: 'Imaginary hypercube', ja: 'イマジナリー・ハイパーキューブ' },
    description: {
      en: 'Self-similar attractor of eight half-scale contractions toward the vertices of a demi-tesseract.',
      ja: '半超立方体の8頂点に向かう1/2縮小写像たちのアトラクタ。自己相似な4次元フラクタル。',
    },
    params: [{ kind: 'range', key: 'depth', label: { en: 'Depth', ja: '深さ' }, min: 3, max: 7, step: 1, default: 6 }],
    generate: (p) => imaginaryHypercube(num(p, 'depth')),
  },
  {
    id: 'bifmeasure', category: 'dynamics', glyph: '☄', pointSize: 1.2, download: '5.8 MB',
    name: { en: 'Bifurcation measure', ja: '分岐測度' },
    description: {
      en: 'Half a million samples of the bifurcation measure of the biquadratic family — the original Polyvision dataset.',
      ja: '双二次多項式族の分岐測度からの約52万点のサンプル。オリジナル版 Polyvision のデータセット。',
    },
    params: [],
    generate: async (_p, ctx) => parseP4B(await fetchBuffer(new URL('data/bifmeasure.p4b', ctx.baseUrl).href)),
  },
  plyObject('colored-sphere', 'colord_sphere.ply', { en: 'Coloured 3-sphere', ja: '色付き3次元球面' }, {
    en: 'Sample points on S³ coloured by region (original dataset).',
    ja: '領域ごとに色分けされた S³ 上の点群（オリジナルのデータ）。',
  }, '0.5 MB'),
  plyObject('elongated-sphere-12', 'elongated_sphere1.2.ply', { en: 'Elongated sphere ×1.2', ja: '伸ばした球面 ×1.2' }, {
    en: 'A 3-sphere stretched by 1.2 along one hidden direction. Can you find which?',
    ja: 'ある方向に 1.2 倍伸ばした3次元球面。どの方向か分かるだろうか。',
  }, '0.9 MB'),
  plyObject('elongated-sphere-14', 'elongated_sphere1.4.ply', { en: 'Elongated sphere ×1.4', ja: '伸ばした球面 ×1.4' }, {
    en: 'A 3-sphere stretched by 1.4 along one direction.',
    ja: 'ある方向に 1.4 倍伸ばした3次元球面。',
  }, '0.9 MB'),
  plyObject('elongated-rp-13', 'elongated_rp1.3.ply', { en: 'Elongated ℝP² ×1.3', ja: '伸ばした ℝP² ×1.3' }, {
    en: 'The projective plane built from a sphere stretched by 1.3.',
    ja: '1.3 倍に伸ばした球面から作った射影平面。',
  }, '0.9 MB'),
  plyObject('elongated-rp-14', 'elongated_rp1.4.ply', { en: 'Elongated ℝP² ×1.4', ja: '伸ばした ℝP² ×1.4' }, {
    en: 'The projective plane built from a sphere stretched by 1.4.',
    ja: '1.4 倍に伸ばした球面から作った射影平面。',
  }, '0.9 MB'),
  {
    id: 'random-dots', category: 'data', glyph: '⁘', pointSize: 5,
    name: { en: 'Random dots', ja: 'ランダムドット' },
    description: {
      en: 'Uniform random points in the hypercube — no structure, only motion reveals depth.',
      ja: '超立方体内の一様乱数点。構造はなく、動きだけが奥行きを伝える。',
    },
    params: [{ kind: 'range', key: 'count', label: { en: 'Points', ja: '点数' }, min: 10, max: 5000, step: 10, default: 300 }],
    generate: (p, ctx) => randomDots(num(p, 'count'), createRng(ctx.seed)),
  },
];

export const CATEGORY_LABELS: Record<Category, I18n> = {
  polytopes: { en: 'Polytopes', ja: '多胞体' },
  manifolds: { en: 'Surfaces & manifolds', ja: '曲面と多様体' },
  dynamics: { en: 'Complex dynamics', ja: '複素力学系' },
  data: { en: 'Datasets', ja: 'データセット' },
};

export function findObject(id: string): ObjectDef | undefined {
  return CATALOG.find((o) => o.id === id);
}

export function defaultParams(def: ObjectDef): Params {
  const p: Params = {};
  for (const d of def.params) p[d.key] = Array.isArray(d.default) ? d.default.slice() : d.default;
  return p;
}
