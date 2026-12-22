import * as THREE from 'three';
import type { SurfaceMesh4D } from '../geometry/cloud';
import { subdivideEdgesOnS3 } from '../geometry/polytopes';
import { toColumnMajor, type Mat4 } from '../math/mat4';
import type { ProjMode, RenderMode, SliceMode } from '../state/store';
import { PROJECT_4D, TURBO_COLOR } from './shaders';

// Inspired by Surface4D (© 2019 romanesco, MIT License):
// https://github.com/romanesco/Surface4D — see THIRD_PARTY_NOTICES.md.
const VERTEX = /* glsl */ `
precision highp float;
in vec4 position;
in vec3 color;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 uRot;
uniform float uScale;
uniform float uMirror;
uniform float uPersp;
uniform float uProjMode;
uniform float uCamW;
uniform vec4 uSliceNormal;
out vec3 vColor;
out vec3 vViewPosition;
out float vHidden;
out float vSliceCoord;
out float vDen;
void main() {
  vec4 p = position;
  p.w *= uMirror;
  vec4 d = uRot * (p * uScale);
  vHidden = d.w;
  vSliceCoord = dot(d, uSliceNormal);
  float pMode = max(uProjMode, uPersp);
  if (pMode > 1.5) {
    float r = max(length(d), 1e-4);
    vec4 sn = d / r;
    vDen = 1.0 - sn.w;
    vec3 q = sn.xyz * (0.55 / max(vDen, 0.08)) * r;
    vec4 mv = modelViewMatrix * vec4(q, 1.0);
    gl_Position = projectionMatrix * mv;
    vViewPosition = mv.xyz;
  } else {
    vDen = uCamW - d.w;
    vec3 q = d.xyz;
    if (pMode > 0.5) q *= uCamW / max(vDen, 0.08);
    vec4 mv = modelViewMatrix * vec4(q, 1.0);
    gl_Position = projectionMatrix * mv;
    vViewPosition = mv.xyz;
  }
  vColor = color;
}
`;

const FRAGMENT = /* glsl */ `
precision highp float;
uniform float uOpacity;
uniform float uHidden;
uniform float uFog;
uniform vec2 uDepth;
uniform float uEdge;
uniform float uPersp;
uniform float uProjMode;
uniform float uSliceMode;
uniform float uSlicePos;
uniform float uSliceHalf;
uniform float uIso;
uniform float uOitPass;
in vec3 vColor;
in vec3 vViewPosition;
in float vHidden;
in float vSliceCoord;
in float vDen;
out vec4 outColor;
${TURBO_COLOR}
void main() {
  float pMode = max(uProjMode, uPersp);
  if (pMode > 0.5 && vDen < 0.08) discard;
  float sd = abs(vSliceCoord - uSlicePos);
  bool isClip = uSliceMode > 1.5 && uSliceMode < 2.5;
  bool isGhost = uSliceMode > 0.5 && uSliceMode < 1.5;
  bool isSection = uSliceMode > 2.5;
  if (isClip && sd > uSliceHalf) discard;

  vec3 col = uHidden > 0.5 ? turbo(0.1 + 0.8 * (clamp(vHidden, -1.0, 1.0) * 0.5 + 0.5)) : vColor;
  float alpha = uOpacity;
  if (uEdge > 0.5) {
    col = mix(col, vec3(1.0), 0.45);
    if (isGhost) {
      float band = 1.0 - smoothstep(uSliceHalf * 0.4, uSliceHalf, sd);
      alpha = mix(0.16, 1.0, band);
    } else if (isSection) {
      alpha = 0.24;
    } else {
      alpha = 1.0;
    }
  } else {
    vec3 n = cross(dFdx(vViewPosition), dFdy(vViewPosition));
    n /= max(length(n), 1e-8);
    vec3 V = normalize(-vViewPosition);
    if (dot(n, V) < 0.0) n = -n;
    vec3 L1 = normalize(vec3(-0.35, 0.55, 0.76));
    vec3 L2 = normalize(vec3(0.65, -0.35, 0.45));
    float diff = 0.52 + 0.38 * max(dot(n, L1), 0.0) + 0.14 * max(dot(n, L2), 0.0);
    vec3 H = normalize(L1 + V);
    float spec = pow(max(dot(n, H), 0.0), 32.0) * 0.26;
    float fresnel = pow(1.0 - max(dot(n, V), 0.0), 2.4) * 0.20;
    col = col * diff + vec3(spec) + mix(col, vec3(0.75, 0.85, 1.0), 0.5) * fresnel;

    // Optional topographic isolines of the hidden coordinate (P4)
    if (uIso > 0.5) {
      float f = vSliceCoord * 8.0;
      float fw = max(fwidth(f), 1e-4);
      float g = abs(fract(f - 0.5) - 0.5) / fw;
      col = mix(vec3(1.0, 0.98, 0.92), col, clamp(g - 0.45, 0.0, 1.0));
    }

    if (isGhost) {
      float band = 1.0 - smoothstep(uSliceHalf * 0.3, uSliceHalf, sd);
      float core = 1.0 - smoothstep(0.0, max(uSliceHalf * 0.2, 0.014), sd);
      col = mix(col * 0.45, mix(col * 1.15, vec3(1.0, 0.94, 0.72), core * 0.85), band);
      alpha = mix(uOpacity * 0.18, min(1.0, uOpacity + 0.55), band);
    } else if (isClip) {
      float core = 1.0 - smoothstep(0.0, max(uSliceHalf * 0.2, 0.014), sd);
      col = mix(col, vec3(1.0, 0.95, 0.78), core * 0.55);
      alpha = min(1.0, uOpacity + 0.35);
    } else if (isSection) {
      // Keep outer faces very faint so the solid exact section cap stands out.
      col *= 0.65;
      alpha = min(0.14, uOpacity * 0.28);
    }
  }
  float fog = clamp((-vViewPosition.z - uDepth.x) / max(uDepth.y, 1e-3), 0.0, 1.0);
  col *= (1.0 - uFog * 0.8 * fog);

  // Weighted Blended OIT passes (P5)
  if (uOitPass > 0.5 && uOitPass < 1.5) {
    float z = clamp((-vViewPosition.z) * 0.15, 0.01, 1.0);
    float w = clamp(alpha * (1.0 + 3.0 * exp(-sd * 4.0)) * (1.0 / (0.05 + z * z * 4.0)), 0.01, 50.0);
    outColor = vec4(col * alpha * w, alpha * w);
    return;
  }
  if (uOitPass > 1.5) {
    outColor = vec4(alpha, 0.0, 0.0, alpha);
    return;
  }
  outColor = vec4(col, alpha);
}
`;

export interface SurfaceGeometry {
  faces: THREE.BufferGeometry;
  edges: THREE.BufferGeometry;
  stereoEdges?: THREE.BufferGeometry;
  raw: SurfaceMesh4D;
}

/** One GPU vertex buffer per object, shared by its projections. */
export function surfaceGeometry(surface: SurfaceMesh4D): SurfaceGeometry {
  const position = new THREE.BufferAttribute(surface.positions, 4);
  const color = new THREE.BufferAttribute(surface.colors, 3, true);
  const faces = new THREE.BufferGeometry();
  faces.setAttribute('position', position);
  faces.setAttribute('color', color);
  faces.setIndex(new THREE.BufferAttribute(surface.triangles, 1));
  const edges = new THREE.BufferGeometry();
  edges.setAttribute('position', position);
  edges.setAttribute('color', color);
  edges.setIndex(new THREE.BufferAttribute(surface.edges, 1));
  let stereoEdges: THREE.BufferGeometry | undefined;
  if (surface.sphericalEdges && surface.edges.length > 0 && surface.edges.length <= 2400 * 2) {
    const sub = subdivideEdgesOnS3(surface.positions, surface.colors, surface.edges, 6);
    stereoEdges = new THREE.BufferGeometry();
    stereoEdges.setAttribute('position', new THREE.BufferAttribute(sub.positions, 4));
    stereoEdges.setAttribute('color', new THREE.BufferAttribute(sub.colors, 3, true));
  }
  return { faces, edges, stereoEdges, raw: surface };
}

function material(edge: boolean) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uRot: { value: new THREE.Matrix4() }, uScale: { value: 1 }, uMirror: { value: 1 },
      uPersp: { value: 0 }, uProjMode: { value: 0 }, uCamW: { value: 3 }, uHidden: { value: 0 },
      uOpacity: { value: 0.45 }, uFog: { value: 0.35 }, uDepth: { value: new THREE.Vector2(3, 2) },
      uEdge: { value: edge ? 1 : 0 },
      uSliceMode: { value: 0 }, uSlicePos: { value: 0 }, uSliceHalf: { value: 0.14 },
      uSliceNormal: { value: new THREE.Vector4(0, 0, 0, 1) },
      uIso: { value: 0 },
      uOitPass: { value: 0 },
    },
    side: THREE.DoubleSide,
    // F2 fix: edges start opaque (drawn before translucent faces so front/back depth cue works!)
    transparent: !edge,
    depthWrite: edge,
    // Three.js draws transparent DoubleSide meshes back-first, then front-first.
    forceSinglePass: false,
    polygonOffset: !edge,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

export interface SurfaceSettings {
  perspective: boolean;
  projMode?: ProjMode;
  cameraW: number;
  mirror: boolean;
  hiddenColor: boolean;
  fog: number;
  surfaceOpacity: number;
  sliceMode?: SliceMode;
  slicePos?: number;
  sliceWidth?: number;
  sliceNormal?: [number, number, number, number];
  isoContours?: boolean;
}

/** A surface projection for desktop and VR. The renderer owns the shared geometry. */
export class SurfaceView extends THREE.Group {
  private empty = new THREE.BufferGeometry();
  private faces = new THREE.Mesh(this.empty, material(false));
  private edges = new THREE.LineSegments(this.empty, material(true));
  private geom: SurfaceGeometry | null = null;

  constructor() {
    super();
    this.faces.frustumCulled = false;
    this.edges.frustumCulled = false;
    this.edges.renderOrder = 1;
    this.add(this.faces, this.edges);
    this.visible = false;
  }

  get faceMesh(): THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial> {
    return this.faces;
  }

  get edgeLines(): THREE.LineSegments<THREE.BufferGeometry, THREE.RawShaderMaterial> {
    return this.edges;
  }

  setGeometry(geometry: SurfaceGeometry | null) {
    this.geom = geometry;
    this.faces.geometry = geometry?.faces ?? this.empty;
    this.edges.geometry = geometry?.edges ?? this.empty;
    this.visible = false;
  }

  setOitPass(pass: 0 | 1 | 2) {
    const fm = this.faces.material;
    fm.uniforms.uOitPass.value = pass;
    if (pass === 1) {
      fm.blending = THREE.CustomBlending;
      fm.blendSrc = THREE.OneFactor;
      fm.blendDst = THREE.OneFactor;
      fm.blendEquation = THREE.AddEquation;
      fm.transparent = true;
      fm.depthWrite = false;
    } else if (pass === 2) {
      fm.blending = THREE.CustomBlending;
      fm.blendSrc = THREE.ZeroFactor;
      fm.blendDst = THREE.OneMinusSrcColorFactor;
      fm.blendEquation = THREE.AddEquation;
      fm.transparent = true;
      fm.depthWrite = false;
    } else {
      fm.blending = THREE.NormalBlending;
    }
    fm.needsUpdate = true;
  }

  update(rotation: Mat4, radius: number, settings: SurfaceSettings, mode: RenderMode, depthStart: number, depthRange: number) {
    this.visible = !!this.geom && mode !== 'points';
    if (!this.visible) return;
    const projModeVal = settings.projMode === 'stereo' ? 2 : settings.projMode === 'persp' || settings.perspective ? 1 : 0;
    this.edges.geometry = (projModeVal === 2 && this.geom?.stereoEdges ? this.geom.stereoEdges : this.geom?.edges) ?? this.empty;
    this.edges.visible = mode === 'surfaceEdges';

    const sliceModeVal = settings.sliceMode === 'section' ? 3 : settings.sliceMode === 'clip' ? 2 : settings.sliceMode === 'ghost' ? 1 : 0;
    const transparent = settings.surfaceOpacity < 1 || sliceModeVal === 1 || sliceModeVal === 3;
    if (this.faces.material.transparent !== transparent) {
      this.faces.material.transparent = transparent;
      this.faces.material.depthWrite = !transparent;
      this.faces.material.needsUpdate = true;
    }
    // F2 & F6 fix: edges stay opaque with depthWrite except in Ghost/Section mode where faded alpha is needed.
    const edgeTransparent = sliceModeVal === 1 || sliceModeVal === 3;
    if (this.edges.material.transparent !== edgeTransparent || this.edges.material.depthWrite === edgeTransparent) {
      this.edges.material.transparent = edgeTransparent;
      this.edges.material.depthWrite = !edgeTransparent;
      this.edges.material.needsUpdate = true;
    }
    const sn = settings.sliceNormal ?? [0, 0, 0, 1];
    for (const object of [this.faces, this.edges]) {
      const u = object.material.uniforms;
      (u.uRot.value as THREE.Matrix4).fromArray(toColumnMajor(rotation));
      u.uScale.value = 1 / radius;
      u.uMirror.value = settings.mirror ? -1 : 1;
      u.uPersp.value = projModeVal === 1 ? 1 : 0;
      u.uProjMode.value = projModeVal;
      u.uCamW.value = Math.max(1.15, settings.cameraW);
      u.uHidden.value = settings.hiddenColor ? 1 : 0;
      u.uFog.value = settings.fog;
      u.uOpacity.value = THREE.MathUtils.clamp(settings.surfaceOpacity, 0.1, 1);
      u.uSliceMode.value = sliceModeVal;
      u.uSlicePos.value = settings.slicePos ?? 0;
      u.uSliceHalf.value = Math.max(0.02, settings.sliceWidth ?? 0.14);
      (u.uSliceNormal.value as THREE.Vector4).set(sn[0], sn[1], sn[2], sn[3]);
      u.uIso.value = settings.isoContours ? 1 : 0;
      (u.uDepth.value as THREE.Vector2).set(depthStart, depthRange);
    }
  }

  dispose() {
    this.faces.material.dispose();
    this.edges.material.dispose();
    this.empty.dispose();
  }
}

export { PROJECT_4D };
