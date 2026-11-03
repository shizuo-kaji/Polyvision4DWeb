import * as THREE from 'three';
import { makeMaterial, VIEW_AXIS_COLORS } from '../render/Renderer4D';
import { multiply, toColumnMajor } from '../math/mat4';
import { projectionInfo, projectionMatrices, rotation3D, rotationTowardHidden, leftMul, rightMul } from '../math/rotation4d';
import { qconj } from '../math/quaternion';
import { scene } from '../state/scene';
import { useStore, visibleViews } from '../state/store';
import type { PointCloud4D } from '../geometry/cloud';

/** Layout of the original VR scene, relative to the object (metres before scaling). */
const DIAMOND: [number, number][] = [[-1, 0], [0, 0.5], [1, 0], [0, -0.5]];
const STAGE_SCALE = 0.42;
const OBJECT_SCALE = 0.17;

interface Hand {
  controller: THREE.Group;
  grip: THREE.Group;
  squeezing: boolean;
  handedness: 'left' | 'right' | 'none';
  prevPos: THREE.Vector3;
  prevQuat: THREE.Quaternion;
}

/**
 * Immersive VR mode. The four projections float in front of the user in the original "diamond" arrangement.
 *   grip (squeeze)  → grab: controller rotation = 3D rotation, controller translation = 4D rotation
 *                      (1 m = a full turn toward the hidden axis), as in `Manipulator4D` "3D + 4D by translation"
 *   isoclinic modes → the left hand turns x ↦ q·x, the right hand x ↦ x·q̄ (two-hand quaternion mode)
 *   trigger         → select the next projection
 */
export class XRStage {
  readonly scene = new THREE.Scene();
  private root = new THREE.Group();
  private points: THREE.Points[] = [];
  private frames: THREE.LineSegments[] = [];
  private labels: THREE.Sprite[] = [];
  private hands: Hand[] = [];
  private geometry: THREE.BufferGeometry | null = null;
  private radius = 1;
  private basePointSize = 3;
  private labelSet = '';

  constructor(private renderer: THREE.WebGLRenderer, private camera: THREE.PerspectiveCamera) {
    this.scene.background = new THREE.Color(0x05060b);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1));
    const grid = new THREE.GridHelper(12, 24, 0x1c2540, 0x111628);
    this.scene.add(grid);
    this.root.position.set(0, 1.35, -1.1);
    this.scene.add(this.root);
    for (let v = 0; v < 4; v++) {
      const g = new THREE.Group();
      g.position.set(DIAMOND[v][0] * STAGE_SCALE, DIAMOND[v][1] * STAGE_SCALE * 1.6, 0);
      const p = new THREE.Points(new THREE.BufferGeometry(), makeMaterial());
      p.frustumCulled = false;
      p.scale.setScalar(OBJECT_SCALE);
      g.add(p);
      const box = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(2.3 * OBJECT_SCALE, 2.3 * OBJECT_SCALE, 2.3 * OBJECT_SCALE)),
        new THREE.LineBasicMaterial({ color: 0x8aa0ff, transparent: true, opacity: 0.15 }),
      );
      g.add(box);
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
      label.scale.set(0.14, 0.035, 1);
      label.position.set(0, -1.35 * OBJECT_SCALE, 0);
      g.add(label);
      this.root.add(g);
      this.points.push(p);
      this.frames.push(box);
      this.labels.push(label);
    }
    for (let i = 0; i < 2; i++) this.hands.push(this.makeHand(i));
  }

  private makeHand(i: number): Hand {
    const controller = this.renderer.xr.getController(i);
    const grip = this.renderer.xr.getControllerGrip(i);
    const ray = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -0.6)]),
      new THREE.LineBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0.5 }),
    );
    controller.add(ray);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.025, 20, 12), new THREE.MeshStandardMaterial({ color: 0x8899ff, roughness: 0.4, metalness: 0.1 }));
    grip.add(body);
    this.scene.add(controller, grip);
    const hand: Hand = { controller, grip, squeezing: false, handedness: 'none', prevPos: new THREE.Vector3(), prevQuat: new THREE.Quaternion() };
    controller.addEventListener('connected', (e) => {
      const data = (e as unknown as { data?: XRInputSource }).data;
      hand.handedness = (data?.handedness as Hand['handedness']) ?? 'none';
    });
    controller.addEventListener('squeezestart', () => {
      hand.squeezing = true;
      hand.grip.getWorldPosition(hand.prevPos);
      hand.grip.getWorldQuaternion(hand.prevQuat);
      (body.material as THREE.MeshStandardMaterial).color.set(0xffc66d);
      scene.stopInertia();
    });
    controller.addEventListener('squeezeend', () => {
      hand.squeezing = false;
      (body.material as THREE.MeshStandardMaterial).color.set(0x8899ff);
    });
    controller.addEventListener('selectstart', () => {
      const st = useStore.getState();
      st.set({ selected: (st.selected + 1) % 4 });
    });
    return hand;
  }

  setCloud(cloud: PointCloud4D | null, pointSize: number) {
    this.basePointSize = pointSize;
    this.geometry = null;
    if (!cloud) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(cloud.positions, 4));
    g.setAttribute('color', new THREE.BufferAttribute(cloud.colors, 3, true));
    this.geometry = g;
    this.radius = cloud.radius || 1;
    for (const p of this.points) p.geometry = g;
  }

  private updateLabels(set: string) {
    if (set === this.labelSet) return;
    this.labelSet = set;
    const st = useStore.getState();
    for (let v = 0; v < 4; v++) {
      const info = projectionInfo(st.projectionSet, v);
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.font = '700 40px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      info.shown.forEach((a, i) => {
        ctx.fillStyle = VIEW_AXIS_COLORS[a];
        ctx.fillText('xyzw'[a].toUpperCase(), 88 + i * 40, 34);
      });
      const mat = this.labels[v].material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.map = new THREE.CanvasTexture(c);
      mat.needsUpdate = true;
    }
  }

  private manipulate() {
    const st = useStore.getState();
    const iso = st.manip === 'isoLeft' || st.manip === 'isoRight';
    for (const h of this.hands) {
      if (!h.squeezing) continue;
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      h.grip.getWorldPosition(pos);
      h.grip.getWorldQuaternion(quat);
      const dq = quat.clone().multiply(h.prevQuat.clone().invert());
      const dp = pos.clone().sub(h.prevPos);
      h.prevPos.copy(pos);
      h.prevQuat.copy(quat);
      if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w);
      const angle = 2 * Math.acos(Math.min(1, dq.w));
      const axis: [number, number, number] = [dq.x, dq.y, dq.z];
      if (iso) {
        const q: [number, number, number, number] = [dq.x, dq.y, dq.z, dq.w];
        const left = h.handedness !== 'right';
        scene.applyInView(left ? leftMul(q) : rightMul(qconj(q)), st.selected);
      } else {
        if (angle > 1e-5) scene.applyInView(rotation3D(axis, angle), st.selected);
        const d = dp.length();
        if (d > 1e-5) scene.applyInView(rotationTowardHidden([dp.x, dp.y, dp.z], d * 2 * Math.PI), st.selected);
      }
    }
  }

  render() {
    const st = useStore.getState();
    this.manipulate();
    this.updateLabels(st.projectionSet);
    const Ps = projectionMatrices(st.projectionSet);
    const views = visibleViews(st.visibility, st.selected);
    const R = scene.rotation;
    for (let v = 0; v < 4; v++) {
      const visible = views.includes(v) && !!this.geometry;
      const p = this.points[v];
      p.visible = visible;
      this.frames[v].visible = views.includes(v);
      this.labels[v].visible = views.includes(v);
      const fm = this.frames[v].material as THREE.LineBasicMaterial;
      fm.opacity = v === st.selected ? 0.6 : 0.12;
      fm.color.set(v === st.selected ? 0xffc66d : 0x8aa0ff);
      if (!visible) continue;
      const m = p.material as THREE.RawShaderMaterial;
      const u = m.uniforms;
      (u.uRot.value as THREE.Matrix4).fromArray(toColumnMajor(multiply(Ps[v], R)));
      u.uScale.value = 1 / this.radius;
      u.uMirror.value = st.mirror ? -1 : 1;
      u.uPersp.value = st.perspective ? 1 : 0;
      u.uCamW.value = st.cameraW;
      u.uSize.value = this.basePointSize * st.pointScale;
      u.uViewH.value = 1400;
      u.uSizeRef.value = OBJECT_SCALE / 1.1;
      u.uHidden.value = st.colorMode === 'hidden' ? 1 : 0;
      (u.uDepth.value as THREE.Vector2).set(0.9, 0.4);
      u.uFog.value = st.fog;
      u.uGlow.value = 0;
    }
    // the desktop renderer draws scissored viewports with manual clears; XR frames need a plain full clear
    const r = this.renderer;
    r.setScissorTest(false);
    r.autoClear = true;
    r.render(this.scene, this.camera);
    r.autoClear = false;
  }
}
