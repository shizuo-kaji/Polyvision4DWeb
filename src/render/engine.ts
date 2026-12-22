import * as THREE from 'three';
import { Renderer4D, type FrameState } from './Renderer4D';
import { PointerController } from '../interaction/pointer';
import { KeyboardController } from '../interaction/keyboard';
import { XRStage } from '../xr/XRStage';
import { scene } from '../state/scene';
import { useStore, visibleViews } from '../state/store';
import { findObject } from '../geometry/catalog';

/**
 * Glue between the React UI and the imperative WebGL world: owns the renderer, input controllers,
 * animation loop and the optional WebXR session.
 */
export class Engine {
  readonly renderer: Renderer4D;
  readonly pointer: PointerController;
  readonly keyboard: KeyboardController;
  private xr: XRStage | null = null;
  private xrCamera = new THREE.PerspectiveCamera(70, 1, 0.02, 50);
  private resizeObserver: ResizeObserver;
  private lastTime = performance.now();
  private unsubCloud: () => void;
  private running = true;
  fps = 60;

  constructor(private host: HTMLElement, canvas: HTMLCanvasElement, overlay: HTMLCanvasElement) {
    this.renderer = new Renderer4D(canvas, overlay);
    this.pointer = new PointerController(host, this.renderer);
    this.keyboard = new KeyboardController(this.renderer, {
      screenshot: () => this.screenshot(),
      randomize: () => scene.randomize(),
    });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
    this.unsubCloud = scene.onCloud(() => this.syncCloud());
    this.syncCloud();
    this.renderer.renderer.setAnimationLoop(this.frame);
  }

  private pointSize(): number {
    const st = useStore.getState();
    if (st.customName === 'lab-axes') return 3.5;
    if (st.customName) return 2.5;
    return findObject(st.objectId)?.pointSize ?? 3;
  }

  private syncCloud() {
    this.renderer.setCloud(scene.cloud, this.pointSize());
    this.xr?.setCloud(scene.cloud, this.pointSize());
  }

  private resize() {
    const r = this.host.getBoundingClientRect();
    this.renderer.resize(r.width, r.height);
  }

  frameState(): FrameState {
    const st = useStore.getState();
    const lab = st.mode === 'lab';
    return {
      rotation: scene.rotation,
      target: scene.target,
      projectionSet: st.projectionSet,
      views: visibleViews(st.visibility, st.selected),
      selected: st.selected,
      layout: st.layout,
      perspective: st.perspective,
      projMode: st.projMode,
      cameraW: st.cameraW,
      mirror: st.mirror,
      pointSize: st.pointScale,
      hiddenColor: st.colorMode === 'hidden' && !lab,
      glow: st.glow,
      fog: st.fog,
      renderMode: lab ? 'points' : st.renderMode,
      surfaceOpacity: st.surfaceOpacity,
      sliceMode: lab ? 'off' : st.sliceMode,
      sliceFrame: st.sliceFrame,
      slicePos: scene.slicePos,
      sliceWidth: st.sliceWidth,
      isoContours: st.isoContours && !lab,
      oit: st.oit && !lab,
      showSpinPlanes: st.showSpinPlanes && !lab,
      omega: st.omega,
      moving: performance.now() - scene.lastInteractionTime < 180,
      zoom: st.zoom,
      showGizmo: st.showGizmo && !lab,
      showLabels: st.showLabels,
      pvpActive: st.manip === 'pvp' && !lab,
      hoverHandle: this.pointer.hover,
      hoverPoint: lab ? null : this.pointer.hoverPoint,
      targetLabel: st.lang === 'ja' ? 'ターゲット' : 'TARGET',
    };
  }

  private frame = (time: number) => {
    if (!this.running) return;
    const dt = Math.min(0.1, Math.max(0, (time - this.lastTime) / 1000));
    this.lastTime = time;
    if (dt > 0) this.fps = this.fps * 0.95 + (1 / dt) * 0.05;
    this.keyboard.update(dt);
    scene.tick(dt);
    if (this.renderer.renderer.xr.isPresenting && this.xr) {
      this.xr.render(dt);
      return;
    }
    this.renderer.render(this.frameState());
  };

  screenshot() {
    const url = this.renderer.snapshot('#07080d');
    const a = document.createElement('a');
    a.href = url;
    a.download = `polyvision-${Date.now()}.png`;
    a.click();
  }

  static async xrSupported(): Promise<boolean> {
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    if (!xr) return false;
    try {
      return await xr.isSessionSupported('immersive-vr');
    } catch {
      return false;
    }
  }

  async enterVR(): Promise<void> {
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    if (!xr) throw new Error('WebXR is not available');
    const gl = this.renderer.renderer;
    if (!this.xr) this.xr = new XRStage(gl, this.xrCamera);
    this.xr.setCloud(scene.cloud, this.pointSize());
    const session = await xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
    gl.xr.enabled = true;
    gl.xr.setReferenceSpaceType('local-floor');
    await gl.xr.setSession(session);
    this.xr.start();
    session.addEventListener('end', () => {
      this.xr?.end();
      gl.xr.enabled = false;
      this.resize();
    });
  }

  dispose() {
    this.running = false;
    this.renderer.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.unsubCloud();
    this.pointer.dispose();
    this.keyboard.dispose();
    this.xr?.dispose();
    this.renderer.dispose();
  }
}
