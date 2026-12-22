import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { XRInput } from './input';
import { XRStage } from './XRStage';
import { SurfaceView } from '../render/SurfaceView';
import { scene } from '../state/scene';
import { DEFAULT_SETTINGS, useStore } from '../state/store';
import { identity, sqrDiff } from '../math/mat4';
import { rotation3D } from '../math/rotation4d';
import { createRng } from '../math/random';
import { tesseract } from '../geometry/polytopes';

function gamepad(axes = [0, 0, 0, 0]) {
  return { mapping: 'xr-standard', axes, buttons: Array.from({ length: 6 }, () => ({ pressed: false })) } as unknown as Gamepad;
}

describe('XR gamepad input', () => {
  it('uses thumbstick slots, ignores placeholder axes, and filters drift', () => {
    const input = new XRInput();
    expect(input.read(gamepad([1, -1, 0.1, -0.15]))).toMatchObject({ x: 0, y: 0, projectionStep: 0 });
    expect(input.read(gamepad([0, 0, 1, -1]))).toMatchObject({ x: 1, y: -1 });
  });

  it('reports button edges even when the gamepad object is updated in place', () => {
    const input = new XRInput();
    const pad = gamepad();
    Object.assign(pad.buttons[5], { pressed: true });
    expect(input.read(pad).menu).toBe(true);
    expect(input.read(pad).menu).toBe(false);
    Object.assign(pad.buttons[5], { pressed: false });
    input.read(pad);
    Object.assign(pad.buttons[5], { pressed: true });
    expect(input.read(pad).menu).toBe(true);
  });

  it('steps projections once per tilt and needs a neutral return before repeating', () => {
    const input = new XRInput();
    const pad = gamepad([0, 0, 1, 0]);
    expect(input.read(pad).projectionStep).toBe(1);
    expect(input.read(pad).projectionStep).toBe(0);
    (pad.axes as number[])[2] = 0.6;
    expect(input.read(pad).projectionStep).toBe(0);
    (pad.axes as number[])[2] = 0;
    input.read(pad);
    (pad.axes as number[])[2] = -1;
    expect(input.read(pad).projectionStep).toBe(-1);
  });

  it('does not switch projections when a diagonal tilt is mainly vertical', () => {
    expect(new XRInput().read(gamepad([0, 0, 0.85, -1])).projectionStep).toBe(0);
  });

  it('supports touchpad-only devices and leaves unknown mappings to select/squeeze', () => {
    const pad = gamepad([1, 0]);
    Object.assign(pad.buttons[2], { pressed: true });
    expect(new XRInput().read(pad)).toMatchObject({ x: 1, menu: true });
    Object.assign(pad, { mapping: '' });
    expect(new XRInput().read(pad)).toMatchObject({ x: 0, menu: false, projectionStep: 0 });
    expect(new XRInput().read(null).x).toBe(0);
  });
});

/** Real Three.js transforms/ray intersections, with only canvas drawing and GPU calls stubbed. */
describe('VR stage interactions', () => {
  let stage: XRStage;
  let controllers: ReturnType<THREE.WebGLRenderer['xr']['getController']>[];
  let grips: THREE.Group[];
  let session: { visibilityState: string };

  beforeEach(() => {
    const ctx = Object.fromEntries(['fillRect', 'fillText', 'beginPath', 'roundRect', 'fill', 'stroke'].map((method) => [method, vi.fn()]));
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    useStore.setState({ ...DEFAULT_SETTINGS, spinning: false });
    scene.reset();
    scene.manipulatable = true;
    controllers = [0, 1].map(() => new THREE.Group()) as typeof controllers;
    grips = [new THREE.Group(), new THREE.Group()];
    session = { visibilityState: 'visible' };
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.6, 0);
    camera.updateMatrixWorld(true);
    const renderer = {
      xr: { getController: (i: number) => controllers[i], getControllerGrip: (i: number) => grips[i], getCamera: () => camera, getSession: () => session },
      setScissorTest: vi.fn(), render: vi.fn(),
    } as unknown as THREE.WebGLRenderer;
    stage = new XRStage(renderer, camera);
    stage.setCloud(tesseract([1], 5, 'direction', createRng(1)), 3);
    stage.start();
    stage.render(0);
  });

  afterEach(() => {
    stage.dispose();
    scene.reset();
    useStore.setState({ ...DEFAULT_SETTINGS });
    vi.unstubAllGlobals();
  });

  function connect(index: number, handedness: 'left' | 'right') {
    const pad = gamepad();
    controllers[index].dispatchEvent({ type: 'connected', data: { handedness, gamepad: pad } as XRInputSource });
    return pad;
  }

  function pointAt(index: number, target: THREE.Vector3) {
    const c = controllers[index];
    c.position.set(0, 1.45, -0.1);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), target.clone().sub(c.position).normalize());
    stage.render(0);
  }

  function menuPoint(x: number, y: number) {
    // UI root is the last non-projection group added before controllers; locate its panel by texture.
    const panel = stage.scene.children.flatMap((c) => c.children).find((c) => c instanceof THREE.Mesh && c.material instanceof THREE.MeshBasicMaterial && (c.material.map?.image as HTMLCanvasElement | undefined)?.width === 1024)!;
    return panel.localToWorld(new THREE.Vector3(x / 1024 - 0.5, 0.5 - y / 1152, 0));
  }

  it('selects the pointed projection, and an empty-space trigger leaves selection unchanged', () => {
    connect(0, 'right');
    pointAt(0, new THREE.Vector3(0.42, 1.42, -1.25));
    controllers[0].dispatchEvent({ type: 'selectstart', data: {} as XRInputSource });
    expect(useStore.getState().selected).toBe(2);
    pointAt(0, new THREE.Vector3(-3, 4, -1));
    controllers[0].dispatchEvent({ type: 'selectstart', data: {} as XRInputSource });
    expect(useStore.getState().selected).toBe(2);
  });

  it('activates ray-targeted menu buttons and consumes clicks on panel whitespace', () => {
    connect(0, 'right');
    pointAt(0, menuPoint(939, 861));
    controllers[0].dispatchEvent({ type: 'selectstart', data: {} as XRInputSource });
    expect(useStore.getState().zoom).toBeCloseTo(1.2);
    pointAt(0, menuPoint(40, 200));
    controllers[0].dispatchEvent({ type: 'selectstart', data: {} as XRInputSource });
    expect(useStore.getState().selected).toBe(0);
  });

  it('keeps a ray-selectable launcher when the menu is closed', () => {
    const pad = connect(0, 'right');
    Object.assign(pad.buttons[5], { pressed: true });
    stage.render(0);
    const launcher = stage.scene.children.flatMap((c) => c.children).find((c) => c instanceof THREE.Mesh && c.material instanceof THREE.MeshBasicMaterial && (c.material.map?.image as HTMLCanvasElement | undefined)?.width === 512)!;
    expect(launcher.visible).toBe(true);
    pointAt(0, launcher.getWorldPosition(new THREE.Vector3()));
    controllers[0].dispatchEvent({ type: 'selectstart', data: {} as XRInputSource });
    expect(launcher.visible).toBe(false);
  });

  it('maps by handedness even if the right controller connects first', () => {
    const right = connect(0, 'right');
    const left = connect(1, 'left');
    (left.axes as number[])[2] = -1;
    Object.assign(right.buttons[4], { pressed: true });
    stage.render(1 / 72);
    expect(useStore.getState()).toMatchObject({ selected: 3, spinning: true });
    stage.render(1 / 72);
    expect(useStore.getState()).toMatchObject({ selected: 3, spinning: true });
  });

  it('applies stick rotation independently of frame rate and filters idle drift', () => {
    const pad = connect(0, 'right');
    (pad.axes as number[])[2] = 1;
    stage.render(1 / 60);
    const rotation = scene.rotation.slice();
    scene.reset();
    stage.render(1 / 120);
    stage.render(1 / 120);
    expect(sqrDiff(scene.rotation, rotation)).toBeLessThan(1e-18);
    expect(sqrDiff(scene.rotation, identity())).toBeGreaterThan(0.0001);
    scene.reset();
    (pad.axes as number[])[2] = 0.08;
    stage.render(1 / 60);
    expect(sqrDiff(scene.rotation, identity())).toBe(0);
  });

  it('resets orientation with the left stick click and ignores input while blurred', () => {
    const pad = connect(0, 'left');
    scene.setRotation(rotation3D([1, 0, 0], 1));
    useStore.getState().set({ spinning: true });
    Object.assign(pad.buttons[3], { pressed: true });
    stage.render(1 / 72);
    expect(sqrDiff(scene.rotation, identity())).toBe(0);
    expect(useStore.getState().spinning).toBe(false);
    session.visibilityState = 'visible-blurred';
    (pad.axes as number[])[2] = 1;
    stage.render(1 / 72);
    controllers[0].dispatchEvent({ type: 'selectstart', data: {} as XRInputSource });
    expect(useStore.getState().selected).toBe(0);
  });

  it('stops a held grip on disconnection and disposes replaced point clouds', () => {
    connect(0, 'right');
    const geometry = stage.scene.children.flatMap((c) => c.children).flatMap((c) => c.children).find((c) => c instanceof THREE.Points) as THREE.Points;
    const dispose = vi.spyOn(geometry.geometry, 'dispose');
    stage.setCloud(tesseract([1], 5, 'direction', createRng(1)), 3);
    expect(dispose).toHaveBeenCalledOnce();
    controllers[0].dispatchEvent({ type: 'squeezestart', data: {} as XRInputSource });
    controllers[0].dispatchEvent({ type: 'disconnected', data: {} as XRInputSource });
    grips[0].position.x = 1;
    stage.render(1 / 72);
    expect(sqrDiff(scene.rotation, identity())).toBe(0);
  });

  it('requires a new grab after tracking is lost, avoiding a rotation jump on recovery', () => {
    connect(0, 'right');
    controllers[0].dispatchEvent({ type: 'squeezestart', data: {} as XRInputSource });
    grips[0].visible = false;
    stage.render(1 / 72);
    grips[0].position.x = 0.5;
    grips[0].visible = true;
    stage.render(1 / 72);
    expect(sqrDiff(scene.rotation, identity())).toBe(0);
  });

  it('reopens the menu on VR re-entry and keeps the displayed zoom within the VR range', () => {
    const pad = connect(0, 'right');
    Object.assign(pad.buttons[5], { pressed: true });
    stage.render(0);
    stage.end();
    useStore.getState().set({ zoom: 5 });
    stage.start();
    Object.assign(pad.buttons[5], { pressed: false });
    stage.render(0);
    expect(useStore.getState().zoom).toBe(2.2);
    const launcher = stage.scene.children.flatMap((c) => c.children).find((c) => c instanceof THREE.Mesh && c.material instanceof THREE.MeshBasicMaterial && (c.material.map?.image as HTMLCanvasElement | undefined)?.width === 512)!;
    expect(launcher.visible).toBe(false);
  });

  it('switches surfaces, visibility and point clouds consistently, keeping Lab in point mode', () => {
    const surfaces: SurfaceView[] = [];
    stage.scene.traverse((object) => { if (object instanceof SurfaceView) surfaces.push(object); });
    useStore.getState().set({ renderMode: 'surfaceEdges', surfaceOpacity: 0.3 });
    stage.render(0);
    expect(surfaces.filter((s) => s.visible)).toHaveLength(4);
    expect(surfaces.every((s) => s.children[1].visible)).toBe(true);
    useStore.getState().set({ visibility: 'selected', selected: 2 });
    stage.render(0);
    expect(surfaces.map((s) => s.visible)).toEqual([false, false, true, false]);
    useStore.getState().set({ mode: 'lab' });
    stage.render(0);
    expect(surfaces.some((s) => s.visible)).toBe(false);
    useStore.getState().set({ mode: 'explore', renderMode: 'points' });
    stage.render(0);
    expect(surfaces.some((s) => s.visible)).toBe(false);
    stage.setCloud(null, 3);
    useStore.getState().set({ renderMode: 'surface' });
    stage.render(0);
    expect(surfaces.some((s) => s.visible)).toBe(false);
  });

  it('syncs slice uniforms across VR points, surfaces and sections using live scene.slicePos', () => {
    const surfaces: SurfaceView[] = [];
    const points: THREE.Points[] = [];
    stage.scene.traverse((object) => {
      if (object instanceof SurfaceView) surfaces.push(object);
      if (object instanceof THREE.Points) points.push(object);
    });
    scene.setSlicePos(0.42);
    useStore.getState().set({ renderMode: 'points', sliceMode: 'clip', slicePos: 0, sliceWidth: 0.2 });
    stage.render(0);
    for (const p of points) {
      const u = (p.material as THREE.RawShaderMaterial).uniforms;
      expect(u.uSliceMode.value).toBe(2);
      expect(u.uSlicePos.value).toBeCloseTo(0.42);
      expect(u.uSliceHalf.value).toBeCloseTo(0.2);
    }
    useStore.getState().set({ renderMode: 'surfaceEdges', sliceMode: 'section' });
    stage.render(0);
    for (const s of surfaces) {
      expect(s.faceMesh.material.uniforms.uSliceMode.value).toBe(3);
      expect(s.faceMesh.material.uniforms.uSlicePos.value).toBeCloseTo(0.42);
    }
  });
});
