/**
 * 4D point cloud shader (port of Pcx4D `Disk4D.cginc` / `Disk4D-Perspective.cginc`).
 *
 *  d = uRot · (uScale · p)        uRot = P_view · R  (projection permutation × object rotation)
 *  orthographic: draw d.xyz       (the 4th display coordinate is dropped)
 *  perspective : draw d.xyz · c / (c − d.w)   (4D eye at distance c on the hidden axis)
 *  stereographic: conformal map from S³ pole (0,0,0,1) onto ℝ³
 */
export const TURBO_COLOR = /* glsl */ `
// Turbo colour map (Mikhailov 2019, polynomial fit): the hidden coordinate as colour, −1 → blue … +1 → red
vec3 turbo(float x) {
  const vec4 kr4 = vec4(0.13572138, 4.61539260, -42.66032258, 132.13108234);
  const vec4 kg4 = vec4(0.09140261, 2.19418839, 4.84296658, -14.18503333);
  const vec4 kb4 = vec4(0.10667330, 12.64194608, -60.58204836, 110.36276771);
  const vec2 kr2 = vec2(-152.94239396, 59.28637943);
  const vec2 kg2 = vec2(4.27729857, 2.82956604);
  const vec2 kb2 = vec2(-89.90310912, 27.34824973);
  x = clamp(x, 0.0, 1.0);
  vec4 v4 = vec4(1.0, x, x * x, x * x * x);
  vec2 v2 = v4.zw * v4.z;
  return vec3(dot(v4, kr4) + dot(v2, kr2), dot(v4, kg4) + dot(v2, kg2), dot(v4, kb4) + dot(v2, kb2));
}
`;

/** Shared 4D→3D projection helper for GLSL3 vertex shaders. */
export const PROJECT_4D = /* glsl */ `
bool project4D(vec4 d, float uProjMode, float uCamW, out vec3 q, out float k) {
  q = d.xyz;
  k = 1.0;
  if (uProjMode > 1.5) {
    // Stereographic projection from the +w pole on S³
    float r = max(length(d), 1e-4);
    vec4 sn = d / r;
    float den = 1.0 - sn.w;
    if (den < 0.08) return false;
    k = 0.55 / den;
    q = sn.xyz * k * r;
  } else if (uProjMode > 0.5) {
    float den = uCamW - d.w;
    if (den < 0.08) return false;
    k = uCamW / den;
    q *= k;
  }
  return true;
}
`;

export const POINTS_VERTEX = /* glsl */ `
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
uniform float uSize;
uniform float uViewH;
uniform float uSizeRef;
uniform float uHidden;
uniform vec2 uDepth;
uniform float uFog;
uniform float uSliceMode;
uniform float uSlicePos;
uniform float uSliceHalf;
uniform vec4 uSliceNormal;
uniform float uStride;

out vec3 vColor;
out float vAlpha;

${TURBO_COLOR}
${PROJECT_4D}

void main() {
  if (uStride > 1.5 && mod(float(gl_VertexID), uStride) >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vColor = vec3(0.0);
    vAlpha = 0.0;
    return;
  }
  vec4 p = position;
  p.w *= uMirror;
  vec4 d = uRot * (p * uScale);
  vec3 q;
  float k;
  float pMode = max(uProjMode, uPersp);
  if (!project4D(d, pMode, uCamW, q, k)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vColor = vec3(0.0);
    vAlpha = 0.0;
    return;
  }

  float sd = abs(dot(d, uSliceNormal) - uSlicePos);
  if (uSliceMode > 1.5 && uSliceMode < 2.5 && sd > uSliceHalf) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vColor = vec3(0.0);
    vAlpha = 0.0;
    return;
  }
  float band = 1.0 - smoothstep(uSliceHalf * 0.45, uSliceHalf, sd);
  bool isGhost = (uSliceMode > 0.5 && uSliceMode < 1.5) || uSliceMode > 2.5;
  float sizeBoost = (uSliceMode > 1.5 && uSliceMode < 2.5) ? 1.18 : (isGhost ? mix(0.72, 1.35, band) : 1.0);

  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  gl_Position = projectionMatrix * mv;
  if (isGhost) {
    // Push out-of-band ghost points back slightly so the active slice always wins depth.
    gl_Position.z += (1.0 - band) * 0.05 * gl_Position.w;
  }

  float ws = length(modelViewMatrix[0].xyz);
  float dist = max(-mv.z, 0.01);
  float screen = projectionMatrix[1][1] * ws / dist / uSizeRef;
  gl_PointSize = clamp(uSize * uViewH / 900.0 * screen * sqrt(max(k, 0.05)) * sizeBoost, 1.0, 64.0);

  vec3 c = uHidden > 0.5 ? turbo(0.1 + 0.8 * (clamp(d.w, -1.0, 1.0) * 0.5 + 0.5)) : color;
  if (isGhost) {
    c = mix(c * 0.22, mix(c, vec3(1.0, 0.95, 0.82), band * 0.42), band);
  } else if (uSliceMode > 1.5 && uSliceMode < 2.5) {
    c = mix(c, vec3(1.0, 0.96, 0.86), band * 0.25);
  }
  float t = clamp((dist - uDepth.x) / max(uDepth.y, 1e-3), 0.0, 1.0);
  vColor = c * (1.0 - uFog * 0.8 * t);
  vAlpha = 1.0;
}
`;

export const POINTS_FRAGMENT = /* glsl */ `
precision highp float;

in vec3 vColor;
in float vAlpha;

uniform float uGlow;
uniform float uOpacity;
uniform vec3 uTint;
uniform float uTintMix;

out vec4 outColor;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0 || vAlpha <= 0.0) discard;
  vec3 col = mix(vColor, uTint, uTintMix);
  if (uGlow > 0.5) {
    float a = exp(-r2 * 3.2) * uOpacity;
    outColor = vec4(col * a, a);
  } else {
    float z = sqrt(1.0 - r2);
    vec3 n = vec3(c.x, -c.y, z);
    float shade = 0.62 + 0.38 * max(dot(n, normalize(vec3(-0.35, 0.55, 0.76))), 0.0);
    float spec = pow(max(dot(n, normalize(vec3(-0.2, 0.35, 0.9))), 0.0), 24.0) * 0.25;
    float edge = 1.0 - smoothstep(0.82, 1.0, r2);
    outColor = vec4(col * shade + spec, uOpacity * edge);
  }
}
`;
