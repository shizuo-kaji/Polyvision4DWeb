import * as THREE from 'three';
import type { SurfaceMesh4D } from '../geometry/cloud';
import { toColumnMajor, type Mat4 } from '../math/mat4';
import type { RenderMode } from '../state/store';
import { TURBO_COLOR } from './shaders';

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
uniform float uCamW;
out vec3 vColor;
out vec3 vViewPosition;
out float vHidden;
out float vDen;
void main() {
  vec4 p = position;
  p.w *= uMirror;
  vec4 d = uRot * (p * uScale);
  vHidden = d.w;
  vDen = uCamW - d.w;
  vec3 q = d.xyz;
  if (uPersp > 0.5) q *= uCamW / max(vDen, 0.08);
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  gl_Position = projectionMatrix * mv;
  vViewPosition = mv.xyz;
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
in vec3 vColor;
in vec3 vViewPosition;
in float vHidden;
in float vDen;
out vec4 outColor;
${TURBO_COLOR}
void main() {
  if (uPersp > 0.5 && vDen < 0.08) discard;
  vec3 col = uHidden > 0.5 ? turbo(0.1 + 0.8 * (clamp(vHidden, -1.0, 1.0) * 0.5 + 0.5)) : vColor;
  if (uEdge > 0.5) col = mix(col, vec3(1.0), 0.45);
  else {
    vec3 normal = cross(dFdx(vViewPosition), dFdy(vViewPosition));
    normal /= max(length(normal), 1e-8);
    col *= 0.65 + 0.35 * abs(dot(normal, normalize(vec3(-0.35, 0.55, 0.76))));
  }
  float fog = clamp((-vViewPosition.z - uDepth.x) / max(uDepth.y, 1e-3), 0.0, 1.0);
  outColor = vec4(col * (1.0 - uFog * 0.8 * fog), uEdge > 0.5 ? 1.0 : uOpacity);
}
`;

export interface SurfaceGeometry {
  faces: THREE.BufferGeometry;
  edges: THREE.BufferGeometry;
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
  return { faces, edges };
}

function material(edge: boolean) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uRot: { value: new THREE.Matrix4() }, uScale: { value: 1 }, uMirror: { value: 1 },
      uPersp: { value: 0 }, uCamW: { value: 3 }, uHidden: { value: 0 },
      uOpacity: { value: 0.45 }, uFog: { value: 0.35 }, uDepth: { value: new THREE.Vector2(3, 2) },
      uEdge: { value: edge ? 1 : 0 },
    },
    side: THREE.DoubleSide,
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
  cameraW: number;
  mirror: boolean;
  hiddenColor: boolean;
  fog: number;
  surfaceOpacity: number;
}

/** A surface projection for desktop and VR. The renderer owns the shared geometry. */
export class SurfaceView extends THREE.Group {
  private empty = new THREE.BufferGeometry();
  private faces = new THREE.Mesh(this.empty, material(false));
  private edges = new THREE.LineSegments(this.empty, material(true));
  private hasGeometry = false;

  constructor() {
    super();
    this.faces.frustumCulled = false;
    this.edges.frustumCulled = false;
    this.edges.renderOrder = 1;
    this.add(this.faces, this.edges);
    this.visible = false;
  }

  setGeometry(geometry: SurfaceGeometry | null) {
    this.hasGeometry = !!geometry;
    this.faces.geometry = geometry?.faces ?? this.empty;
    this.edges.geometry = geometry?.edges ?? this.empty;
    this.visible = false;
  }

  update(rotation: Mat4, radius: number, settings: SurfaceSettings, mode: RenderMode, depthStart: number, depthRange: number) {
    this.visible = this.hasGeometry && mode !== 'points';
    if (!this.visible) return;
    this.edges.visible = mode === 'surfaceEdges';
    const transparent = settings.surfaceOpacity < 1;
    if (this.faces.material.transparent !== transparent) {
      this.faces.material.transparent = transparent;
      this.faces.material.depthWrite = !transparent;
      this.faces.material.needsUpdate = true;
    }
    for (const object of [this.faces, this.edges]) {
      const u = object.material.uniforms;
      (u.uRot.value as THREE.Matrix4).fromArray(toColumnMajor(rotation));
      u.uScale.value = 1 / radius;
      u.uMirror.value = settings.mirror ? -1 : 1;
      u.uPersp.value = settings.perspective ? 1 : 0;
      u.uCamW.value = Math.max(1.4, settings.cameraW);
      u.uHidden.value = settings.hiddenColor ? 1 : 0;
      u.uFog.value = settings.fog;
      u.uOpacity.value = THREE.MathUtils.clamp(settings.surfaceOpacity, 0.1, 1);
      (u.uDepth.value as THREE.Vector2).set(depthStart, depthRange);
    }
  }

  dispose() {
    this.faces.material.dispose();
    this.edges.material.dispose();
    this.empty.dispose();
  }
}
