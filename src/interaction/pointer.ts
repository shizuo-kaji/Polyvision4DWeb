import * as THREE from 'three';
import type { Renderer4D, GaugeRect, ViewRect } from '../render/Renderer4D';
import { scene, type Gesture } from '../state/scene';
import { useStore } from '../state/store';
import { rotationBetween } from '../math/rotation4d';

type DragKind = 'manip' | 'orbit' | 'handle' | 'gauge';

interface Drag {
  kind: DragKind;
  pointerId: number;
  rect: ViewRect;
  x: number;
  y: number;
  moved: number;
  gesture: Gesture | null;
  handle: { view: number; axis: number } | null;
  gauge: GaugeRect | null;
  samples: { t: number; angle: number }[];
}

/**
 * Mouse / touch / pen manipulation of the 4D object in a projection (the desktop counterpart of the
 * original controller-based `Manipulator4D`):
 *   drag            → mode-dependent rotation (3D trackball, 4D toward the hidden axis, isoclinic left/right)
 *   shift + drag    → switch between 3D and 4D
 *   right/alt drag  → orbit the 3D camera,  wheel/pinch → zoom
 *   PVP mode        → drag the tips of the four axes (principal vanishing points)
 */
export class PointerController {
  private drag: Drag | null = null;
  private touches = new Map<number, { x: number; y: number }>();
  private pinch: { dist: number; cx: number; cy: number; angle: number } | null = null;
  private lastPickTime = 0;
  hover: { view: number; axis: number } | null = null;
  hoverPoint: [number, number, number, number] | null = null;

  constructor(private el: HTMLElement, private renderer: Renderer4D) {
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', this.onContext);
    el.addEventListener('dblclick', this.onDouble);
  }

  dispose() {
    const el = this.el;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointercancel', this.onUp);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('contextmenu', this.onContext);
    el.removeEventListener('dblclick', this.onDouble);
  }

  private local(e: PointerEvent | WheelEvent | MouseEvent): [number, number] {
    const r = this.el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private onContext = (e: Event) => e.preventDefault();

  private onDouble = (e: MouseEvent) => {
    const [x, y] = this.local(e);
    const rect = this.renderer.pick(x, y);
    if (!rect) return;
    const st = useStore.getState();
    if (st.layout === 'focus' && st.visibility === 'all') st.set({ selected: rect.view });
    else if (st.visibility === 'all') st.set({ selected: rect.view, layout: 'focus' });
  };

  private onDown = (e: PointerEvent) => {
    const [x, y] = this.local(e);
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, { x, y });
      if (this.touches.size === 2) {
        this.drag = null;
        this.startPinch();
        return;
      }
      if (this.touches.size > 2) return;
    }
    const rect = this.renderer.pick(x, y);
    if (!rect) return;
    this.el.setPointerCapture(e.pointerId);
    scene.stopInertia();
    const st = useStore.getState();
    const orbit = e.button === 2 || e.button === 1 || e.altKey || e.metaKey;
    let kind: DragKind = orbit ? 'orbit' : 'manip';
    let handle: Drag['handle'] = null;
    let gauge: GaugeRect | null = null;
    if (!orbit && st.mode !== 'lab' && st.sliceMode !== 'off') {
      gauge = this.renderer.pickGauge(x, y);
      if (gauge) {
        kind = 'gauge';
        const norm = 1 - 2 * Math.max(0, Math.min(1, (y - gauge.y) / gauge.h));
        scene.setSlicePos(norm);
        st.set({ slicePos: norm, sliceAuto: false });
        if (st.visibility === 'all' && gauge.view !== st.selected && st.sliceFrame === 'shared') st.set({ selected: gauge.view });
      }
    }
    if (kind === 'manip' && st.manip === 'pvp' && st.mode !== 'lab') {
      handle = this.renderer.pickHandle(x, y);
      if (handle) kind = 'handle';
    }
    if (kind !== 'orbit' && kind !== 'gauge' && st.visibility === 'all' && rect.view !== st.selected && st.layout !== 'diamond') st.set({ selected: rect.view });
    if (kind !== 'orbit' && kind !== 'gauge' && st.layout === 'diamond' && st.visibility === 'all') st.set({ selected: rect.view });
    this.hoverPoint = null;
    this.drag = { kind, pointerId: e.pointerId, rect, x, y, moved: 0, gesture: null, handle, gauge, samples: [] };
    this.el.dataset.dragging = kind;
  };

  private gestureFor(dir: THREE.Vector3, shift: boolean): Gesture {
    const st = useStore.getState();
    const { back } = this.renderer.basis();
    const axis = new THREE.Vector3().crossVectors(back, dir);
    const a: [number, number, number] = [axis.x, axis.y, axis.z];
    const d: [number, number, number] = [dir.x, dir.y, dir.z];
    let mode = st.manip;
    if (mode === 'pvp') mode = 'rotate3d';
    if (shift) mode = mode === 'rotate4d' ? 'rotate3d' : 'rotate4d';
    switch (mode) {
      case 'rotate4d':
        return { kind: 'rotate4d', dir: d };
      case 'isoLeft':
        return { kind: 'isoLeft', axis: a };
      case 'isoRight':
        return { kind: 'isoRight', axis: a };
      default:
        return { kind: 'rotate3d', axis: a };
    }
  }

  private onMove = (e: PointerEvent) => {
    const [x, y] = this.local(e);
    if (e.pointerType === 'touch' && this.touches.has(e.pointerId)) {
      this.touches.set(e.pointerId, { x, y });
      if (this.pinch) {
        this.updatePinch();
        return;
      }
    }
    const d = this.drag;
    if (!d) {
      if (e.pointerType !== 'touch') {
        const st = useStore.getState();
        if (st.mode !== 'lab' && st.sliceMode !== 'off' && this.renderer.pickGauge(x, y)) {
          this.el.style.cursor = 'ns-resize';
          this.hoverPoint = null;
          return;
        }
        if (st.manip === 'pvp') {
          const h = this.renderer.pickHandle(x, y);
          if ((h?.view ?? -1) !== (this.hover?.view ?? -1) || (h?.axis ?? -1) !== (this.hover?.axis ?? -1)) this.hover = h;
          this.el.style.cursor = h ? 'grab' : '';
          this.hoverPoint = null;
        } else {
          if (this.hover) {
            this.hover = null;
            this.el.style.cursor = '';
          }
          const now = performance.now();
          if (st.mode === 'explore' && now - this.lastPickTime > 33) {
            this.lastPickTime = now;
            this.hoverPoint = this.renderer.pickCloudPoint(x, y);
          }
          this.el.style.cursor = '';
        }
      }
      return;
    }
    if (e.pointerId !== d.pointerId) return;
    if (d.kind === 'gauge' && d.gauge) {
      const norm = 1 - 2 * Math.max(0, Math.min(1, (y - d.gauge.y) / d.gauge.h));
      scene.setSlicePos(norm);
      useStore.getState().set({ slicePos: norm, sliceAuto: false });
      return;
    }
    const dx = x - d.x;
    const dy = y - d.y;
    d.x = x;
    d.y = y;
    d.moved += Math.hypot(dx, dy);
    if (dx === 0 && dy === 0) return;

    if (d.kind === 'orbit') {
      const o = this.renderer.orbit;
      o.yaw -= dx * 0.008;
      o.pitch = Math.max(-1.45, Math.min(1.45, o.pitch + dy * 0.008));
      return;
    }

    const { right, up } = this.renderer.basis();
    const wpp = this.renderer.worldPerPixel(d.rect.view, d.rect);
    const m = new THREE.Vector3().addScaledVector(right, dx * wpp).addScaledVector(up, -dy * wpp);

    if (d.kind === 'handle' && d.handle) {
      this.dragHandle(d.handle.view, d.handle.axis, m);
      return;
    }

    const len = m.length();
    const g = this.gestureFor(m.clone().normalize(), e.shiftKey);
    const angle = len * 1.15;
    scene.applyGesture(g, angle, d.rect.view);
    d.gesture = g;
    const t = performance.now();
    d.samples.push({ t, angle });
    while (d.samples.length && t - d.samples[0].t > 90) d.samples.shift();
  };

  private dragHandle(view: number, axis: number, m: THREE.Vector3) {
    const handles = this.renderer.axisHandles(view, this.frameStateLite());
    const h = handles[axis];
    const from = [h.pos.x, h.pos.y, h.pos.z, h.w];
    const xyz = h.pos.clone().add(m);
    const r = xyz.length();
    if (r > 0.985) xyz.multiplyScalar(0.985 / r);
    const w = (h.w < 0 ? -1 : 1) * Math.sqrt(Math.max(0, 1 - xyz.lengthSq()));
    const A = rotationBetween(from, [xyz.x, xyz.y, xyz.z, w]);
    scene.applyInView(A, view);
  }

  private frameStateLite() {
    const st = useStore.getState();
    return { rotation: scene.rotation, projectionSet: st.projectionSet, mirror: st.mirror } as Parameters<Renderer4D['axisHandles']>[1];
  }

  private onUp = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      this.touches.delete(e.pointerId);
      if (this.touches.size < 2) this.pinch = null;
    }
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    try {
      this.el.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    if (d.kind === 'manip' && d.gesture && d.samples.length > 1) {
      const t = performance.now();
      const recent = d.samples.filter((s) => t - s.t < 80);
      if (recent.length > 1) {
        const total = recent.reduce((s, x) => s + x.angle, 0);
        const span = (t - recent[0].t) / 1000;
        if (span > 0) scene.setInertia(d.gesture, d.rect.view, total / Math.max(span, 0.016));
      }
    }
    this.drag = null;
    delete this.el.dataset.dragging;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const st = useStore.getState();
    const k = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
    st.set({ zoom: Math.max(0.35, Math.min(5, st.zoom * k)) });
  };

  private startPinch() {
    const [a, b] = [...this.touches.values()];
    this.pinch = {
      dist: Math.hypot(a.x - b.x, a.y - b.y),
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }

  private updatePinch() {
    const p = this.pinch;
    if (!p || this.touches.size < 2) return;
    const [a, b] = [...this.touches.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    let da = angle - p.angle;
    if (da > Math.PI) da -= Math.PI * 2;
    if (da < -Math.PI) da += Math.PI * 2;
    const st = useStore.getState();
    if (p.dist > 0) st.set({ zoom: Math.max(0.35, Math.min(5, st.zoom * (dist / p.dist))) });
    if (Math.abs(da) > 0.002 && st.mode === 'explore') {
      const { back } = this.renderer.basis();
      scene.applyGesture({ kind: 'rotate4d', dir: [back.x, back.y, back.z] }, da * 0.9, st.selected);
    }
    const o = this.renderer.orbit;
    o.yaw -= (cx - p.cx) * 0.008;
    o.pitch = Math.max(-1.45, Math.min(1.45, o.pitch + (cy - p.cy) * 0.008));
    this.pinch = { dist, cx, cy, angle };
  }
}
