import * as THREE from 'three';
import { POINTS_FRAGMENT, POINTS_VERTEX } from './shaders';
import { multiply, multiplyInto, toColumnMajor, type Mat4 } from '../math/mat4';
import { bivectorPlanes, projectionInfo, projectionMatrices, sharedSliceNormal, type ProjectionSet } from '../math/rotation4d';
import type { PointCloud4D } from '../geometry/cloud';
import type { Layout, ProjMode, RenderMode, SliceFrame, SliceMode } from '../state/store';
import { SurfaceView, surfaceGeometry, type SurfaceGeometry } from './SurfaceView';
import { SectionView, sectionGeometry, type SectionGeometry } from './SectionView';
import { OitComposer } from './oit';

export const VIEW_AXIS_COLORS = ['#ff5c6c', '#6cf28c', '#5c9eff', '#ffc74d'];
export const AXIS_LETTERS = ['x', 'y', 'z', 'w'];

const FOV = 32;
const BASE_DIST = 4.6;
const DIAMOND: [number, number][] = [[-2.25, 0], [0, 1.2], [2.25, 0], [0, -1.2]];

export interface ViewRect {
  view: number;
  /** CSS pixels, origin top-left of the canvas. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FrameState {
  rotation: Mat4;
  target: Mat4 | null;
  projectionSet: ProjectionSet;
  views: number[];
  selected: number;
  layout: Layout;
  perspective: boolean;
  projMode: ProjMode;
  cameraW: number;
  mirror: boolean;
  pointSize: number;
  hiddenColor: boolean;
  glow: boolean;
  fog: number;
  renderMode: RenderMode;
  surfaceOpacity: number;
  sliceMode: SliceMode;
  sliceFrame: SliceFrame;
  slicePos: number;
  sliceWidth: number;
  isoContours: boolean;
  oit: boolean;
  showSpinPlanes: boolean;
  omega: number[];
  moving: boolean;
  zoom: number;
  showGizmo: boolean;
  showLabels: boolean;
  pvpActive: boolean;
  hoverHandle: { view: number; axis: number } | null;
  hoverPoint: [number, number, number, number] | null;
  targetLabel: string;
}

export interface GaugeRect {
  view: number;
  x: number;
  y: number;
  w: number;
  h: number;
  sign: 1 | -1;
}

export function makeMaterial(): THREE.RawShaderMaterial {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: POINTS_VERTEX,
    fragmentShader: POINTS_FRAGMENT,
    uniforms: {
      uRot: { value: new THREE.Matrix4() },
      uScale: { value: 1 },
      uMirror: { value: 1 },
      uPersp: { value: 0 },
      uProjMode: { value: 0 },
      uCamW: { value: 3 },
      uSize: { value: 3 },
      uViewH: { value: 900 },
      uSizeRef: { value: 1 },
      uHidden: { value: 0 },
      uDepth: { value: new THREE.Vector2(3, 2) },
      uFog: { value: 0.3 },
      uSliceMode: { value: 0 },
      uSlicePos: { value: 0 },
      uSliceHalf: { value: 0.14 },
      uSliceNormal: { value: new THREE.Vector4(0, 0, 0, 1) },
      uStride: { value: 1 },
      uGlow: { value: 0 },
      uOpacity: { value: 1 },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uTintMix: { value: 0 },
    },
    depthTest: true,
    depthWrite: true,
    transparent: false,
    alphaToCoverage: true,
  });
}

function setGlow(m: THREE.RawShaderMaterial, glow: boolean) {
  if ((m.uniforms.uGlow.value > 0.5) === glow) return;
  m.uniforms.uGlow.value = glow ? 1 : 0;
  m.transparent = glow;
  m.depthWrite = !glow;
  m.alphaToCoverage = !glow;
  m.blending = glow ? THREE.CustomBlending : THREE.NormalBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneFactor;
  m.needsUpdate = true;
}

/**
 * Draws the four 3D projections of a 4D point cloud. A single WebGL canvas is split into viewports
 * (scissor) for the grid / focus layouts; the "diamond" layout reproduces the original VR arrangement
 * (XYZ left, YZW top, ZWX right, WXY bottom) inside one shared perspective view.
 */
export class Renderer4D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 100);
  private overlay: CanvasRenderingContext2D;
  private geometry: THREE.BufferGeometry | null = null;
  private cloudData: PointCloud4D | null = null;
  private surfaceGeometry: SurfaceGeometry | null = null;
  private sectionGeometry: SectionGeometry | null = null;
  private surfaces: SurfaceView[] = [];
  private sections: SectionView[] = [];
  private oit: OitComposer;
  private points: THREE.Points[] = [];
  private targets: THREE.Points[] = [];
  private axisLines: THREE.LineSegments[] = [];
  private axisLineSet: ProjectionSet | null = null;
  private radius = 1;
  private basePointSize = 3;
  private scratchPR = new Float64Array(16);
  rects: ViewRect[] = [];
  gaugeRects: GaugeRect[] = [];
  private centers: THREE.Vector3[] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  /** Orbit of the 3D camera shared by all projections. */
  orbit = { yaw: 0.55, pitch: 0.32 };
  private width = 1;
  private height = 1;
  private layoutMode: Layout = 'grid';
  private last: FrameState | null = null;
  private pipRects: (ViewRect | null)[] = [null, null, null, null];

  constructor(readonly canvas: HTMLCanvasElement, overlay: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.overlay = overlay.getContext('2d')!;
    this.oit = new OitComposer(this.renderer);
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Points(new THREE.BufferGeometry(), makeMaterial());
      p.frustumCulled = false;
      p.visible = false;
      this.points.push(p);
      this.scene.add(p);
      const surface = new SurfaceView();
      this.surfaces.push(surface);
      this.scene.add(surface);
      const section = new SectionView();
      this.sections.push(section);
      this.scene.add(section);
      const t = new THREE.Points(new THREE.BufferGeometry(), makeMaterial());
      t.frustumCulled = false;
      t.visible = false;
      this.targets.push(t);
      this.scene.add(t);
      const lines = new THREE.LineSegments(
        new THREE.BufferGeometry(),
        new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.4, depthWrite: false }),
      );
      lines.visible = false;
      this.axisLines.push(lines);
      this.scene.add(lines);
    }
  }

  get pixelRatio(): number {
    return this.renderer.getPixelRatio();
  }

  setCloud(cloud: PointCloud4D | null, pointSize: number) {
    this.cloudData = cloud;
    this.surfaceGeometry?.faces.dispose();
    this.surfaceGeometry?.edges.dispose();
    this.surfaceGeometry?.stereoEdges?.dispose();
    this.sectionGeometry?.geometry.dispose();
    this.surfaceGeometry = cloud?.surface ? surfaceGeometry(cloud.surface) : null;
    this.sectionGeometry = cloud?.surface ? sectionGeometry(cloud.surface) : null;
    for (const surface of this.surfaces) surface.setGeometry(this.surfaceGeometry);
    for (const section of this.sections) section.setGeometry(this.sectionGeometry);
    this.geometry?.dispose();
    this.geometry = null;
    this.basePointSize = pointSize;
    if (!cloud) {
      for (const p of [...this.points, ...this.targets]) p.geometry = new THREE.BufferGeometry();
      return;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(cloud.positions, 4));
    g.setAttribute('color', new THREE.BufferAttribute(cloud.colors, 3, true));
    this.geometry = g;
    this.radius = cloud.radius || 1;
    for (const p of [...this.points, ...this.targets]) p.geometry = g;
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.oit.resize(this.width, this.height, this.pixelRatio);
    const c = this.overlay.canvas;
    const dpr = this.pixelRatio;
    c.width = Math.round(this.width * dpr);
    c.height = Math.round(this.height * dpr);
  }

  private buildAxisLines(set: ProjectionSet) {
    if (this.axisLineSet === set) return;
    this.axisLineSet = set;
    for (let v = 0; v < 4; v++) {
      const info = projectionInfo(set, v);
      const pos: number[] = [];
      const col: number[] = [];
      for (let k = 0; k < 3; k++) {
        const a = [0, 0, 0];
        const b = [0, 0, 0];
        a[k] = -1.12;
        b[k] = 1.12;
        pos.push(...a, ...b);
        const c = new THREE.Color(VIEW_AXIS_COLORS[info.shown[k]]);
        col.push(c.r * 0.35, c.g * 0.35, c.b * 0.35, c.r, c.g, c.b);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      this.axisLines[v].geometry.dispose();
      this.axisLines[v].geometry = g;
    }
  }

  /** Split the canvas among the visible projections. */
  computeLayout(views: number[], selected: number, layout: Layout): ViewRect[] {
    const W = this.width;
    const H = this.height;
    const gap = 8;
    const n = views.length;
    const rects: ViewRect[] = [];
    if (n === 0) return rects;
    if (layout === 'diamond' || n === 1) {
      for (const v of views) rects.push({ view: v, x: 0, y: 0, w: W, h: H });
      return rects;
    }
    if (layout === 'focus') {
      const main = views.includes(selected) ? selected : views[0];
      const rest = views.filter((v) => v !== main);
      const landscape = W >= H;
      if (landscape) {
        const sw = Math.min(W * 0.3, (H - gap * (rest.length - 1)) / rest.length * 1.25);
        rects.push({ view: main, x: 0, y: 0, w: W - sw - gap, h: H });
        const sh = (H - gap * (rest.length - 1)) / rest.length;
        rest.forEach((v, i) => rects.push({ view: v, x: W - sw, y: i * (sh + gap), w: sw, h: sh }));
      } else {
        const sh = Math.min(H * 0.28, (W - gap * (rest.length - 1)) / rest.length);
        rects.push({ view: main, x: 0, y: 0, w: W, h: H - sh - gap });
        const sw = (W - gap * (rest.length - 1)) / rest.length;
        rest.forEach((v, i) => rects.push({ view: v, x: i * (sw + gap), y: H - sh, w: sw, h: sh }));
      }
      return rects;
    }
    // grid
    const aspect = W / H;
    let cols: number;
    if (n === 2) cols = aspect >= 1 ? 2 : 1;
    else if (n === 3) cols = aspect > 1.5 ? 3 : aspect < 0.66 ? 1 : 2;
    else cols = aspect > 2.6 ? 4 : aspect < 0.45 ? 1 : 2;
    const rows = Math.ceil(n / cols);
    const cw = (W - gap * (cols - 1)) / cols;
    const ch = (H - gap * (rows - 1)) / rows;
    views.forEach((v, i) => {
      const r = Math.floor(i / cols);
      let c = i % cols;
      // centre an incomplete last row
      const inRow = r === rows - 1 ? n - r * cols : cols;
      const offset = ((cols - inRow) * (cw + gap)) / 2;
      rects.push({ view: v, x: c * (cw + gap) + offset, y: r * (ch + gap), w: cw, h: ch });
      c++;
    });
    return rects;
  }

  /** Camera basis vectors in display (world) coordinates. */
  basis(): { right: THREE.Vector3; up: THREE.Vector3; back: THREE.Vector3 } {
    const { yaw, pitch } = this.orbit;
    const back = new THREE.Vector3(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const up = new THREE.Vector3().crossVectors(back, right);
    return { right, up, back };
  }

  private cameraDistance(zoom: number, viewAspect = 1): number {
    // single projection: keep the unit ball (plus labels) inside both the height and the width
    if (this.layoutMode !== 'diamond' || (this.last?.views.length ?? 4) < 2) return (BASE_DIST * Math.max(1, 0.92 / viewAspect)) / zoom;
    // fit the whole arrangement (half extents incl. labels) into the canvas
    const aspect = this.width / this.height;
    const t = Math.tan((FOV * Math.PI) / 360);
    return Math.max(2.85, 3.55 / aspect) / t / zoom;
  }

  private placeCamera(rect: ViewRect, zoom: number) {
    const { back } = this.basis();
    const d = this.cameraDistance(zoom, rect.w / rect.h);
    this.camera.position.copy(back).multiplyScalar(d);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, 0);
    this.camera.aspect = rect.w / rect.h;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  private updateCenters(layout: Layout) {
    const { right, up } = this.basis();
    for (let v = 0; v < 4; v++) {
      if (layout === 'diamond') {
        const [ox, oy] = DIAMOND[v];
        this.centers[v].copy(right).multiplyScalar(ox).addScaledVector(up, oy);
      } else this.centers[v].set(0, 0, 0);
    }
  }

  private setViewport(r: ViewRect) {
    const y = this.height - r.y - r.h;
    this.renderer.setViewport(r.x, y, r.w, r.h);
    this.renderer.setScissor(r.x, y, r.w, r.h);
  }

  private configureMaterial(m: THREE.RawShaderMaterial, PR: Mat4, s: FrameState, rect: ViewRect, center: THREE.Vector3, sliceNormal: [number, number, number, number], sizeScale = 1) {
    const u = m.uniforms;
    (u.uRot.value as THREE.Matrix4).fromArray(toColumnMajor(PR));
    u.uScale.value = 1 / this.radius;
    u.uMirror.value = s.mirror ? -1 : 1;
    const pMode = s.projMode === 'stereo' ? 2 : s.projMode === 'persp' || s.perspective ? 1 : 0;
    u.uPersp.value = pMode === 1 ? 1 : 0;
    u.uProjMode.value = pMode;
    u.uCamW.value = Math.max(1.15, s.cameraW);
    u.uSize.value = this.basePointSize * s.pointSize * this.pixelRatio * sizeScale;
    u.uViewH.value = rect.h;
    u.uSizeRef.value = this.camera.projectionMatrix.elements[5] / BASE_DIST;
    u.uHidden.value = s.hiddenColor ? 1 : 0;
    const dist = this.camera.position.distanceTo(center);
    u.uDepth.value.set(dist - 1, 2);
    u.uFog.value = s.fog;
    u.uSliceMode.value = s.sliceMode === 'section' ? 3 : s.sliceMode === 'clip' ? 2 : s.sliceMode === 'ghost' ? 1 : 0;
    u.uSlicePos.value = s.slicePos;
    u.uSliceHalf.value = Math.max(0.02, s.sliceWidth);
    (u.uSliceNormal.value as THREE.Vector4).set(sliceNormal[0], sliceNormal[1], sliceNormal[2], sliceNormal[3]);
    const count = this.cloudData?.count ?? 0;
    u.uStride.value = count > 200000 && s.moving ? 4 : 1;
    setGlow(m, s.glow);
  }

  private configureSurface(view: number, rotation: Mat4, settings: FrameState, center: THREE.Vector3, sliceNormal: [number, number, number, number]) {
    const surface = this.surfaces[view];
    surface.position.copy(center);
    const distance = this.camera.position.distanceTo(center);
    surface.update(rotation, this.radius, { ...settings, sliceNormal }, settings.renderMode, distance - 1, 2);
    const section = this.sections[view];
    section.position.copy(center);
    section.update(rotation, this.radius, settings.sliceMode === 'section' && !!this.sectionGeometry, {
      projMode: settings.projMode,
      cameraW: settings.cameraW,
      mirror: settings.mirror,
      slicePos: settings.slicePos,
      sliceNormal,
    });
  }

  private sliceNormalFor(s: FrameState, view: number): [number, number, number, number] {
    if (s.sliceFrame === 'shared') return sharedSliceNormal(s.projectionSet, s.selected, view);
    return [0, 0, 0, 1];
  }

  private renderViewWithOptionalOit(rect: ViewRect, view: number, s: FrameState) {
    const useOit =
      this.oit.supported &&
      s.oit &&
      this.surfaces[view].visible &&
      s.surfaceOpacity < 1 &&
      s.sliceMode !== 'section' &&
      s.sliceMode !== 'clip';
    if (!useOit) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    const sv = this.surfaces[view];
    const faces = sv.faceMesh;
    const prevFacesVis = faces.visible;
    faces.visible = false;
    this.renderer.render(this.scene, this.camera);
    faces.visible = prevFacesVis;
    const edges = sv.edgeLines;
    const prevEdgesVis = edges.visible;
    const prevLinesVis = this.axisLines[view].visible;
    edges.visible = false;
    this.axisLines[view].visible = false;
    const dpr = this.pixelRatio;
    const y = Math.round((this.height - rect.y - rect.h) * dpr);
    this.oit.render(
      { x: Math.round(rect.x * dpr), y, w: Math.round(rect.w * dpr), h: Math.round(rect.h * dpr) },
      () => {
        sv.setOitPass(1);
        this.renderer.render(this.scene, this.camera);
      },
      () => {
        sv.setOitPass(2);
        this.renderer.render(this.scene, this.camera);
      },
    );
    sv.setOitPass(0);
    edges.visible = prevEdgesVis;
    this.axisLines[view].visible = prevLinesVis;
  }

  render(s: FrameState) {
    this.last = s;
    this.layoutMode = s.layout;
    this.buildAxisLines(s.projectionSet);
    this.rects = this.computeLayout(s.views, s.selected, s.layout);
    this.updateCenters(s.layout);
    const r = this.renderer;
    r.setScissorTest(false);
    r.setViewport(0, 0, this.width, this.height);
    r.clear(true, true, true);
    r.setScissorTest(true);
    const Ps = projectionMatrices(s.projectionSet);
    const hasGeom = !!this.geometry;
    for (let i = 0; i < 4; i++) {
      this.points[i].visible = false;
      this.surfaces[i].visible = false;
      this.sections[i].visible = false;
      this.targets[i].visible = false;
      this.axisLines[i].visible = false;
    }
    const diamond = s.layout === 'diamond' && s.views.length > 1;
    this.pipRects = [null, null, null, null];

    if (diamond) {
      const rect = this.rects[0];
      this.setViewport(rect);
      this.placeCamera(rect, s.zoom);
      for (const v of s.views) {
        const sn = this.sliceNormalFor(s, v);
        multiplyInto(this.scratchPR, Ps[v], s.rotation);
        const p = this.points[v];
        p.position.copy(this.centers[v]);
        p.visible = hasGeom && (s.renderMode === 'points' || !this.surfaceGeometry);
        this.configureMaterial(p.material as THREE.RawShaderMaterial, this.scratchPR, s, rect, this.centers[v], sn);
        this.configureSurface(v, this.scratchPR, s, this.centers[v], sn);
        const l = this.axisLines[v];
        l.position.copy(this.centers[v]);
        l.visible = s.showLabels;
      }
      r.render(this.scene, this.camera);
    } else {
      for (const rect of this.rects) {
        const v = rect.view;
        const sn = this.sliceNormalFor(s, v);
        multiplyInto(this.scratchPR, Ps[v], s.rotation);
        this.setViewport(rect);
        this.placeCamera(rect, s.zoom);
        const p = this.points[v];
        p.position.set(0, 0, 0);
        p.visible = hasGeom && (s.renderMode === 'points' || !this.surfaceGeometry);
        this.configureMaterial(p.material as THREE.RawShaderMaterial, this.scratchPR, s, rect, this.centers[v], sn);
        this.configureSurface(v, this.scratchPR, s, this.centers[v], sn);
        const l = this.axisLines[v];
        l.position.set(0, 0, 0);
        l.visible = s.showLabels;
        this.renderViewWithOptionalOit(rect, v, s);
        p.visible = false;
        this.surfaces[v].visible = false;
        this.sections[v].visible = false;
        l.visible = false;

        if (s.target && hasGeom) {
          const size = Math.round(Math.min(rect.w, rect.h) * 0.36);
          const pip: ViewRect = { view: v, x: rect.x + rect.w - size - 10, y: rect.y + 10, w: size, h: size };
          this.pipRects[v] = pip;
          this.setViewport(pip);
          r.clearDepth();
          this.placeCamera(pip, s.zoom);
          const t = this.targets[v];
          t.visible = true;
          multiplyInto(this.scratchPR, Ps[v], s.target);
          this.configureMaterial(t.material as THREE.RawShaderMaterial, this.scratchPR, s, pip, this.centers[v], sn, 0.8);
          const tl = this.axisLines[v];
          tl.visible = s.showLabels;
          r.render(this.scene, this.camera);
          t.visible = false;
          tl.visible = false;
        }
      }
    }
    this.drawOverlay(s);
  }

  /** Screen position (CSS px) of a display-space point in a projection. */
  project(view: number, p: THREE.Vector3, rect: ViewRect): [number, number, number] {
    this.placeCamera(rect, this.last?.zoom ?? 1);
    const q = p.clone().add(this.centers[view]).project(this.camera);
    return [rect.x + ((q.x + 1) / 2) * rect.w, rect.y + ((1 - q.y) / 2) * rect.h, q.z];
  }

  /** World units per CSS pixel at the depth of the projection's centre. */
  worldPerPixel(view: number, rect: ViewRect): number {
    this.placeCamera(rect, this.last?.zoom ?? 1);
    const d = this.camera.position.distanceTo(this.centers[view]);
    return (2 * d * Math.tan((FOV * Math.PI) / 360)) / rect.h;
  }

  /** The view rect under a canvas point, and for the diamond layout the nearest projection. */
  pick(x: number, y: number): ViewRect | null {
    if (!this.rects.length) return null;
    if (this.layoutMode === 'diamond' && this.rects.length > 1) {
      let best: ViewRect | null = null;
      let bd = Infinity;
      for (const r of this.rects) {
        const [cx, cy] = this.project(r.view, new THREE.Vector3(), r);
        const d = Math.hypot(cx - x, cy - y);
        if (d < bd) {
          bd = d;
          best = r;
        }
      }
      return best;
    }
    return this.rects.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) ?? null;
  }

  /** 4D axis handle positions in a projection: display xyz (unit length gizmo) and hidden component. */
  axisHandles(view: number, s: FrameState): { pos: THREE.Vector3; w: number }[] {
    const PR = multiply(projectionMatrices(s.projectionSet)[view], s.rotation);
    const out: { pos: THREE.Vector3; w: number }[] = [];
    for (let k = 0; k < 4; k++) {
      const sign = s.mirror && k === 3 ? -1 : 1;
      out.push({ pos: new THREE.Vector3(PR[k], PR[4 + k], PR[8 + k]).multiplyScalar(sign), w: PR[12 + k] * sign });
    }
    return out;
  }

  /** Hit-test the 4D axis handles (PVP mode). */
  pickHandle(x: number, y: number): { view: number; axis: number } | null {
    const s = this.last;
    if (!s) return null;
    let best: { view: number; axis: number } | null = null;
    let bd = 18;
    for (const r of this.rects) {
      const hs = this.axisHandles(r.view, s);
      hs.forEach((h, k) => {
        const [px, py] = this.project(r.view, h.pos, r);
        const d = Math.hypot(px - x, py - y);
        if (d < bd) {
          bd = d;
          best = { view: r.view, axis: k };
        }
      });
    }
    return best;
  }

  /** Hit-test the draggable 4D slice gauges (P10). */
  pickGauge(x: number, y: number): GaugeRect | null {
    return this.gaugeRects.find((g) => x >= g.x - 8 && x <= g.x + g.w + 8 && y >= g.y - 6 && y <= g.y + g.h + 6) ?? null;
  }

  private project4DPoint(view: number, p: ArrayLike<number>, s: FrameState): { q: THREE.Vector3; w: number } | null {
    const PR = multiply(projectionMatrices(s.projectionSet)[view], s.rotation);
    const sc = 1 / this.radius;
    const x = p[0] * sc, y = p[1] * sc, z = p[2] * sc, w = p[3] * sc * (s.mirror ? -1 : 1);
    const dx = PR[0] * x + PR[1] * y + PR[2] * z + PR[3] * w;
    const dy = PR[4] * x + PR[5] * y + PR[6] * z + PR[7] * w;
    const dz = PR[8] * x + PR[9] * y + PR[10] * z + PR[11] * w;
    const dw = PR[12] * x + PR[13] * y + PR[14] * z + PR[15] * w;
    const pMode = s.projMode === 'stereo' ? 2 : s.projMode === 'persp' || s.perspective ? 1 : 0;
    if (pMode === 2) {
      const r = Math.hypot(dx, dy, dz, dw) || 1;
      const den = 1 - dw / r;
      if (den < 0.08) return null;
      const k = 0.55 / den;
      return { q: new THREE.Vector3(dx * k, dy * k, dz * k), w: dw };
    }
    if (pMode === 1) {
      const den = s.cameraW - dw;
      if (den < 0.08) return null;
      const k = s.cameraW / den;
      return { q: new THREE.Vector3(dx * k, dy * k, dz * k), w: dw };
    }
    return { q: new THREE.Vector3(dx, dy, dz), w: dw };
  }

  /** Linked brushing: find the nearest 4D vertex/point under the cursor (P6). */
  pickCloudPoint(x: number, y: number): [number, number, number, number] | null {
    const s = this.last;
    const cloud = this.cloudData;
    if (!s || !cloud || s.pvpActive) return null;
    const rect = this.pick(x, y);
    if (!rect) return null;
    const pos = cloud.surface && s.renderMode !== 'points' && cloud.surface.positions.length <= 24000
      ? cloud.surface.positions
      : cloud.positions;
    const nPts = pos.length / 4;
    if (nPts === 0 || nPts > 60000) return null;
    const step = Math.max(1, Math.floor(nPts / 4000));
    let best: [number, number, number, number] | null = null;
    let bestD = 16;
    for (let i = 0; i < nPts; i += step) {
      const o = i * 4;
      const pt = [pos[o], pos[o + 1], pos[o + 2], pos[o + 3]] as [number, number, number, number];
      const proj = this.project4DPoint(rect.view, pt, s);
      if (!proj) continue;
      const [sx, sy] = this.project(rect.view, proj.q, rect);
      const d = Math.hypot(sx - x, sy - y);
      if (d < bestD) {
        bestD = d;
        best = pt;
      }
    }
    return best;
  }

  private drawOverlay(s: FrameState) {
    const ctx = this.overlay;
    const dpr = this.pixelRatio;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    this.gaugeRects = [];
    const diamond = s.layout === 'diamond' && s.views.length > 1;
    const colors = VIEW_AXIS_COLORS;
    const letters = AXIS_LETTERS;

    const spinPlanes = s.showSpinPlanes ? bivectorPlanes(s.omega) : null;

    for (const rect of this.rects) {
      const v = rect.view;
      const info = projectionInfo(s.projectionSet, v);
      const selected = v === s.selected;

      if (!diamond) {
        ctx.save();
        roundRect(ctx, rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1, 14);
        ctx.lineWidth = selected ? 1.5 : 1;
        ctx.strokeStyle = selected ? 'rgba(140, 170, 255, 0.75)' : 'rgba(255, 255, 255, 0.08)';
        ctx.stroke();
        ctx.restore();
      }

      let lx: number, ly: number;
      if (diamond) {
        const { up } = this.basis();
        const above = v === 1;
        const [cx, cy] = this.project(v, up.clone().multiplyScalar(above ? 1.3 : -1.3), rect);
        lx = cx - 40;
        ly = above ? cy - 30 : cy + 6;
      } else {
        lx = rect.x + 12;
        ly = rect.y + 12;
      }
      this.drawChip(ctx, lx, ly, info.shown, info.hidden, info.hiddenSign, selected, colors, letters);

      if (s.showLabels) {
        ctx.font = 'italic 600 13px "Inter", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let k = 0; k < 3; k++) {
          const e = new THREE.Vector3();
          e.setComponent(k, 1.24);
          const [px, py] = this.project(v, e, rect);
          ctx.fillStyle = colors[info.shown[k]];
          ctx.globalAlpha = 0.9;
          ctx.fillText(letters[info.shown[k]], px, py);
        }
        ctx.globalAlpha = 1;
      }

      if (spinPlanes) this.drawSpinPlanes(ctx, v, rect, s, spinPlanes);

      if (s.showGizmo || s.pvpActive) this.drawGizmo(ctx, v, rect, s, colors, letters);

      if (s.hoverPoint) this.drawHoverPoint(ctx, v, rect, s, s.hoverPoint);

      if (s.sliceMode !== 'off' && !diamond && rect.h >= 120) {
        const isPrimary = s.sliceFrame === 'perView' || v === s.selected;
        if (isPrimary) {
          this.drawSliceGauge(ctx, v, rect.x + rect.w - 18, rect.y + 42, Math.min(180, rect.h - 90), s, info.hidden, info.hiddenSign, colors, letters);
        } else {
          ctx.save();
          ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
          ctx.fillStyle = 'rgba(255, 219, 140, 0.72)';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.fillText(`MRI:${projectionInfo(s.projectionSet, s.selected).label}`, rect.x + rect.w - 10, rect.y + 14);
          ctx.restore();
        }
      }

      const pip = this.pipRects[v];
      if (pip) {
        ctx.save();
        roundRect(ctx, pip.x + 0.5, pip.y + 0.5, pip.w - 1, pip.h - 1, 10);
        ctx.strokeStyle = 'rgba(255, 200, 120, 0.55)';
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '600 11px "Inter", system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(255, 210, 150, 0.9)';
        ctx.fillText(s.targetLabel, pip.x + 8, pip.y + 7);
        ctx.restore();
      }
    }

    if (s.sliceMode !== 'off' && diamond && this.height >= 160) {
      const selInfo = projectionInfo(s.projectionSet, s.selected);
      this.drawSliceGauge(ctx, s.selected, this.width - 26, 68, Math.min(200, this.height - 160), s, selInfo.hidden, selInfo.hiddenSign, colors, letters);
    }

    if (s.hiddenColor) this.drawTurboLegend(ctx, 14, this.height - 34, projectionInfo(s.projectionSet, s.selected).hiddenSign);
  }

  private drawSpinPlanes(ctx: CanvasRenderingContext2D, v: number, rect: ViewRect, s: FrameState, planes: NonNullable<ReturnType<typeof bivectorPlanes>>) {
    const drawCircle = (u: number[], w: number[], color: string, weight: number) => {
      if (weight < 1e-4) return;
      const segs = 40;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a) * this.radius * 0.98;
        const sa = Math.sin(a) * this.radius * 0.98;
        const p4 = [u[0] * ca + w[0] * sa, u[1] * ca + w[1] * sa, u[2] * ca + w[2] * sa, u[3] * ca + w[3] * sa];
        const proj = this.project4DPoint(v, p4, s);
        if (!proj) { started = false; continue; }
        const [px, py] = this.project(v, proj.q, rect);
        if (!started) { ctx.moveTo(px, py); started = true; }
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    };
    drawCircle(planes.u1, planes.v1, '#7c93ff', planes.w1);
    drawCircle(planes.u2, planes.v2, '#ffc74d', planes.w2);
  }

  private drawHoverPoint(ctx: CanvasRenderingContext2D, v: number, rect: ViewRect, s: FrameState, pt: [number, number, number, number]) {
    const proj = this.project4DPoint(v, pt, s);
    if (!proj) return;
    const [px, py] = this.project(v, proj.q, rect);
    ctx.save();
    ctx.strokeStyle = '#fff1b8';
    ctx.fillStyle = '#fff1b8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px - 12, py); ctx.lineTo(px - 4, py);
    ctx.moveTo(px + 4, py); ctx.lineTo(px + 12, py);
    ctx.moveTo(px, py - 12); ctx.lineTo(px, py - 4);
    ctx.moveTo(px, py + 4); ctx.lineTo(px, py + 12);
    ctx.stroke();
    const info = projectionInfo(s.projectionSet, v);
    const axisLabel = `${info.hiddenSign < 0 ? '−' : ''}${AXIS_LETTERS[info.hidden]}=${proj.w.toFixed(2)}`;
    ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(10, 12, 20, 0.78)';
    roundRect(ctx, px + 11, py - 8, 52, 16, 4);
    ctx.fill();
    ctx.fillStyle = '#fff1b8';
    ctx.fillText(axisLabel, px + 15, py);
    ctx.restore();
  }

  private drawSliceGauge(ctx: CanvasRenderingContext2D, view: number, x: number, y: number, h: number, s: FrameState, hiddenAxis: number, hiddenSign: 1 | -1, colors: string[], letters: string[]) {
    if (h < 40) return;
    this.gaugeRects.push({ view, x: x - 5, y, w: 10, h, sign: hiddenSign });
    ctx.save();
    ctx.fillStyle = 'rgba(10, 12, 20, 0.55)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    roundRect(ctx, x - 4, y, 8, h, 4);
    ctx.fill();
    ctx.stroke();
    const clampedPos = Math.max(-1, Math.min(1, s.slicePos));
    const bandHalf = s.sliceMode === 'section' ? 0.025 : s.sliceWidth;
    const topNorm = 1 - Math.max(-1, Math.min(1, clampedPos + bandHalf));
    const botNorm = 1 - Math.max(-1, Math.min(1, clampedPos - bandHalf));
    const y0 = y + (topNorm * 0.5) * h;
    const y1 = y + (botNorm * 0.5) * h;
    const yc = y + ((1 - clampedPos) * 0.5) * h;
    ctx.fillStyle = s.sliceMode === 'section' ? 'rgba(120, 240, 200, 0.9)' : s.sliceMode === 'clip' ? 'rgba(255, 232, 165, 0.85)' : 'rgba(255, 215, 130, 0.52)';
    roundRect(ctx, x - 3.5, y0, 7, Math.max(3, y1 - y0), 3);
    ctx.fill();
    ctx.fillStyle = '#fff3cf';
    ctx.fillRect(x - 6, yc - 0.9, 12, 1.8);
    ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = colors[hiddenAxis];
    ctx.fillText(`${hiddenSign < 0 ? '−' : ''}${letters[hiddenAxis].toUpperCase()}`, x, y - 4);
    ctx.restore();
  }

  private drawTurboLegend(ctx: CanvasRenderingContext2D, x: number, y: number, hiddenSign: 1 | -1) {
    const w = 112;
    const h = 22;
    ctx.save();
    roundRect(ctx, x, y, w, h, 11);
    ctx.fillStyle = 'rgba(10, 12, 20, 0.62)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();
    const gx = x + 18, gy = y + 7, gw = w - 36, gh = 8;
    const grad = ctx.createLinearGradient(gx, gy, gx + gw, gy);
    grad.addColorStop(0, '#3a57c7');
    grad.addColorStop(0.25, '#1fb9d4');
    grad.addColorStop(0.5, '#6fe56e');
    grad.addColorStop(0.75, '#f6b330');
    grad.addColorStop(1, '#c82a23');
    ctx.fillStyle = grad;
    roundRect(ctx, gx, gy, gw, gh, 4);
    ctx.fill();
    ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(232, 235, 245, 0.8)';
    ctx.fillText(hiddenSign < 0 ? '+' : '−', x + 10, y + 11);
    ctx.fillText(hiddenSign < 0 ? '−' : '+', x + w - 10, y + 11.5);
    ctx.restore();
  }

  private drawChip(ctx: CanvasRenderingContext2D, x: number, y: number, shown: number[], hidden: number, hiddenSign: 1 | -1, selected: boolean, colors: string[], letters: string[]) {
    ctx.save();
    ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
    const w = hiddenSign < 0 ? 82 : 74;
    roundRect(ctx, x, y, w, 24, 12);
    ctx.fillStyle = selected ? 'rgba(90, 120, 255, 0.28)' : 'rgba(10, 12, 20, 0.55)';
    ctx.fill();
    ctx.strokeStyle = selected ? 'rgba(150, 175, 255, 0.7)' : 'rgba(255, 255, 255, 0.12)';
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    shown.forEach((a, i) => {
      ctx.fillStyle = colors[a];
      ctx.fillText(letters[a].toUpperCase(), x + 13 + i * 13, y + 12.5);
    });
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('|', x + 52, y + 12);
    ctx.fillStyle = colors[hidden];
    ctx.globalAlpha = 0.65;
    ctx.fillText(`${hiddenSign < 0 ? '−' : ''}${letters[hidden].toUpperCase()}`, x + (hiddenSign < 0 ? 67 : 63), y + 12.5);
    ctx.restore();
  }

  private drawGizmo(ctx: CanvasRenderingContext2D, v: number, rect: ViewRect, s: FrameState, colors: string[], letters: string[]) {
    const handles = this.axisHandles(v, s);
    const [ox, oy] = this.project(v, new THREE.Vector3(), rect);
    const order = handles.map((h, k) => ({ h, k })).sort((a, b) => a.h.w - b.h.w);
    ctx.save();
    for (const { h, k } of order) {
      const [px, py] = this.project(v, h.pos, rect);
      const front = h.w >= 0;
      const hovered = s.hoverHandle && s.hoverHandle.view === v && s.hoverHandle.axis === k;
      const synced = s.hoverHandle && s.hoverHandle.axis === k;
      ctx.strokeStyle = colors[k];
      ctx.globalAlpha = synced ? 1 : (s.pvpActive ? 0.95 : 0.55);
      ctx.lineWidth = hovered ? 2.6 : (synced ? 2.2 : (s.pvpActive ? 2 : 1.25));
      ctx.setLineDash(front ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.setLineDash([]);
      const rad = (s.pvpActive ? 6.5 : 4) * (0.75 + 0.35 * (h.w + 1) / 2) + (hovered ? 3 : (synced ? 1.8 : 0));
      if (synced) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, rad + 5, 0, Math.PI * 2);
        ctx.strokeStyle = colors[k];
        ctx.globalAlpha = hovered ? 0.9 : 0.6;
        ctx.lineWidth = 1.5;
        if (!hovered) ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fillStyle = front ? colors[k] : 'rgba(12,14,22,0.9)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (s.pvpActive || s.showGizmo) {
        ctx.globalAlpha = 0.95;
        ctx.font = '700 11px "Inter", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = front ? '#0b0d14' : colors[k];
        if (s.pvpActive) ctx.fillText(letters[k], px, py + 0.5);
        else {
          ctx.fillStyle = colors[k];
          const dx = px - ox, dy = py - oy;
          const n = Math.hypot(dx, dy) || 1;
          ctx.fillText(letters[k], px + (dx / n) * 10, py + (dy / n) * 10);
        }
      }
    }
    ctx.restore();
  }

  /** Composite WebGL and overlay into a PNG data URL. */
  snapshot(background: string): string {
    if (this.last) this.render(this.last);
    const c = document.createElement('canvas');
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(this.canvas, 0, 0);
    ctx.drawImage(this.overlay.canvas, 0, 0);
    return c.toDataURL('image/png');
  }

  dispose() {
    this.surfaceGeometry?.faces.dispose();
    this.surfaceGeometry?.edges.dispose();
    this.surfaceGeometry?.stereoEdges?.dispose();
    this.sectionGeometry?.geometry.dispose();
    this.surfaces.forEach((surface) => surface.dispose());
    this.sections.forEach((section) => section.dispose());
    this.oit.dispose();
    this.geometry?.dispose();
    for (const p of [...this.points, ...this.targets]) (p.material as THREE.Material).dispose();
    for (const l of this.axisLines) {
      l.geometry.dispose();
      (l.material as THREE.Material).dispose();
    }
    this.renderer.dispose();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
