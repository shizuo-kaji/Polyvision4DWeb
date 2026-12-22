import * as THREE from 'three';
import type { SurfaceMesh4D } from '../geometry/cloud';
import { toColumnMajor, type Mat4 } from '../math/mat4';
import type { ProjMode } from '../state/store';
import { PROJECT_4D } from './shaders';

/**
 * Exact GPU Instanced Marching Tetrahedra (for polytopes with `cells`) and
 * exact triangle–hyperplane intersection curves (for 2-manifolds without `cells`).
 */
const TET_VERTEX = /* glsl */ `
precision highp float;
in vec3 position; // unused dummy attribute (vertex index comes from gl_VertexID)
in vec4 aP0;
in vec4 aP1;
in vec4 aP2;
in vec4 aP3;
in vec3 aColor;

uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 uRot;
uniform float uScale;
uniform float uMirror;
uniform float uProjMode;
uniform float uCamW;
uniform vec4 uSliceNormal;
uniform float uSlicePos;

out vec3 vColor;
out vec3 vViewPosition;
out float vValid;

${PROJECT_4D}

vec4 rotPt(vec4 p) {
  p.w *= uMirror;
  return uRot * (p * uScale);
}

vec4 interp(vec4 a, vec4 b, float sa, float sb) {
  float den = sa - sb;
  float t = abs(den) > 1e-6 ? clamp(sa / den, 0.0, 1.0) : 0.5;
  return mix(a, b, t);
}

void main() {
  vec4 d[4];
  d[0] = rotPt(aP0);
  d[1] = rotPt(aP1);
  d[2] = rotPt(aP2);
  d[3] = rotPt(aP3);
  float s[4];
  s[0] = dot(d[0], uSliceNormal) - uSlicePos;
  s[1] = dot(d[1], uSliceNormal) - uSlicePos;
  s[2] = dot(d[2], uSliceNormal) - uSlicePos;
  s[3] = dot(d[3], uSliceNormal) - uSlicePos;

  int posCount = (s[0] > 0.0 ? 1 : 0) + (s[1] > 0.0 ? 1 : 0) + (s[2] > 0.0 ? 1 : 0) + (s[3] > 0.0 ? 1 : 0);
  if (posCount == 0 || posCount == 4) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vValid = 0.0;
    vColor = aColor;
    vViewPosition = vec3(0.0);
    return;
  }

  // Flip signs when 3 vertices are positive so we only handle 1-positive or 2-positive!
  if (posCount == 3) {
    s[0] = -s[0]; s[1] = -s[1]; s[2] = -s[2]; s[3] = -s[3];
    posCount = 1;
  }

  int pIdx[2]; int pN = 0;
  int nIdx[3]; int nN = 0;
  for (int i = 0; i < 4; i++) {
    if (s[i] > 0.0) { if (pN < 2) pIdx[pN++] = i; }
    else { if (nN < 3) nIdx[nN++] = i; }
  }

  int vid = gl_VertexID;
  vec4 hit = vec4(0.0);
  if (posCount == 1) {
    if (vid >= 3) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vValid = 0.0;
      vColor = aColor;
      vViewPosition = vec3(0.0);
      return;
    }
    int a = pIdx[0];
    int b = nIdx[vid];
    hit = interp(d[a], d[b], s[a], s[b]);
  } else {
    // 2 positive (a,b), 2 negative (c,d): quad in cyclic order (ac, ad, bd, bc)
    int a = pIdx[0], b = pIdx[1], c = nIdx[0], e = nIdx[1];
    vec4 q0 = interp(d[a], d[c], s[a], s[c]);
    vec4 q1 = interp(d[a], d[e], s[a], s[e]);
    vec4 q2 = interp(d[b], d[e], s[b], s[e]);
    vec4 q3 = interp(d[b], d[c], s[b], s[c]);
    if (vid == 0 || vid == 3) hit = q0;
    else if (vid == 1) hit = q1;
    else if (vid == 2 || vid == 4) hit = q2;
    else hit = q3;
  }

  vec3 q;
  float k;
  if (!project4D(hit, uProjMode, uCamW, q, k)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vValid = 0.0;
    vColor = aColor;
    vViewPosition = vec3(0.0);
    return;
  }
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  gl_Position = projectionMatrix * mv;
  vViewPosition = mv.xyz;
  vColor = aColor;
  vValid = 1.0;
}
`;

const TET_FRAGMENT = /* glsl */ `
precision highp float;
in vec3 vColor;
in vec3 vViewPosition;
in float vValid;
out vec4 outColor;
void main() {
  if (vValid < 0.5) discard;
  vec3 n = cross(dFdx(vViewPosition), dFdy(vViewPosition));
  n /= max(length(n), 1e-8);
  vec3 V = normalize(-vViewPosition);
  if (dot(n, V) < 0.0) n = -n;
  vec3 L1 = normalize(vec3(-0.35, 0.55, 0.76));
  vec3 L2 = normalize(vec3(0.65, -0.35, 0.45));
  float diff = 0.48 + 0.42 * max(dot(n, L1), 0.0) + 0.14 * max(dot(n, L2), 0.0);
  vec3 H = normalize(L1 + V);
  float spec = pow(max(dot(n, H), 0.0), 28.0) * 0.28;
  float rim = pow(1.0 - max(dot(n, V), 0.0), 2.2) * 0.18;
  vec3 col = vColor * diff + vec3(spec) + vec3(1.0, 0.94, 0.80) * rim;
  outColor = vec4(col, 0.94);
}
`;

const CURVE_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
in vec4 aP0;
in vec4 aP1;
in vec4 aP2;
in vec3 aColor;

uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 uRot;
uniform float uScale;
uniform float uMirror;
uniform float uProjMode;
uniform float uCamW;
uniform vec4 uSliceNormal;
uniform float uSlicePos;

out vec3 vColor;
out float vValid;

${PROJECT_4D}

vec4 rotPt(vec4 p) {
  p.w *= uMirror;
  return uRot * (p * uScale);
}

vec4 interp(vec4 a, vec4 b, float sa, float sb) {
  float den = sa - sb;
  float t = abs(den) > 1e-6 ? clamp(sa / den, 0.0, 1.0) : 0.5;
  return mix(a, b, t);
}

void main() {
  vec4 d[3];
  d[0] = rotPt(aP0);
  d[1] = rotPt(aP1);
  d[2] = rotPt(aP2);
  float s[3];
  s[0] = dot(d[0], uSliceNormal) - uSlicePos;
  s[1] = dot(d[1], uSliceNormal) - uSlicePos;
  s[2] = dot(d[2], uSliceNormal) - uSlicePos;

  int pN = (s[0] > 0.0 ? 1 : 0) + (s[1] > 0.0 ? 1 : 0) + (s[2] > 0.0 ? 1 : 0);
  if (pN == 0 || pN == 3) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vValid = 0.0;
    vColor = aColor;
    return;
  }
  if (pN == 2) {
    s[0] = -s[0]; s[1] = -s[1]; s[2] = -s[2];
  }
  int a = 0, b = 1, c = 2;
  if (s[1] > 0.0) { a = 1; b = 2; c = 0; }
  else if (s[2] > 0.0) { a = 2; b = 0; c = 1; }
  vec4 hit = gl_VertexID == 0 ? interp(d[a], d[b], s[a], s[b]) : interp(d[a], d[c], s[a], s[c]);
  vec3 q;
  float k;
  if (!project4D(hit, uProjMode, uCamW, q, k)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vValid = 0.0;
    vColor = aColor;
    return;
  }
  gl_Position = projectionMatrix * (modelViewMatrix * vec4(q, 1.0));
  vColor = mix(aColor, vec3(1.0, 0.94, 0.72), 0.55);
  vValid = 1.0;
}
`;

const CURVE_FRAGMENT = /* glsl */ `
precision highp float;
in vec3 vColor;
in float vValid;
out vec4 outColor;
void main() {
  if (vValid < 0.5) discard;
  outColor = vec4(vColor, 1.0);
}
`;

export interface SectionGeometry {
  kind: 'tets' | 'curves';
  geometry: THREE.InstancedBufferGeometry;
}

export function sectionGeometry(surface: SurfaceMesh4D): SectionGeometry {
  if (surface.cells && surface.cells.tets.length > 0) {
    const cells = surface.cells;
    const n = cells.tets.length / 4;
    const g = new THREE.InstancedBufferGeometry();
    g.instanceCount = n;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6 * 3), 3));
    const p0 = new Float32Array(n * 4);
    const p1 = new Float32Array(n * 4);
    const p2 = new Float32Array(n * 4);
    const p3 = new Float32Array(n * 4);
    const pos = cells.positions;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) {
        const vi = cells.tets[i * 4 + k] * 4;
        const dst = k === 0 ? p0 : k === 1 ? p1 : k === 2 ? p2 : p3;
        dst[i * 4] = pos[vi];
        dst[i * 4 + 1] = pos[vi + 1];
        dst[i * 4 + 2] = pos[vi + 2];
        dst[i * 4 + 3] = pos[vi + 3];
      }
    }
    g.setAttribute('aP0', new THREE.InstancedBufferAttribute(p0, 4));
    g.setAttribute('aP1', new THREE.InstancedBufferAttribute(p1, 4));
    g.setAttribute('aP2', new THREE.InstancedBufferAttribute(p2, 4));
    g.setAttribute('aP3', new THREE.InstancedBufferAttribute(p3, 4));
    g.setAttribute('aColor', new THREE.InstancedBufferAttribute(cells.cellColors, 3, true));
    return { kind: 'tets', geometry: g };
  }
  const n = surface.triangles.length / 3;
  const g = new THREE.InstancedBufferGeometry();
  g.instanceCount = n;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 3), 3));
  const p0 = new Float32Array(n * 4);
  const p1 = new Float32Array(n * 4);
  const p2 = new Float32Array(n * 4);
  const col = new Uint8Array(n * 3);
  const pos = surface.positions;
  const srcCol = surface.colors;
  for (let i = 0; i < n; i++) {
    const i0 = surface.triangles[i * 3];
    const i1 = surface.triangles[i * 3 + 1];
    const i2 = surface.triangles[i * 3 + 2];
    for (let k = 0; k < 4; k++) {
      p0[i * 4 + k] = pos[i0 * 4 + k];
      p1[i * 4 + k] = pos[i1 * 4 + k];
      p2[i * 4 + k] = pos[i2 * 4 + k];
    }
    for (let k = 0; k < 3; k++) {
      col[i * 3 + k] = Math.round((srcCol[i0 * 3 + k] + srcCol[i1 * 3 + k] + srcCol[i2 * 3 + k]) / 3);
    }
  }
  g.setAttribute('aP0', new THREE.InstancedBufferAttribute(p0, 4));
  g.setAttribute('aP1', new THREE.InstancedBufferAttribute(p1, 4));
  g.setAttribute('aP2', new THREE.InstancedBufferAttribute(p2, 4));
  g.setAttribute('aColor', new THREE.InstancedBufferAttribute(col, 3, true));
  return { kind: 'curves', geometry: g };
}

function makeTetMaterial(): THREE.RawShaderMaterial {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: TET_VERTEX,
    fragmentShader: TET_FRAGMENT,
    uniforms: {
      uRot: { value: new THREE.Matrix4() },
      uScale: { value: 1 },
      uMirror: { value: 1 },
      uProjMode: { value: 0 },
      uCamW: { value: 3 },
      uSliceNormal: { value: new THREE.Vector4(0, 0, 0, 1) },
      uSlicePos: { value: 0 },
    },
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: true,
    transparent: false,
  });
}

function makeCurveMaterial(): THREE.RawShaderMaterial {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: CURVE_VERTEX,
    fragmentShader: CURVE_FRAGMENT,
    uniforms: {
      uRot: { value: new THREE.Matrix4() },
      uScale: { value: 1 },
      uMirror: { value: 1 },
      uProjMode: { value: 0 },
      uCamW: { value: 3 },
      uSliceNormal: { value: new THREE.Vector4(0, 0, 0, 1) },
      uSlicePos: { value: 0 },
    },
    depthTest: true,
    depthWrite: true,
    transparent: false,
  });
}

export interface SectionSettings {
  projMode: ProjMode;
  cameraW: number;
  mirror: boolean;
  slicePos: number;
  sliceNormal: [number, number, number, number];
}

/** Exact cross-section mesh (solid lit caps for polytopes, crisp curves for manifolds). */
export class SectionView extends THREE.Group {
  private empty = new THREE.InstancedBufferGeometry();
  private mesh = new THREE.Mesh(this.empty, makeTetMaterial());
  private lines = new THREE.LineSegments(this.empty, makeCurveMaterial());
  private geom: SectionGeometry | null = null;

  constructor() {
    super();
    this.mesh.frustumCulled = false;
    this.lines.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.lines.renderOrder = 2;
    this.add(this.mesh, this.lines);
    this.visible = false;
  }

  setGeometry(geometry: SectionGeometry | null) {
    this.geom = geometry;
    this.mesh.geometry = geometry?.kind === 'tets' ? geometry.geometry : this.empty;
    this.lines.geometry = geometry?.kind === 'curves' ? geometry.geometry : this.empty;
    this.mesh.visible = geometry?.kind === 'tets';
    this.lines.visible = geometry?.kind === 'curves';
    this.visible = false;
  }

  update(rotation: Mat4, radius: number, active: boolean, settings: SectionSettings) {
    this.visible = active && !!this.geom;
    if (!this.visible) return;
    const obj = this.geom!.kind === 'tets' ? this.mesh : this.lines;
    const u = (obj.material as THREE.RawShaderMaterial).uniforms;
    (u.uRot.value as THREE.Matrix4).fromArray(toColumnMajor(rotation));
    u.uScale.value = 1 / radius;
    u.uMirror.value = settings.mirror ? -1 : 1;
    u.uProjMode.value = settings.projMode === 'stereo' ? 2 : settings.projMode === 'persp' ? 1 : 0;
    u.uCamW.value = Math.max(1.15, settings.cameraW);
    (u.uSliceNormal.value as THREE.Vector4).set(...settings.sliceNormal);
    u.uSlicePos.value = settings.slicePos;
  }

  dispose() {
    (this.mesh.material as THREE.Material).dispose();
    (this.lines.material as THREE.Material).dispose();
    this.empty.dispose();
  }
}
