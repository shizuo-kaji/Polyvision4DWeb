import { identity, multiply, clone, type Mat4 } from '../math/mat4';
import { bivector, expm, inFrame, orthonormalize, projectionMatrices, rotation3D, rotationTowardHidden, leftMul, rightMul, randomSO4, slerpSO4 } from '../math/rotation4d';
import { qfromAxisAngle, qconj } from '../math/quaternion';
import { createRng } from '../math/random';
import type { PointCloud4D } from '../geometry/cloud';
import { useStore } from './store';

/** Kind of an incremental rotation expressed in the display frame of a projection. */
export type Gesture =
  | { kind: 'rotate3d'; axis: [number, number, number] }
  | { kind: 'rotate4d'; dir: [number, number, number] }
  | { kind: 'isoLeft'; axis: [number, number, number] }
  | { kind: 'isoRight'; axis: [number, number, number] };

interface Inertia {
  gesture: Gesture;
  view: number;
  /** rad / s */
  speed: number;
}

type Listener = () => void;

/**
 * Per-frame state that changes far too often for React: the current 4D rotation, the loaded point cloud,
 * the alignment target and the inertia of the last drag. UI components poll it at a low rate.
 */
class SceneState {
  rotation: Mat4 = identity();
  /** Fixed target orientation for the alignment task (null otherwise). */
  target: Mat4 | null = null;
  cloud: PointCloud4D | null = null;
  cloudVersion = 0;
  inertia: Inertia | null = null;
  /** Rotations are ignored while false (e.g. between lab trials). */
  manipulatable = true;
  /** Live hyperplane slice position along the hidden axis (updated at 60fps when auto-sweeping). */
  slicePos = 0;
  private slicePhase = 0;
  /** Timestamp (ms) of the last rotation or slice change for progressive LOD. */
  lastInteractionTime = 0;
  private transition: { from: Mat4; to: Mat4; elapsed: number; duration: number } | null = null;
  private listeners = new Set<Listener>();
  private sliceListeners = new Set<Listener>();
  private cloudListeners = new Set<Listener>();

  setCloud(cloud: PointCloud4D | null) {
    this.cloud = cloud;
    this.cloudVersion++;
    this.cloudListeners.forEach((l) => l());
  }

  onCloud(l: Listener): () => void {
    this.cloudListeners.add(l);
    return () => this.cloudListeners.delete(l);
  }

  onChange(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  onSlice(l: Listener): () => void {
    this.sliceListeners.add(l);
    return () => this.sliceListeners.delete(l);
  }

  private changed() {
    this.lastInteractionTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.listeners.forEach((l) => l());
  }

  setRotation(R: Mat4) {
    this.rotation = clone(R);
    this.inertia = null;
    this.transition = null;
    this.changed();
  }

  /** Smoothly interpolate along the shortest SO(4) geodesic to `target`. */
  animateTo(target: Mat4, duration = 0.65) {
    if (duration <= 0) {
      this.setRotation(target);
      return;
    }
    this.inertia = null;
    this.transition = { from: clone(this.rotation), to: clone(target), elapsed: 0, duration };
  }

  setSlicePos(v: number) {
    const clamped = Math.max(-1, Math.min(1, v));
    this.slicePos = clamped;
    this.slicePhase = Math.asin(Math.max(-1, Math.min(1, clamped / 0.95)));
    this.lastInteractionTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.sliceListeners.forEach((l) => l());
  }

  reset() {
    this.setRotation(identity());
  }

  randomize(seed?: number) {
    this.setRotation(randomSO4(createRng(seed)));
  }

  /** Matrix (in the display frame) of a gesture by `angle`. */
  static gestureMatrix(g: Gesture, angle: number): Mat4 {
    switch (g.kind) {
      case 'rotate3d':
        return rotation3D(g.axis, angle);
      case 'rotate4d':
        return rotationTowardHidden(g.dir, angle);
      case 'isoLeft':
        return leftMul(qfromAxisAngle(g.axis, angle));
      case 'isoRight':
        return rightMul(qconj(qfromAxisAngle(g.axis, angle)));
    }
  }

  /** Apply a rotation A given in the display frame of projection `view`: R ← Pᵀ A P · R (as in the original). */
  applyInView(A: Mat4, view: number) {
    if (!this.manipulatable) return;
    this.transition = null;
    const P = projectionMatrices(useStore.getState().projectionSet)[view];
    this.rotation = orthonormalize(multiply(inFrame(P, A), this.rotation));
    this.changed();
  }

  applyGesture(g: Gesture, angle: number, view: number) {
    if (angle === 0) return;
    this.applyInView(SceneState.gestureMatrix(g, angle), view);
  }

  /** Remember the latest drag so it can keep coasting after release. */
  setInertia(g: Gesture, view: number, speed: number) {
    this.inertia = Math.abs(speed) > 0.15 ? { gesture: g, view, speed: Math.max(-12, Math.min(12, speed)) } : null;
  }

  stopInertia() {
    this.inertia = null;
  }

  /** Advance slice sweep, geodesic transition, spin and inertia by dt seconds. */
  tick(dt: number) {
    const s = useStore.getState();
    if (s.sliceMode !== 'off' && s.sliceAuto && s.mode === 'explore') {
      this.slicePhase += dt * s.sliceSpeed * 1.4;
      this.slicePos = Math.sin(this.slicePhase) * 0.95;
      this.lastInteractionTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    }
    if (!this.manipulatable) return;
    if (this.transition) {
      this.transition.elapsed += dt;
      const u = Math.min(1, this.transition.elapsed / this.transition.duration);
      const e = u < 0.5 ? 4 * u * u * u : 1 - ((-2 * u + 2) ** 3) / 2;
      this.rotation = slerpSO4(this.transition.from, this.transition.to, e);
      if (u >= 1) this.transition = null;
      this.changed();
      return;
    }
    let R = this.rotation;
    let moved = false;
    if (s.spinning && s.mode === 'explore') {
      const w = s.omega.map((v) => v * s.spinSpeed * 2 * Math.PI * 0.1 * dt);
      if (w.some((v) => v !== 0)) {
        R = multiply(expm(bivector(w)), R);
        moved = true;
      }
    }
    if (this.inertia) {
      const P = projectionMatrices(s.projectionSet)[this.inertia.view];
      R = multiply(inFrame(P, SceneState.gestureMatrix(this.inertia.gesture, this.inertia.speed * dt)), R);
      this.inertia.speed *= Math.exp(-dt * 2.2);
      if (Math.abs(this.inertia.speed) < 0.02) this.inertia = null;
      moved = true;
    }
    if (moved) {
      this.rotation = orthonormalize(R);
      this.changed();
    }
  }
}

export const scene = new SceneState();
export { SceneState };
