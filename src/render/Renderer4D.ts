import * as THREE from 'three';
import { POINTS_FRAGMENT, POINTS_VERTEX } from './shaders';
import { multiply, toColumnMajor, type Mat4 } from '../math/mat4';
import { projectionInfo, projectionMatrices, type ProjectionSet } from '../math/rotation4d';
import type { PointCloud4D } from '../geometry/cloud';
import type { Layout, RenderMode } from '../state/store';
import { SurfaceView, surfaceGeometry, type SurfaceGeometry } from './SurfaceView';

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
  cameraW: number;
  mirror: boolean;
  pointSize: number;
  hiddenColor: boolean;
  glow: boolean;
  fog: number;
  renderMode: RenderMode;
  surfaceOpacity: number;
  zoom: number;
  showGizmo: boolean;
  showLabels: boolean;
  pvpActive: boolean;
  hoverHandle: { view: number; axis: number } | null;
  targetLabel: string;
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
      uCamW: { value: 3 },
      uSize: { value: 3 },
      uViewH: { value: 900 },
      uSizeRef: { value: 1 },
      uHidden: { value: 0 },
      uDepth: { value: new THREE.Vector2(3, 2) },
      uFog: { value: 0.3 },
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
  private surfaceGeometry: SurfaceGeometry | null = null;
  private surfaces: SurfaceView[] = [];
  private points: THREE.Points[] = [];
  private targets: THREE.Points[] = [];
  private axisLines: THREE.LineSegments[] = [];
  private axisLineSet: ProjectionSet | null = null;
  private radius = 1;
  private basePointSize = 3;
  rects: ViewRect[] = [];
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
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Points(new THREE.BufferGeometry(), makeMaterial());
      p.frustumCulled = false;
      p.visible = false;
      this.points.push(p);
      this.scene.add(p);
      const surface = new SurfaceView();
      this.surfaces.push(surface);
      this.scene.add(surface);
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
    this.surfaceGeometry?.faces.dispose();
    this.surfaceGeometry?.edges.dispose();
    this.surfaceGeometry = cloud?.surface ? surfaceGeometry(cloud.surface) : null;
    for (const surface of this.surfaces) surface.setGeometry(this.surfaceGeometry);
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

  private configureMaterial(m: THREE.RawShaderMaterial, PR: Mat4, s: FrameState, rect: ViewRect, center: THREE.Vector3, sizeScale = 1) {
    const u = m.uniforms;
    (u.uRot.value as THREE.Matrix4).fromArray(toColumnMajor(PR));
    u.uScale.value = 1 / this.radius;
    u.uMirror.value = s.mirror ? -1 : 1;
    u.uPersp.value = s.perspective ? 1 : 0;
    u.uCamW.value = s.cameraW;
    u.uSize.value = this.basePointSize * s.pointSize * this.pixelRatio * sizeScale;
    u.uViewH.value = rect.h;
    u.uSizeRef.value = this.camera.projectionMatrix.elements[5] / BASE_DIST;
    u.uHidden.value = s.hiddenColor ? 1 : 0;
    const dist = this.camera.position.distanceTo(center);
    (u.uDepth.value as THREE.Vector2).set(dist - 1, 2);
    u.uFog.value = s.fog;
    setGlow(m, s.glow);
  }

  private configureSurface(view: number, rotation: Mat4, settings: FrameState, center: THREE.Vector3) {
    const surface = this.surfaces[view];
    surface.position.copy(center);
    const distance = this.camera.position.distanceTo(center);
    surface.update(rotation, this.radius, settings, settings.renderMode, distance - 1, 2);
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
        const p = this.points[v];
        p.position.copy(this.centers[v]);
        p.visible = hasGeom && (s.renderMode === 'points' || !this.surfaceGeometry);
        this.configureMaterial(p.material as THREE.RawShaderMaterial, multiply(Ps[v], s.rotation), s, rect, this.centers[v]);
        this.configureSurface(v, multiply(Ps[v], s.rotation), s, this.centers[v]);
        const l = this.axisLines[v];
        l.position.copy(this.centers[v]);
        l.visible = s.showLabels;
      }
      r.render(this.scene, this.camera);
    } else {
      for (const rect of this.rects) {
        const v = rect.view;
        this.setViewport(rect);
        this.placeCamera(rect, s.zoom);
        const p = this.points[v];
        p.position.set(0, 0, 0);
        p.visible = hasGeom && (s.renderMode === 'points' || !this.surfaceGeometry);
        this.configureMaterial(p.material as THREE.RawShaderMaterial, multiply(Ps[v], s.rotation), s, rect, this.centers[v]);
        this.configureSurface(v, multiply(Ps[v], s.rotation), s, this.centers[v]);
        const l = this.axisLines[v];
        l.position.set(0, 0, 0);
        l.visible = s.showLabels;
        r.render(this.scene, this.camera);
        p.visible = false;
        this.surfaces[v].visible = false;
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
          this.configureMaterial(t.material as THREE.RawShaderMaterial, multiply(Ps[v], s.target), s, pip, this.centers[v], 0.8);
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

  private drawOverlay(s: FrameState) {
    const ctx = this.overlay;
    const dpr = this.pixelRatio;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    const diamond = s.layout === 'diamond' && s.views.length > 1;
    const colors = VIEW_AXIS_COLORS;
    const letters = AXIS_LETTERS;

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

      // projection label chip
      let lx: number, ly: number;
      if (diamond) {
        const { up } = this.basis();
        const above = v === 1;
        const [cx, cy] = this.project(v, up.clone().multiplyScalar(above ? 1.3 : -1.3), rect);
        lx = cx - 37;
        ly = above ? cy - 30 : cy + 6;
      } else {
        lx = rect.x + 12;
        ly = rect.y + 12;
      }
      this.drawChip(ctx, lx, ly, info.shown, info.hidden, selected, colors, letters);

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

      if (s.showGizmo || s.pvpActive) this.drawGizmo(ctx, v, rect, s, colors, letters);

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
  }

  private drawChip(ctx: CanvasRenderingContext2D, x: number, y: number, shown: number[], hidden: number, selected: boolean, colors: string[], letters: string[]) {
    ctx.save();
    ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
    const w = 74;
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
    ctx.globalAlpha = 0.55;
    ctx.fillText(letters[hidden].toUpperCase(), x + 63, y + 12.5);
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
      ctx.strokeStyle = colors[k];
      ctx.globalAlpha = s.pvpActive ? 0.95 : 0.55;
      ctx.lineWidth = s.pvpActive ? 2 : 1.25;
      ctx.setLineDash(front ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.setLineDash([]);
      const rad = (s.pvpActive ? 6.5 : 4) * (0.75 + 0.35 * (h.w + 1) / 2) + (hovered ? 3 : 0);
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
    this.surfaces.forEach((surface) => surface.dispose());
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
