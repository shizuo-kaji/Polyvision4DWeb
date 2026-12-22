import * as THREE from 'three';
import { scene, type Gesture } from '../state/scene';
import { useStore, type Layout, type ManipMode, type ProjMode, type RenderMode, type SliceMode } from '../state/store';
import { applyDemo } from '../demos/demos';
import { findObject } from '../geometry/catalog';
import { identity } from '../math/mat4';
import type { Renderer4D } from '../render/Renderer4D';

/** Rotation speed for held keys (rad/s), as `keyInputVelocity` in the original. */
const KEY_SPEED = 1.2;

/**
 * Held-key rotation, compatible with the original desktop controls of `Manipulator4D`:
 *   E / D  front moves up / down      S / F  front moves left / right      W / R  roll
 *   with Shift: the same directions, but rotating toward the hidden 4th axis (4D rotation).
 */
const ROTATION_KEYS: Record<string, [number, number]> = {
  KeyE: [1, 1], // up
  KeyD: [1, -1],
  KeyF: [0, 1], // right
  KeyS: [0, -1],
  KeyW: [2, 1], // toward viewer (roll for 3D)
  KeyR: [2, -1],
  ArrowUp: [1, 1],
  ArrowDown: [1, -1],
  ArrowRight: [0, 1],
  ArrowLeft: [0, -1],
};

const LAYOUTS: Layout[] = ['grid', 'focus', 'diamond'];
const MODES: ManipMode[] = ['rotate3d', 'rotate4d', 'isoLeft', 'isoRight', 'pvp'];

export interface KeyboardHandlers {
  screenshot(): void;
  randomize(): void;
}

export class KeyboardController {
  private held = new Set<string>();
  private shift = false;

  constructor(private renderer: Renderer4D, private handlers: KeyboardHandlers) {
    window.addEventListener('keydown', this.onDown);
    window.addEventListener('keyup', this.onUp);
    window.addEventListener('blur', this.onBlur);
  }

  dispose() {
    window.removeEventListener('keydown', this.onDown);
    window.removeEventListener('keyup', this.onUp);
    window.removeEventListener('blur', this.onBlur);
  }

  private onBlur = () => {
    this.held.clear();
    this.shift = false;
  };

  private isTyping(e: KeyboardEvent): boolean {
    const t = e.target as HTMLElement | null;
    if (!t) return false;
    const tag = t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
  }

  private onDown = (e: KeyboardEvent) => {
    this.shift = e.shiftKey;
    if (this.isTyping(e) || e.metaKey || e.ctrlKey) return;
    const st = useStore.getState();
    const lab = st.mode === 'lab';
    if (ROTATION_KEYS[e.code]) {
      this.held.add(e.code);
      scene.stopInertia();
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    switch (e.code) {
      case 'Space': {
        e.preventDefault();
        st.set({ selected: (st.selected + (e.shiftKey ? 3 : 1)) % 4 });
        break;
      }
      case 'Digit1':
      case 'Digit2':
      case 'Digit3':
      case 'Digit4':
        st.set({ selected: Number(e.code.slice(-1)) - 1 });
        break;
      case 'KeyT': {
        const modes = lab ? MODES.filter((m) => m !== 'pvp') : MODES;
        st.set({ manip: modes[(modes.indexOf(st.manip) + 1) % modes.length] });
        break;
      }
      case 'KeyP':
        if (!lab) st.set({ spinning: !st.spinning });
        break;
      case 'KeyV': {
        if (lab) st.set({ perspective: !st.perspective });
        else {
          const order: ProjMode[] = ['ortho', 'persp', 'stereo'];
          st.set({ projMode: order[(order.indexOf(st.projMode) + 1) % order.length] });
        }
        break;
      }
      case 'KeyL':
        st.set({ layout: LAYOUTS[(LAYOUTS.indexOf(st.layout) + 1) % LAYOUTS.length] });
        break;
      case 'KeyM':
        if (!lab) st.set({ mirror: !st.mirror });
        break;
      case 'KeyN':
        if (!lab) this.handlers.randomize();
        break;
      case 'Digit0':
      case 'Backspace':
        if (!lab) {
          scene.animateTo(identity(), 0.55);
          this.renderer.orbit = { yaw: 0.55, pitch: 0.32 };
          st.set({ zoom: 1 });
        }
        break;
      case 'KeyX':
        if (!lab) {
          const order: SliceMode[] = ['off', 'ghost', 'clip', 'section'];
          st.set({ sliceMode: order[(order.indexOf(st.sliceMode) + 1) % order.length] });
        }
        break;
      case 'KeyB':
        if (!lab && !st.customName && findObject(st.objectId)?.surface) {
          const order: RenderMode[] = ['points', 'surfaceEdges', 'surface'];
          st.set({ renderMode: order[(order.indexOf(st.renderMode) + 1) % order.length] });
        }
        break;
      case 'KeyO':
        if (!lab) {
          if (st.demoOpen) st.set({ demoOpen: false });
          else applyDemo(st.demoIndex);
        }
        break;
      case 'KeyG':
        st.set({ glow: !st.glow });
        break;
      case 'KeyH':
        if (!lab) st.set({ colorMode: st.colorMode === 'hidden' ? 'original' : 'hidden' });
        break;
      case 'KeyA':
        if (!lab) st.set({ showGizmo: !st.showGizmo });
        break;
      case 'BracketLeft':
        st.set({ pointScale: Math.max(0.25, st.pointScale / 1.15) });
        break;
      case 'BracketRight':
        st.set({ pointScale: Math.min(6, st.pointScale * 1.15) });
        break;
      case 'KeyC':
        if (!lab) st.set({ projectionSet: st.projectionSet === 'cyclic' ? 'substitution' : 'cyclic' });
        break;
      case 'KeyK':
        this.handlers.screenshot();
        break;
      case 'Slash':
        st.set({ helpOpen: !st.helpOpen });
        break;
      case 'Escape':
        if (st.helpOpen) st.set({ helpOpen: false });
        break;
    }
  };

  private onUp = (e: KeyboardEvent) => {
    this.shift = e.shiftKey;
    this.held.delete(e.code);
  };

  /** Apply held rotation keys (called every frame). */
  update(dt: number) {
    if (!this.held.size) return;
    const st = useStore.getState();
    const { right, up, back } = this.renderer.basis();
    const dirs = [right, up, back];
    const four = this.shift !== (st.manip === 'rotate4d');
    for (const code of this.held) {
      const [axis, sign] = ROTATION_KEYS[code];
      const dir = dirs[axis].clone().multiplyScalar(sign);
      let g: Gesture;
      if (four) g = { kind: 'rotate4d', dir: [dir.x, dir.y, dir.z] };
      else if (axis === 2) g = { kind: 'rotate3d', axis: [dir.x, dir.y, dir.z] };
      else {
        const a = new THREE.Vector3().crossVectors(back, dir);
        g = { kind: 'rotate3d', axis: [a.x, a.y, a.z] };
      }
      scene.applyGesture(g, KEY_SPEED * dt, st.selected);
    }
  }
}
