import * as THREE from 'three';

const QUAD_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const COMPOSITE_FRAGMENT = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D uAccum;
uniform sampler2D uReveal;
out vec4 outColor;
void main() {
  float reveal = texture(uReveal, vUv).r;
  if (reveal >= 0.9999) discard;
  vec4 accum = texture(uAccum, vUv);
  vec3 avgColor = accum.rgb / max(accum.a, 1e-4);
  outColor = vec4(avgColor, 1.0 - reveal);
}
`;

/**
 * Lightweight two-pass Weighted Blended Order-Independent Transparency (McGuire–Bavoil).
 * Falls back cleanly to standard Three.js blending if HalfFloat render targets aren't supported.
 */
export class OitComposer {
  readonly supported: boolean;
  private accum: THREE.WebGLRenderTarget | null = null;
  private reveal: THREE.WebGLRenderTarget | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private material: THREE.RawShaderMaterial;
  private quad: THREE.Mesh;

  constructor(private renderer: THREE.WebGLRenderer) {
    const gl = renderer.getContext();
    this.supported =
      renderer.capabilities.isWebGL2 &&
      (!!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'));

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: QUAD_VERTEX,
      fragmentShader: COMPOSITE_FRAGMENT,
      uniforms: {
        uAccum: { value: null },
        uReveal: { value: null },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.quad = new THREE.Mesh(g, this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  resize(width: number, height: number, dpr: number) {
    if (!this.supported) return;
    const w = Math.max(1, Math.round(width * dpr));
    const h = Math.max(1, Math.round(height * dpr));
    if (this.accum && this.accum.width === w && this.accum.height === h) return;
    this.accum?.dispose();
    this.reveal?.dispose();
    this.accum = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
    });
    this.reveal = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
    });
    this.material.uniforms.uAccum.value = this.accum.texture;
    this.material.uniforms.uReveal.value = this.reveal.texture;
  }

  render(viewport: { x: number; y: number; w: number; h: number }, drawAccum: () => void, drawReveal: () => void) {
    if (!this.supported || !this.accum || !this.reveal) return;
    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    const prevClearAlpha = r.getClearAlpha();
    const prevClearColor = new THREE.Color();
    r.getClearColor(prevClearColor);

    r.setRenderTarget(this.accum);
    r.setScissorTest(true);
    r.setViewport(viewport.x, viewport.y, viewport.w, viewport.h);
    r.setScissor(viewport.x, viewport.y, viewport.w, viewport.h);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, false);
    drawAccum();

    r.setRenderTarget(this.reveal);
    r.setScissorTest(true);
    r.setViewport(viewport.x, viewport.y, viewport.w, viewport.h);
    r.setScissor(viewport.x, viewport.y, viewport.w, viewport.h);
    r.setClearColor(0xffffff, 1);
    r.clear(true, true, false);
    drawReveal();

    r.setRenderTarget(prevTarget);
    r.setScissorTest(true);
    r.setViewport(viewport.x, viewport.y, viewport.w, viewport.h);
    r.setScissor(viewport.x, viewport.y, viewport.w, viewport.h);
    r.setClearColor(prevClearColor, prevClearAlpha);
    r.render(this.scene, this.camera);
  }

  dispose() {
    this.accum?.dispose();
    this.reveal?.dispose();
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}
