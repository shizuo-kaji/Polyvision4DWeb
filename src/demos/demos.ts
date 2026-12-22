import { defaultParams, findObject, type I18n, type Params } from '../geometry/catalog';
import { identity, type Mat4 } from '../math/mat4';
import { coordinatePlaneRotation, diagonalOrientation } from '../math/rotation4d';
import { loadObject, updateParam } from '../state/loader';
import { scene } from '../state/scene';
import { useStore, type ColorMode, type Layout, type ProjMode, type RenderMode, type SliceFrame, type SliceMode } from '../state/store';

export interface DemoScene {
  id: string;
  tag: I18n;
  title: I18n;
  story: I18n;
  tryIt: I18n;
  predict?: { question: I18n; answer: I18n };
  objectId: string;
  params?: Params;
  renderMode: RenderMode;
  surfaceOpacity?: number;
  layout: Layout;
  selected?: number;
  perspective: boolean;
  projMode?: ProjMode;
  cameraW?: number;
  colorMode?: ColorMode;
  glow?: boolean;
  isoContours?: boolean;
  pointScale?: number;
  spinning: boolean;
  omega?: number[];
  spinSpeed?: number;
  sliceMode: SliceMode;
  sliceFrame?: SliceFrame;
  slicePos?: number;
  sliceWidth?: number;
  sliceAuto?: boolean;
  sliceSpeed?: number;
  rotation?: () => Mat4;
}

export const DEMO_SCENES: DemoScene[] = [
  {
    id: 'tesseract-inside-out',
    tag: { en: '4D Perspective', ja: '4次元透視' },
    title: { en: 'A Tesseract Turning Inside-Out', ja: '裏返る超立方体' },
    story: {
      en: 'Rotate a hypercube into its hidden 4th axis with 4D perspective turned on. As cells pass near the 4D eye, the inner cube inflates and swallows the outer one.',
      ja: '4次元透視をオンにして隠れた軸方向へ回すと、4次元の視点に近づいた内側の立方体が膨らみ、外側を飲み込んで裏返って見えます。',
    },
    tryIt: {
      en: 'Hold Shift and drag in any view — or hover a vertex to see Linked Brushing across all 4 shadows.',
      ja: 'Shift+ドラッグで4D回転、頂点にホバーすると全4投影に同じ点が連動表示されます。',
    },
    objectId: 'tesseract',
    renderMode: 'surfaceEdges',
    surfaceOpacity: 0.35,
    layout: 'grid',
    selected: 0,
    perspective: true,
    projMode: 'persp',
    cameraW: 2.4,
    colorMode: 'original',
    glow: false,
    pointScale: 1,
    spinning: true,
    omega: [0, 0, 1, 0, 0, 0],
    spinSpeed: 0.7,
    sliceMode: 'off',
  },
  {
    id: 'tesseract-mri',
    tag: { en: 'Exact 4D MRI', ja: '厳密 4次元 MRI' },
    title: { en: 'Slicing a Tilted Hypercube', ja: '斜めの超立方体の厳密断面' },
    story: {
      en: 'Align the tesseract along (1,1,1,1) and cut it with a shared 3D hyperplane. GPU marching tetrahedra render the exact solid cap: point → tetrahedron → truncated tetrahedron → octahedron → and back!',
      ja: '超立方体の対角線 (1,1,1,1) に沿って共通の3次元超平面で厳密に切断します。断面は「点 → 正四面体 → 切頂四面体 → 正八面体 → 切頂四面体 → 正四面体 → 点」と変身します！',
    },
    predict: {
      question: { en: 'What shape sits exactly at the center s = 0?', ja: 'ちょうど中央 s = 0 の断面は何の形？' },
      answer: { en: 'A regular octahedron! Between s = 0 and ±0.5 it is a truncated tetrahedron.', ja: '正八面体です！0 < |s| < 0.5 では切頂四面体になります。' },
    },
    tryIt: {
      en: 'Drag the vertical slice gauge right on the canvas, or switch Shared / Per-view!',
      ja: '投影右端のスライスゲージを直接ドラッグして断面を動かしてみよう。',
    },
    objectId: 'tesseract',
    renderMode: 'surfaceEdges',
    surfaceOpacity: 0.45,
    layout: 'focus',
    selected: 0,
    perspective: false,
    projMode: 'ortho',
    colorMode: 'original',
    glow: false,
    pointScale: 1,
    spinning: false,
    sliceMode: 'section',
    sliceFrame: 'shared',
    slicePos: 0,
    sliceWidth: 0.14,
    sliceAuto: true,
    sliceSpeed: 0.5,
    rotation: diagonalOrientation,
  },
  {
    id: 'chirality-flip',
    tag: { en: '4D Mirroring', ja: '4次元鏡像反転' },
    title: { en: 'Flipping a Trefoil Into Its Mirror Image', ja: '三葉結び目を4次元で裏返す' },
    story: {
      en: 'A left-handed and right-handed trefoil can never be turned into each other in 3D. Rotate this pure 3D trefoil (w = 0) by 180° in the xw-plane and it returns as its exact mirror twin!',
      ja: '右手系と左手系の三葉結び目は3次元では絶対に重ねられません。しかし xw 平面で180°回すと、鏡に映した鏡像そのものとして戻ってきます！',
    },
    tryIt: {
      en: 'Click "Flip 180° in XW" below and watch it flatten into the xy-plane and invert.',
      ja: '下の「XW 180°反転」を押して、平らになってから裏返る瞬間を見てみよう。',
    },
    objectId: 'trefoil-4d',
    params: { resolution: 140, wLift: 0, unknot: 0 },
    renderMode: 'surfaceEdges',
    surfaceOpacity: 0.72,
    layout: 'grid',
    selected: 0,
    perspective: true,
    projMode: 'persp',
    cameraW: 2.8,
    colorMode: 'original',
    glow: false,
    pointScale: 1,
    spinning: false,
    sliceMode: 'off',
  },
  {
    id: 'unknot-trefoil',
    tag: { en: '4D Knot Theory', ja: '4次元結び目理論' },
    title: { en: 'Unknotting a Trefoil in 4D', ja: '4次元でほどける三葉結び目' },
    story: {
      en: 'In 4D, every 1D knot can be untied! Lift one strand into the w dimension so it passes cleanly past the crossing without touching, then drop it back as a simple loop.',
      ja: '4次元空間ではどんな1次元の結び目もすべてほどけます。交差の一部を w 方向に持ち上げてすり抜けさせれば、単純な輪に変わります。',
    },
    tryIt: {
      en: 'Click "Lift & Unknot" below or scrub w-Lift and Crossing flip in the Inspector.',
      ja: '下の「持ち上げてほどく」か、インスペクタの w 方向リフトを動かそう。',
    },
    objectId: 'trefoil-4d',
    params: { resolution: 140, wLift: 0.85, unknot: 0.0 },
    renderMode: 'surfaceEdges',
    surfaceOpacity: 0.75,
    layout: 'grid',
    selected: 0,
    perspective: false,
    projMode: 'ortho',
    colorMode: 'hidden',
    glow: false,
    pointScale: 1,
    spinning: true,
    omega: [0, 0, 0.5, 0, 0, 0.3],
    spinSpeed: 0.45,
    sliceMode: 'off',
  },
  {
    id: 'klein-untangled',
    tag: { en: '4D Embedding', ja: '4次元埋め込み' },
    title: { en: 'Klein Bottle Without Self-Intersection', ja: '自己交差のないクラインの壺' },
    story: {
      en: 'In 3D, a Klein bottle must pierce its own wall. Coloured by the hidden coordinate with w-contours on, you can read that apparent crossings sit at completely different 4D depths.',
      ja: '3次元では必ず自分自身を貫いてしまうクラインの壺。隠れた座標の色と w 等高線を見れば、交差に見える場所が4次元では別の奥行きにあることが一目で分かります。',
    },
    tryIt: {
      en: 'Compare the four projections: where one view looks pinched, another separates it.',
      ja: '4つの投影を見比べて、重なりが解けて見える投影を探してみよう。',
    },
    objectId: 'klein-bottle',
    renderMode: 'surfaceEdges',
    surfaceOpacity: 0.58,
    layout: 'grid',
    selected: 0,
    perspective: false,
    projMode: 'ortho',
    colorMode: 'hidden',
    isoContours: true,
    glow: false,
    pointScale: 1,
    spinning: true,
    omega: [0, 0, 0.7, 0.5, 0, 0],
    spinSpeed: 0.5,
    sliceMode: 'off',
  },
  {
    id: 'sphere-circle-link',
    tag: { en: '4D Topology', ja: '4次元トポロジー' },
    title: { en: 'A Circle Linked with a 2-Sphere', ja: '2次元球面と円環の絡み目' },
    story: {
      en: 'In 3D, a closed ring cannot stay trapped around a hollow sphere without intersecting it. In 4D, S² and S¹ stay strictly apart yet remain inseparably linked (linking number 1)!',
      ja: '3次元では円環は球面と交わらずに絡み合えませんが、4次元空間では S² と S¹ が一度も触れずにしっかりと絡み合います（絡み数 1）。',
    },
    tryIt: {
      en: 'Press X for Section mode near w = 0: you see a sphere with one ring point inside and one outside!',
      ja: 'X キーで w = 0 付近の断面を見ると、球面の内側と外側に1点ずつリングが現れます！',
    },
    objectId: 'linked-s2-s1',
    renderMode: 'surfaceEdges',
    surfaceOpacity: 0.48,
    layout: 'grid',
    selected: 0,
    perspective: true,
    projMode: 'persp',
    cameraW: 2.8,
    colorMode: 'original',
    glow: false,
    pointScale: 1,
    spinning: true,
    omega: [0, 0, 0.8, 0.4, 0, 0.3],
    spinSpeed: 0.55,
    sliceMode: 'off',
  },
  {
    id: 'spun-trefoil-demo',
    tag: { en: 'Knotted 2-Sphere', ja: '結ばれた2次元球面' },
    title: { en: 'Artin’s Spun Trefoil S² ⊂ ℝ⁴', ja: 'アルティンの回転三葉結び目' },
    story: {
      en: 'Circles cannot knot in 4D — so mathematicians stepped up a dimension! Spinning a trefoil arc around a plane produces a genuinely knotted 2-sphere embedded in ℝ⁴.',
      ja: '4次元では1次元の円は結べませんが、次元を1つ上げると2次元球面 S² は結ぶことができます！三葉の弧を回転させて作られる不思議な曲面です。',
    },
    tryIt: {
      en: 'Enable Section mode (X) to slice the knotted sphere into knotted 3D loops!',
      ja: 'X キーで断面スライスすると、結ばれた球面の切り口が観察できます。',
    },
    objectId: 'spun-trefoil',
    renderMode: 'surfaceEdges',
    surfaceOpacity: 0.55,
    layout: 'grid',
    selected: 0,
    perspective: false,
    projMode: 'ortho',
    colorMode: 'original',
    isoContours: true,
    glow: false,
    pointScale: 1,
    spinning: true,
    omega: [0, 0, 0.55, 0.35, 0, 0.6],
    spinSpeed: 0.5,
    sliceMode: 'off',
  },
  {
    id: 'riemann-unwrap',
    tag: { en: 'Complex Geometry', ja: '複素幾何' },
    title: { en: 'Untangling a Riemann Surface w = √z', ja: 'リーマン面 w = √z のほどけ' },
    story: {
      en: 'As the graph (x+iy) = (z+iw)², the views that hide x or y show one smooth embedded sheet with zero self-intersections, while the views hiding z or w pinch it along a branch cut!',
      ja: '(x+iy) = (z+iw)² のグラフなので、x や y を隠す投影では滑らかな1枚の曲面に見え、z や w を隠す投影にだけ分岐線（自己交差）が現れます。',
    },
    tryIt: {
      en: 'Compare YZW and ZWX (clean) against XYZ and WXY (branch cut), or raise Sheets (k) to 5!',
      ja: '滑らかな YZW/ZWX と、分岐線が見える XYZ/WXY を見比べてみよう。',
    },
    objectId: 'riemann-surface',
    params: { sheets: 2, resolution: 120, grid: true },
    renderMode: 'surfaceEdges',
    surfaceOpacity: 0.62,
    layout: 'grid',
    selected: 0,
    perspective: false,
    projMode: 'ortho',
    colorMode: 'original',
    isoContours: true,
    glow: false,
    pointScale: 1,
    spinning: false,
    sliceMode: 'ghost',
    sliceFrame: 'perView',
    slicePos: 0,
    sliceWidth: 0.16,
    sliceAuto: true,
    sliceSpeed: 0.5,
  },
  {
    id: 'fermat-cy',
    tag: { en: 'Algebraic Geometry', ja: '代数幾何' },
    title: { en: 'Fermat Surface z₁ⁿ + z₂ⁿ = 1 in ℂ²', ja: 'フェルマー曲線 z₁ⁿ + z₂ⁿ = 1' },
    story: {
      en: 'The famous Hanson visualization of a complex algebraic curve inside ℂ² ≅ ℝ⁴ (the building block of Calabi–Yau manifolds). Each coloured patch is one complex root sheet.',
      ja: 'カラビ–ヤウ多様体の模型としても有名な複素代数曲線の可視化。各色のパッチが複素数乗根の分枝に対応し、4次元で滑らかに貼り合わされます。',
    },
    tryIt: {
      en: 'Change Degree (n) in the Inspector from 2 to 5 to grow more handles!',
      ja: 'インスペクタで次数 (n) を 2〜5 に変えて種数の変化を見てみよう。',
    },
    objectId: 'fermat-surface',
    params: { degree: 3, seg: 14 },
    renderMode: 'surfaceEdges',
    surfaceOpacity: 0.62,
    layout: 'grid',
    selected: 0,
    perspective: true,
    projMode: 'persp',
    cameraW: 2.8,
    colorMode: 'original',
    isoContours: true,
    glow: false,
    pointScale: 1,
    spinning: true,
    omega: [0.3, 0, 0.7, 0.35, 0, 0.4],
    spinSpeed: 0.48,
    sliceMode: 'off',
  },
  {
    id: 'hopf-isoclinic',
    tag: { en: 'Stereographic S³', ja: 'S³ 立体射影' },
    title: { en: 'Hopf Fibration & Isoclinic Dance', ja: 'ホップ束と等傾回転の舞' },
    story: {
      en: 'In conformal stereographic projection, the 3-sphere’s great circles become nested Villarceau rings in ℝ³. An equal double rotation (xy + zw) slides every point smoothly along its own fibre.',
      ja: '共形な立体射影では、3次元球面上の大円束が美しい入れ子のリング（ヴィラルソー円）になります。等傾回転 (xy + zw) ですべての点が自分のファイバー上を滑ります。',
    },
    tryIt: {
      en: 'Press V to cycle Ortho / 4D Persp / S³ Stereo and compare the geometry!',
      ja: 'V キーで「平行 / 4D透視 / S³立体射影」を切り替えて見比べてみよう。',
    },
    objectId: 'hopf',
    params: { fibres: 240, points: 160 },
    renderMode: 'points',
    layout: 'diamond',
    selected: 0,
    perspective: false,
    projMode: 'stereo',
    cameraW: 2.1,
    colorMode: 'original',
    glow: true,
    pointScale: 1.15,
    spinning: true,
    omega: [1, 0, 0, 0, 0, 1],
    spinSpeed: 0.65,
    sliceMode: 'off',
  },
  {
    id: 'six-hundred-mri',
    tag: { en: 'Regular Polytope', ja: '正多胞体 MRI' },
    title: { en: '600-Cell: Exact Tetrahedral Cross-Sections', ja: '正六百胞体の厳密断面ツアー' },
    story: {
      en: 'All 600 tetrahedral cells of the 600-cell sliced live by one shared 3D hyperplane! Its cross-section bursts through shells of icosahedral and golden-ratio symmetry.',
      ja: '正六百胞体の全600個の正四面体胞を、GPUで厳密に輪切りにします。正二十面体などの黄金比対称な多面体断面が次々と浮かび上がります！',
    },
    tryIt: {
      en: 'Switch between Section (X) and S³ Stereo (V) to see its curved soap-bubble cousin!',
      ja: 'X キーで断面モード、V キーで立体射影（シャボン玉状の美しい投影）に切替できます。',
    },
    objectId: 'six-hundred-cell',
    renderMode: 'surfaceEdges',
    surfaceOpacity: 0.28,
    layout: 'focus',
    selected: 0,
    perspective: false,
    projMode: 'ortho',
    colorMode: 'original',
    glow: false,
    pointScale: 1,
    spinning: false,
    sliceMode: 'section',
    sliceFrame: 'shared',
    slicePos: 0,
    sliceWidth: 0.12,
    sliceAuto: true,
    sliceSpeed: 0.4,
  },
  {
    id: 'mandelbrot-c2',
    tag: { en: 'Complex Dynamics', ja: '複素力学系' },
    title: { en: 'Mandelbrot Trio Inside ℂ²', ja: 'ℂ² に潜むマンデルブロ三重像' },
    story: {
      en: 'The biquadratic family (z² + a)² + b contains three symmetric copies of the Mandelbrot set in ℝ⁴. Rotate between them to see how all three slices interlock at the origin.',
      ja: '双二次多項式族 (z² + a)² + b のパラメータ空間 ℝ⁴ には、3回対称に配置されたマンデルブロ集合が潜んでいます。原点で交わる3枚のフラクタルを回り込んで眺めましょう。',
    },
    tryIt: {
      en: 'Load the 524k Bifurcation Measure below to explore the full 4D fractal cloud with MRI slicing!',
      ja: '下のボタンで52万点の分岐測度をロードし、4次元MRI断面で探索できます。',
    },
    objectId: 'mandelbrot',
    params: { resolution: 400, maxIteration: 100, minIteration: 15, symmetries: true },
    renderMode: 'points',
    layout: 'grid',
    selected: 0,
    perspective: false,
    projMode: 'ortho',
    colorMode: 'original',
    glow: true,
    pointScale: 1.25,
    spinning: true,
    omega: [0.3, 0, 0.8, 0, 0.5, 0.3],
    spinSpeed: 0.5,
    sliceMode: 'off',
  },
];

export function applyDemo(index: number) {
  const n = DEMO_SCENES.length;
  const idx = ((index % n) + n) % n;
  const demo = DEMO_SCENES[idx];
  const def = findObject(demo.objectId);
  const st = useStore.getState();
  const slicePos = demo.slicePos ?? 0;
  const projMode: ProjMode = demo.projMode ?? (demo.perspective ? 'persp' : 'ortho');

  st.set({
    mode: 'explore',
    demoOpen: true,
    demoCollapsed: false,
    demoIndex: idx,
    visibility: 'all',
    layout: demo.layout,
    selected: demo.selected ?? 0,
    projMode,
    perspective: projMode === 'persp',
    cameraW: demo.cameraW ?? 3,
    renderMode: demo.renderMode,
    surfaceOpacity: demo.surfaceOpacity ?? st.surfaceOpacity,
    colorMode: demo.colorMode ?? 'original',
    isoContours: demo.isoContours ?? false,
    glow: demo.glow ?? false,
    pointScale: demo.pointScale ?? 1,
    mirror: false,
    spinning: demo.spinning,
    omega: demo.omega ? demo.omega.slice() : st.omega,
    spinSpeed: demo.spinSpeed ?? 0.6,
    sliceMode: demo.sliceMode,
    sliceFrame: demo.sliceFrame ?? 'perView',
    slicePos,
    sliceWidth: demo.sliceWidth ?? 0.14,
    sliceAuto: demo.sliceAuto ?? false,
    sliceSpeed: demo.sliceSpeed ?? 0.6,
    zoom: 1,
  });

  scene.setSlicePos(slicePos);
  scene.animateTo(demo.rotation ? demo.rotation() : identity(), 0.7);
  const params = def ? (demo.params ? { ...defaultParams(def), ...demo.params } : defaultParams(def)) : undefined;
  void loadObject(demo.objectId, params, { keepRotation: true });
}

export function applyDemoById(id: string): boolean {
  const idx = DEMO_SCENES.findIndex((d) => d.id === id);
  if (idx < 0) return false;
  applyDemo(idx);
  return true;
}

export function triggerChiralityFlip() {
  scene.animateTo(coordinatePlaneRotation(0, 3, Math.PI), 1.4);
}

export function toggleUnknotStep() {
  const st = useStore.getState();
  const cur = Number(st.params.unknot ?? 0);
  updateParam('wLift', cur < 0.5 ? 0.9 : 0);
  updateParam('unknot', cur < 0.5 ? 1.0 : 0.0);
}

export function launchBifurcationMri() {
  const st = useStore.getState();
  st.set({
    projMode: 'ortho',
    perspective: false,
    colorMode: 'original',
    glow: true,
    pointScale: 1.1,
    sliceMode: 'ghost',
    sliceFrame: 'perView',
    slicePos: 0,
    sliceWidth: 0.18,
    sliceAuto: true,
    sliceSpeed: 0.45,
    spinning: true,
    omega: [0.25, 0, 0.7, 0, 0.45, 0.2],
    spinSpeed: 0.4,
    layout: 'grid',
    visibility: 'all',
  });
  scene.setSlicePos(0);
  void loadObject('bifmeasure', undefined, { keepRotation: true });
}
