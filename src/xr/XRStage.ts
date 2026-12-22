import * as THREE from 'three';
import { makeMaterial, VIEW_AXIS_COLORS } from '../render/Renderer4D';
import { multiplyInto, toColumnMajor } from '../math/mat4';
import { projectionInfo, projectionMatrices, rotation3D, rotationTowardHidden, sharedSliceNormal, leftMul, rightMul } from '../math/rotation4d';
import { qconj } from '../math/quaternion';
import { scene } from '../state/scene';
import { useStore, visibleViews } from '../state/store';
import type { PointCloud4D } from '../geometry/cloud';
import { XRInput } from './input';
import { XRMenu } from './XRMenu';
import { SurfaceView, surfaceGeometry, type SurfaceGeometry } from '../render/SurfaceView';
import { SectionView, sectionGeometry, type SectionGeometry } from '../render/SectionView';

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
  source: XRInputSource | null;
  input: XRInput;
  ray: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  cursor: THREE.Mesh;
  body: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
}

/**
 * Immersive VR mode. The four projections float in front of the user in the original "diamond" arrangement.
 *   grip (squeeze)  → grab: controller rotation = 3D rotation, controller translation = 4D rotation
 *                      (1 m = a full turn toward the hidden axis), as in `Manipulator4D` "3D + 4D by translation"
 *   isoclinic modes → the left hand turns x ↦ q·x, the right hand x ↦ x·q̄ (two-hand quaternion mode)
 *   trigger         → ray-select a menu button or projection
 *   left stick      → projection (horizontal), object size (vertical)
 *   right stick     → rotate in the selected mode
 */
export class XRStage {
  readonly scene = new THREE.Scene();
  private root = new THREE.Group();
  private points: THREE.Points[] = [];
  private frames: THREE.LineSegments[] = [];
  private labels: THREE.Sprite[] = [];
  private hands: Hand[] = [];
  private geometry: THREE.BufferGeometry | null = null;
  private cloudCount = 0;
  private surfaceGeometry: SurfaceGeometry | null = null;
  private sectionGeometry: SectionGeometry | null = null;
  private surfaces: SurfaceView[] = [];
  private sections: SectionView[] = [];
  private scratchPR = new Float64Array(16);
  private radius = 1;
  private basePointSize = 3;
  private labelSet = '';
  private menu: XRMenu;
  private hitBoxes: THREE.Mesh[] = [];
  private raycaster = new THREE.Raycaster();
  private needsRecenter = true;
  private scratchPos = new THREE.Vector3();
  private scratchQuat = new THREE.Quaternion();
  private headRight = new THREE.Vector3(1, 0, 0);
  private headUp = new THREE.Vector3(0, 1, 0);

  constructor(private renderer: THREE.WebGLRenderer, private camera: THREE.PerspectiveCamera) {
    this.scene.background = new THREE.Color(0x05060b);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1));
    const grid = new THREE.GridHelper(12, 24, 0x1c2540, 0x111628);
    this.scene.add(grid);
    this.root.position.set(0, 1.35, -1.1);
    this.scene.add(this.root);
    this.menu = new XRMenu({
      recenter: () => { this.needsRecenter = true; },
      exit: () => { void this.renderer.xr.getSession()?.end().catch(console.error); },
    });
    this.scene.add(this.menu.root);
    for (let v = 0; v < 4; v++) {
      const g = new THREE.Group();
      g.position.set(DIAMOND[v][0] * STAGE_SCALE, DIAMOND[v][1] * STAGE_SCALE * 1.6, 0);
      const p = new THREE.Points(new THREE.BufferGeometry(), makeMaterial());
      p.frustumCulled = false;
      p.scale.setScalar(OBJECT_SCALE);
      g.add(p);
      const surface = new SurfaceView();
      surface.scale.setScalar(OBJECT_SCALE);
      this.surfaces.push(surface);
      g.add(surface);
      const section = new SectionView();
      section.scale.setScalar(OBJECT_SCALE);
      this.sections.push(section);
      g.add(section);
      const box = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(2.3 * OBJECT_SCALE, 2.3 * OBJECT_SCALE, 2.3 * OBJECT_SCALE)),
        new THREE.LineBasicMaterial({ color: 0x8aa0ff, transparent: true, opacity: 0.15 }),
      );
      g.add(box);
      const hitBox = new THREE.Mesh(new THREE.BoxGeometry(2.3 * OBJECT_SCALE, 2.3 * OBJECT_SCALE, 2.3 * OBJECT_SCALE), new THREE.MeshBasicMaterial({ visible: false }));
      g.add(hitBox);
      this.hitBoxes.push(hitBox);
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
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]),
      new THREE.LineBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0.5, depthTest: false, depthWrite: false }),
    );
    controller.add(ray);
    ray.scale.z = 3;
    ray.renderOrder = 1001;
    const cursor = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd399, transparent: true, depthTest: false, depthWrite: false }));
    cursor.renderOrder = 1001;
    cursor.visible = false;
    controller.add(cursor);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.025, 20, 12), new THREE.MeshStandardMaterial({ color: 0x8899ff, roughness: 0.4, metalness: 0.1 }));
    grip.add(body);
    this.scene.add(controller, grip);
    const hand: Hand = { controller, grip, ray, cursor, body, source: null, input: new XRInput(), squeezing: false, handedness: 'none', prevPos: new THREE.Vector3(), prevQuat: new THREE.Quaternion() };
    controller.addEventListener('connected', (e) => {
      const data = (e as unknown as { data?: XRInputSource }).data;
      hand.handedness = (data?.handedness as Hand['handedness']) ?? 'none';
      hand.source = data ?? null;
      hand.input.reset();
    });
    controller.addEventListener('disconnected', () => {
      hand.source = null;
      hand.handedness = 'none';
      hand.squeezing = false;
      hand.input.reset();
      cursor.visible = false;
      (body.material as THREE.MeshStandardMaterial).color.set(0x8899ff);
    });
    controller.addEventListener('squeezestart', () => {
      if (!this.focused()) return;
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
      if (!this.focused()) return;
      const hit = this.point(hand);
      if (hit?.menu) this.menu.activate(hit.id);
      else if (hit && hit.view !== undefined) useStore.getState().set({ selected: hit.view });
    });
    return hand;
  }

  setCloud(cloud: PointCloud4D | null, pointSize: number) {
    this.cloudCount = cloud?.count ?? 0;
    this.surfaceGeometry?.faces.dispose();
    this.surfaceGeometry?.edges.dispose();
    this.surfaceGeometry?.stereoEdges?.dispose();
    this.sectionGeometry?.geometry.dispose();
    this.surfaceGeometry = cloud?.surface ? surfaceGeometry(cloud.surface) : null;
    this.sectionGeometry = cloud?.surface ? sectionGeometry(cloud.surface) : null;
    this.surfaces.forEach((surface) => surface.setGeometry(this.surfaceGeometry));
    this.sections.forEach((section) => section.setGeometry(this.sectionGeometry));
    this.basePointSize = pointSize;
    this.geometry?.dispose();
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
      if (!h.grip.visible) {
        h.squeezing = false;
        h.body.material.color.set(0x8899ff);
        continue;
      }
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      h.grip.getWorldPosition(pos);
      h.grip.getWorldQuaternion(quat);
      const dq = quat.clone().multiply(h.prevQuat.clone().invert());
      const dp = pos.clone().sub(h.prevPos);
      h.prevPos.copy(pos);
      h.prevQuat.copy(quat);
      // The grip poses are in world space; rotations must be in the stage's local frame.
      const stageQuat = this.root.quaternion;
      dq.premultiply(stageQuat.clone().invert()).multiply(stageQuat);
      dp.applyQuaternion(stageQuat.clone().invert());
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

  /** Called on each entry, including re-entry after a session has ended. */
  start() {
    this.needsRecenter = true;
    const st = useStore.getState();
    const zoom = THREE.MathUtils.clamp(st.zoom, 0.4, 2.2);
    if (zoom !== st.zoom) st.set({ zoom });
    this.menu.show();
    this.end();
  }

  end() {
    for (const h of this.hands) {
      h.squeezing = false;
      h.input.reset();
      h.cursor.visible = false;
      h.body.material.color.set(0x8899ff);
    }
    this.menu.setHover([]);
  }

  private focused() {
    return this.renderer.xr.getSession()?.visibilityState === 'visible';
  }

  private recenter() {
    const camera = this.renderer.xr.getCamera();
    camera.getWorldPosition(this.scratchPos);
    camera.getWorldQuaternion(this.scratchQuat);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.scratchQuat);
    forward.y = 0;
    if (forward.lengthSq() < 0.01) forward.set(0, 0, -1);
    forward.normalize();
    const yaw = Math.atan2(-forward.x, -forward.z);
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    this.root.position.copy(this.scratchPos).addScaledVector(forward, 1.25);
    this.root.position.y -= 0.18;
    this.root.rotation.set(0, yaw, 0);
    this.menu.root.position.copy(this.root.position).addScaledVector(right, 1.04);
    this.menu.root.rotation.set(0, yaw - 0.5, 0);
    // Rebase held grips so relocating the stage does not produce a rotation jump.
    for (const h of this.hands) {
      h.grip.getWorldPosition(h.prevPos);
      h.grip.getWorldQuaternion(h.prevQuat);
    }
    this.needsRecenter = false;
  }

  private point(h: Hand): { distance: number; menu: boolean; id: string | null; view?: number } | null {
    h.controller.getWorldPosition(this.raycaster.ray.origin);
    h.controller.getWorldQuaternion(this.scratchQuat);
    this.raycaster.ray.direction.set(0, 0, -1).applyQuaternion(this.scratchQuat);
    this.raycaster.far = 4;
    const menuHit = this.menu.hit(this.raycaster);
    // Match the UI's render priority, including when an enlarged projection overlaps it.
    if (menuHit) return { ...menuHit, menu: true };
    const st = useStore.getState();
    const views = visibleViews(st.visibility, st.selected);
    const objectHit = this.geometry ? this.raycaster.intersectObjects(this.hitBoxes.filter((_, v) => views.includes(v)), false)[0] : undefined;
    if (objectHit) return { distance: objectHit.distance, menu: false, id: null, view: this.hitBoxes.indexOf(objectHit.object as THREE.Mesh) };
    return null;
  }

  private updateInput(dt: number) {
    const hover: string[] = [];
    for (const h of this.hands) {
      if (!h.source) continue;
      const input = h.input.read(h.source.gamepad);
      if (!this.focused() || !h.controller.visible) {
        h.squeezing = false;
        h.cursor.visible = false;
        h.body.material.color.set(0x8899ff);
        continue;
      }
      const st = useStore.getState();
      const left = h.handedness === 'left';
      const lab = st.mode === 'lab';
      if (input.menu) this.menu.toggle();
      if (input.primary) {
        if (left) {
          const modes = ['rotate3d', 'rotate4d', 'isoLeft'] as const;
          const current = st.manip === 'isoRight' ? 'isoLeft' : st.manip;
          st.set({ manip: modes[(modes.findIndex((mode) => mode === current) + 1) % modes.length] });
        } else if (!lab) st.set({ spinning: !st.spinning });
      }
      if (input.stick) {
        if (left && !lab) { scene.reset(); st.set({ spinning: false }); }
        if (!left) this.needsRecenter = true;
      }
      if (left) {
        if (input.projectionStep) st.set({ selected: (st.selected + input.projectionStep + 4) % 4 });
        if (input.y && Math.abs(input.y) > Math.abs(input.x)) {
          if (h.squeezing && st.sliceMode !== 'off' && !lab) {
            scene.setSlicePos(scene.slicePos - input.y * dt * 0.9);
            st.set({ sliceAuto: false, slicePos: scene.slicePos });
          } else {
            st.set({ zoom: THREE.MathUtils.clamp(st.zoom * Math.exp(-input.y * dt), 0.4, 2.2) });
          }
        }
      } else {
        const d = Math.hypot(input.x, input.y);
        if (d > 0) {
          scene.stopInertia();
          // Right-stick directions follow the user's head, expressed in stage coordinates.
          const camera = this.renderer.xr.getCamera();
          camera.getWorldQuaternion(this.scratchQuat);
          this.scratchQuat.premultiply(this.root.quaternion.clone().invert());
          this.headRight.set(1, 0, 0).applyQuaternion(this.scratchQuat);
          this.headUp.set(0, 1, 0).applyQuaternion(this.scratchQuat);
          const dir = this.headRight.clone().multiplyScalar(input.x).addScaledVector(this.headUp, -input.y);
          const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(this.scratchQuat).cross(dir);
          if (st.manip === 'rotate4d') scene.applyGesture({ kind: 'rotate4d', dir: dir.toArray() }, Math.min(1, d) * dt * 1.2, st.selected);
          else scene.applyGesture({ kind: st.manip === 'isoLeft' || st.manip === 'isoRight' ? st.manip : 'rotate3d', axis: axis.toArray() }, Math.min(1, d) * dt * 1.2, st.selected);
        }
      }
      const hit = this.point(h);
      if (hit?.menu && hit.id) hover.push(hit.id);
      h.ray.scale.z = hit?.distance ?? 3;
      h.ray.material.color.set(hit ? 0xffc66d : 0x9fb4ff);
      h.cursor.visible = !!hit;
      h.cursor.position.set(0, 0, -(hit?.distance ?? 3));
    }
    this.menu.setHover(hover);
  }

  render(dt: number) {
    if (this.needsRecenter) this.recenter();
    // Zoom each projection without moving the four view centres or the menu.
    for (const group of this.root.children) group.scale.setScalar(THREE.MathUtils.clamp(useStore.getState().zoom, 0.4, 2.2));
    this.scene.updateMatrixWorld(true);
    this.updateInput(dt);
    if (this.focused()) this.manipulate();
    this.menu.update();
    const st = useStore.getState();
    this.updateLabels(st.projectionSet);
    const Ps = projectionMatrices(st.projectionSet);
    const views = visibleViews(st.visibility, st.selected);
    const R = scene.rotation;
    const lab = st.mode === 'lab';
    const sliceMode = lab ? 'off' : st.sliceMode;
    const sliceModeVal = sliceMode === 'section' ? 3 : sliceMode === 'clip' ? 2 : sliceMode === 'ghost' ? 1 : 0;
    const projModeVal = st.projMode === 'stereo' ? 2 : st.projMode === 'persp' || st.perspective ? 1 : 0;
    const moving = performance.now() - scene.lastInteractionTime < 180;
    const stride = this.cloudCount > 200000 && moving ? 4 : 1;
    const baseSurfaceSettings = {
      perspective: st.perspective,
      projMode: st.projMode,
      cameraW: st.cameraW,
      mirror: st.mirror,
      hiddenColor: st.colorMode === 'hidden' && !lab,
      fog: st.fog,
      surfaceOpacity: st.surfaceOpacity,
      sliceMode,
      slicePos: scene.slicePos,
      sliceWidth: st.sliceWidth,
      isoContours: st.isoContours && !lab,
    };
    for (let v = 0; v < 4; v++) {
      const visible = views.includes(v) && !!this.geometry;
      const p = this.points[v];
      const mode = lab ? 'points' : st.renderMode;
      const sliceNormal: [number, number, number, number] = st.sliceFrame === 'shared'
        ? sharedSliceNormal(st.projectionSet, st.selected, v)
        : [0, 0, 0, 1];
      multiplyInto(this.scratchPR, Ps[v], R);
      p.visible = visible && (mode === 'points' || !this.surfaceGeometry);
      this.surfaces[v].update(this.scratchPR, this.radius, { ...baseSurfaceSettings, sliceNormal }, mode, 0.9, 0.4);
      this.surfaces[v].visible &&= visible;
      this.sections[v].update(this.scratchPR, this.radius, visible && sliceMode === 'section' && !!this.sectionGeometry, {
        projMode: st.projMode,
        cameraW: st.cameraW,
        mirror: st.mirror,
        slicePos: scene.slicePos,
        sliceNormal,
      });
      this.frames[v].visible = views.includes(v);
      this.labels[v].visible = views.includes(v) && st.showLabels;
      const fm = this.frames[v].material as THREE.LineBasicMaterial;
      fm.opacity = v === st.selected ? 0.6 : 0.12;
      fm.color.set(v === st.selected ? 0xffc66d : 0x8aa0ff);
      if (!p.visible) continue;
      const m = p.material as THREE.RawShaderMaterial;
      const u = m.uniforms;
      (u.uRot.value as THREE.Matrix4).fromArray(toColumnMajor(this.scratchPR));
      u.uScale.value = 1 / this.radius;
      u.uMirror.value = st.mirror ? -1 : 1;
      u.uPersp.value = projModeVal === 1 ? 1 : 0;
      u.uProjMode.value = projModeVal;
      u.uCamW.value = Math.max(1.15, st.cameraW);
      u.uSize.value = this.basePointSize * st.pointScale;
      u.uViewH.value = 1400;
      u.uSizeRef.value = OBJECT_SCALE / 1.1;
      u.uHidden.value = st.colorMode === 'hidden' && !lab ? 1 : 0;
      (u.uDepth.value as THREE.Vector2).set(0.9, 0.4);
      u.uFog.value = st.fog;
      u.uSliceMode.value = sliceModeVal;
      u.uSlicePos.value = scene.slicePos;
      u.uSliceHalf.value = Math.max(0.02, st.sliceWidth);
      (u.uSliceNormal.value as THREE.Vector4).set(...sliceNormal);
      u.uStride.value = stride;
      if ((u.uGlow.value > 0.5) !== st.glow) {
        u.uGlow.value = st.glow ? 1 : 0;
        m.transparent = st.glow;
        m.depthWrite = !st.glow;
        m.alphaToCoverage = !st.glow;
        m.blending = st.glow ? THREE.CustomBlending : THREE.NormalBlending;
        m.blendSrc = THREE.OneFactor;
        m.blendDst = THREE.OneFactor;
        m.needsUpdate = true;
      }
    }
    // the desktop renderer draws scissored viewports with manual clears; XR frames need a plain full clear
    const r = this.renderer;
    r.setScissorTest(false);
    r.autoClear = true;
    r.render(this.scene, this.camera);
    r.autoClear = false;
  }

  dispose() {
    this.surfaces.forEach((surface) => { surface.removeFromParent(); surface.dispose(); });
    this.sections.forEach((section) => { section.removeFromParent(); section.dispose(); });
    this.surfaceGeometry?.faces.dispose();
    this.surfaceGeometry?.edges.dispose();
    this.surfaceGeometry?.stereoEdges?.dispose();
    this.sectionGeometry?.geometry.dispose();
    this.scene.remove(this.menu.root);
    this.menu.dispose();
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    if (this.geometry) geometries.add(this.geometry);
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) geometries.add(object.geometry);
      if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points || object instanceof THREE.Sprite) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
      }
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => {
      if ('map' in material) (material.map as THREE.Texture | null)?.dispose();
      material.dispose();
    });
  }
}
