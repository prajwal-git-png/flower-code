/**
 * Multi-pass WebGL2 command-line ASCII symbol renderer.
 *
 * Pipeline:
 *  1. `depth`  : MIN-blended front-surface depth buffer.
 *  2. `pt`     : Additive MRT point splatting (field rgb+youth, family weights,
 *                doubled-angle grain orientation), softly depth-occluded.
 *                Includes optional rippled water mirror pass (Lotus).
 *  3. `cell`   : Downsampled depth buffer per monospace text cell.
 *  4. `glyph`  : Discrete terminal grid shader selecting strictly printable
 *                ASCII keyboard symbols (~!@#$%^&*()_+/*-.:+=|\/) from the
 *                procedural SDF bitmap atlas using luminance, edge slope,
 *                surface grain direction, and living ripple flicker.
 *  5. `bloom`  : 5-level dual-filter Kawase downsample/upsample glow pyramid.
 *  6. `comp`   : Subtle chromatic halo + ACES filmic tone map + vignette + dither.
 */

import { buildGlyphAtlas, type GlyphAtlas, type SymbolSetId } from './asciiFont';
import type { Flower3DData } from './flower3d';

export type DensityPreset = 'low' | 'medium' | 'high';

export interface RendererOptions {
  symbolSet: SymbolSetId;
  density: DensityPreset;
  isLight: boolean;
  bg: [number, number, number];
}

interface FBO {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

interface MRTFBO {
  fb: WebGLFramebuffer;
  fieldTex: WebGLTexture;
  famTex: WebGLTexture;
  grainTex: WebGLTexture;
  w: number;
  h: number;
}

const FULLSCREEN_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const DEPTH_VERT = `#version 300 es
precision highp float;
in vec3 aPos;
in float aSize;
in float aYouth;
uniform mat4 uVP;
uniform vec2 uViewport;
uniform float uPointScale;
uniform float uMirror;
uniform float uMirrorY;
out float vDepth;
void main() {
  vec3 p = aPos;
  if (uMirror > 0.5) {
    if (p.y < uMirrorY) {
      gl_Position = vec4(0.0, 0.0, -99.0, 1.0);
      gl_PointSize = 0.0;
      vDepth = 99.0;
      return;
    }
    p.y = uMirrorY - (p.y - uMirrorY);
  }
  vec4 clip = uVP * vec4(p, 1.0);
  if (clip.w <= 0.1 || p.y < -50.0) {
    gl_Position = vec4(0.0, 0.0, -99.0, 1.0);
    gl_PointSize = 0.0;
    vDepth = 99.0;
    return;
  }
  vDepth = clip.w;
  gl_Position = clip;
  float px = (aSize * uPointScale * uViewport.y) / max(1.0, clip.w);
  gl_PointSize = clamp(px * 0.9, 1.5, 42.0);
}`;

const DEPTH_FRAG = `#version 300 es
precision highp float;
in float vDepth;
uniform float uUseFloat;
out vec4 fragColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  if (dot(d, d) > 0.25) discard;
  float outD = uUseFloat > 0.5 ? vDepth : clamp(vDepth / 18.0, 0.0, 1.0);
  fragColor = vec4(outD, outD, outD, 1.0);
}`;

const POINT_VERT = `#version 300 es
precision highp float;
in vec3 aPos;
in float aSize;
in vec4 aColor;
in vec4 aFam;
in vec3 aGrain;
in float aYouth;

uniform mat4 uVP;
uniform vec2 uViewport;
uniform float uPointScale;
uniform float uMirror;
uniform float uMirrorY;
uniform float uTime;

out vec4 vColor;
out vec4 vFam;
out vec2 vGrainDir;
out float vDepth;
out float vYouth;
out float vFade;

void main() {
  vec3 p = aPos;
  float fade = 1.0;
  if (uMirror > 0.5) {
    if (p.y < uMirrorY) {
      gl_Position = vec4(0.0, 0.0, -99.0, 1.0);
      gl_PointSize = 0.0;
      vDepth = 99.0;
      vFade = 0.0;
      return;
    }
    float h = p.y - uMirrorY;
    p.y = uMirrorY - h;
    p.x += sin(h * 5.2 - uTime * 2.1 + p.z * 2.8) * 0.055 * (0.3 + h * 0.45);
    p.z += cos(h * 4.4 - uTime * 1.7 + p.x * 2.4) * 0.032 * (0.25 + h * 0.35);
    fade = 0.42 * exp(-h * 0.65);
  }

  vec4 clip = uVP * vec4(p, 1.0);
  if (clip.w <= 0.1 || p.y < -50.0) {
    gl_Position = vec4(0.0, 0.0, -99.0, 1.0);
    gl_PointSize = 0.0;
    vDepth = 99.0;
    vFade = 0.0;
    return;
  }

  // Project 3D grain tangent onto 2D screen space for directional ASCII strokes
  vec4 clip2 = uVP * vec4(p + aGrain * 0.12, 1.0);
  vec2 ndc1 = clip.xy / clip.w;
  vec2 ndc2 = clip2.xy / max(0.05, clip2.w);
  vec2 g2 = (ndc2 - ndc1) * uViewport;
  float gl = length(g2);
  g2 = gl > 1e-4 ? g2 / gl : vec2(0.0, 1.0);
  // Encode doubled angle (cos(2a), sin(2a)) so opposite tangents average cleanly
  vGrainDir = vec2(g2.x * g2.x - g2.y * g2.y, 2.0 * g2.x * g2.y);

  vColor = aColor;
  vFam = aFam;
  vDepth = clip.w;
  vYouth = aYouth;
  vFade = fade;

  gl_Position = clip;
  float px = (aSize * uPointScale * uViewport.y) / max(1.0, clip.w);
  gl_PointSize = clamp(px * (1.0 + aYouth * 0.18), 1.8, 48.0);
}`;

const POINT_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
in vec4 vFam;
in vec2 vGrainDir;
in float vDepth;
in float vYouth;
in float vFade;

uniform sampler2D uDepthTex;
uniform vec2 uViewport;
uniform float uUseFloat;
uniform float uDepthK;

layout(location = 0) out vec4 oField;
layout(location = 1) out vec4 oFam;
layout(location = 2) out vec4 oGrain;

void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d);
  if (r2 > 0.25) discard;

  vec2 uv = gl_FragCoord.xy / uViewport;
  float rawFront = texture(uDepthTex, uv).r;
  float front = uUseFloat > 0.5 ? rawFront : rawFront * 18.0;
  float dz = max(0.0, vDepth - front);
  float occ = exp(-dz * uDepthK);

  float kernel = exp(-r2 * 9.5) * 0.22;
  float w = kernel * vColor.a * vFade * occ;

  // Brighten softly during bloom unfurl or note ripple flash
  vec3 col = vColor.rgb * (1.0 + vYouth * 1.15) * w;
  oField = vec4(col, vYouth * w);
  oFam = vFam * w;
  oGrain = vec4(vGrainDir * vFam.g * w, vFam.g * w, w);
}`;

const CELL_DEPTH_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uDepthTex;
uniform vec2 uGrid;
uniform float uUseFloat;
out vec4 fragColor;
void main() {
  vec2 stepUv = 1.0 / uGrid;
  float d = texture(uDepthTex, vUv).r;
  d = min(d, texture(uDepthTex, vUv + vec2(stepUv.x * 0.28, 0.0)).r);
  d = min(d, texture(uDepthTex, vUv - vec2(stepUv.x * 0.28, 0.0)).r);
  d = min(d, texture(uDepthTex, vUv + vec2(0.0, stepUv.y * 0.28)).r);
  d = min(d, texture(uDepthTex, vUv - vec2(0.0, stepUv.y * 0.28)).r);
  fragColor = vec4(d, d, d, 1.0);
}`;

const GLYPH_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;

uniform sampler2D uFieldTex;
uniform sampler2D uFamTex;
uniform sampler2D uGrainTex;
uniform sampler2D uCellDepthTex;
uniform sampler2D uAtlasTex;

uniform vec2 uGrid;
uniform vec2 uAtlasGrid;
uniform float uTime;
uniform float uUseFloat;
uniform float uIsLight;

uniform int uBodyLen;
uniform int uBodyRamp[24];
uniform int uDotLen;
uniform int uDotRamp[8];
uniform int uRimLen;
uniform int uRimRamp[10];
uniform int uSparkleLen;
uniform int uSparkleRamp[8];
uniform int uStrokeHThin;
uniform int uStrokeHBold;
uniform int uStrokeDiagUp;
uniform int uStrokeVert;
uniform int uStrokeDiagDown;
uniform int uStrokeTilde;
uniform int uStrokeUnder;

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

int pickStroke(float angle) {
  // angle in [-pi/2, pi/2]
  float a = angle / 3.14159265;
  if (a < -0.375) return uStrokeVert;
  if (a < -0.125) return uStrokeDiagDown;
  if (a < 0.125) return uStrokeHThin;
  if (a < 0.375) return uStrokeDiagUp;
  return uStrokeVert;
}

float sampleAtlas(int gIdx, vec2 localUv) {
  float cols = uAtlasGrid.x;
  float rows = uAtlasGrid.y;
  int gx = gIdx - (gIdx / int(cols)) * int(cols);
  int gy = gIdx / int(cols);
  // Flip Y so top of bitmap aligns upright on screen
  vec2 cellUv = vec2(localUv.x, 1.0 - localUv.y);
  // Clamp inside cell to avoid bleeding across atlas borders
  vec2 pad = vec2(0.03, 0.025);
  cellUv = mix(pad, 1.0 - pad, clamp(cellUv, 0.0, 1.0));
  vec2 uv = (vec2(float(gx), float(gy)) + cellUv) / vec2(cols, rows);
  return texture(uAtlasTex, uv).r;
}

void main() {
  vec2 cellCoord = floor(vUv * uGrid);
  vec2 cellUv = (cellCoord + 0.5) / uGrid;
  vec2 localUv = fract(vUv * uGrid);

  vec4 field = texture(uFieldTex, cellUv);
  vec4 fam = texture(uFamTex, cellUv);
  vec4 grain = texture(uGrainTex, cellUv);

  float rawDepth = texture(uCellDepthTex, cellUv).r;
  float depth = uUseFloat > 0.5 ? rawDepth : rawDepth * 18.0;

  float lum = dot(field.rgb, vec3(0.299, 0.587, 0.114));
  if (lum < 0.0025) {
    fragColor = vec4(0.0);
    return;
  }

  float lvl = clamp(pow(1.0 - exp(-lum * 0.24), 0.86), 0.06, 1.0);
  float youth = clamp(field.a / max(0.05, grain.w), 0.0, 1.6);

  // True front-edge step detection: highlights petal rims overlapping back petals OR void
  vec2 stepUv = 1.0 / uGrid;
  float dL = texture(uCellDepthTex, cellUv - vec2(stepUv.x, 0.0)).r;
  float dR = texture(uCellDepthTex, cellUv + vec2(stepUv.x, 0.0)).r;
  float dD = texture(uCellDepthTex, cellUv - vec2(0.0, stepUv.y)).r;
  float dU = texture(uCellDepthTex, cellUv + vec2(0.0, stepUv.y)).r;
  if (uUseFloat < 0.5) {
    dL *= 18.0; dR *= 18.0; dD *= 18.0; dU *= 18.0;
  }
  float gx = dR - dL;
  float gy = dU - dD;
  float stepMax = max(max(dL - depth, dR - depth), max(dD - depth, dU - depth));
  bool isSilhouette = stepMax > 0.22 && depth < 14.0;

  // Screen-space directional cast self-shadowing (march 4 taps toward upper-right key light)
  vec2 lDir = vec2(0.56, 0.83) * stepUv;
  float shadowOcc = 0.0;
  for (int si = 1; si <= 4; si++) {
    float k = float(si) * 1.45;
    float dS = texture(uCellDepthTex, cellUv + lDir * k).r;
    if (uUseFloat < 0.5) dS *= 18.0;
    float dz = depth - dS;
    if (dz > 0.14 && dz < 3.5) {
      shadowOcc += (1.0 - float(si) * 0.16) * smoothstep(0.14, 0.65, dz);
    }
  }
  float castShadow = mix(1.0, 0.26, clamp(shadowOcc * 0.42, 0.0, 1.0));

  // Local multi-tap depth cavity ambient occlusion darkens deep inner petal folds accurately
  float minNeigh = min(min(dL, dR), min(dD, dU));
  float cavityDz = max(0.0, depth - minNeigh);
  float cavityAO = mix(1.0, 0.34, clamp(cavityDz * 0.72, 0.0, 1.0));
  float depthShade = clamp(castShadow * cavityAO, 0.18, 1.0);

  // Reflect real shadow & cavity contrast in BOTH brightness AND chosen ASCII symbol!
  float litLvl = clamp(lvl * mix(0.45, 1.06, depthShade), 0.0, 1.0);

  float famSum = max(1e-4, fam.x + fam.y + fam.z + fam.w);
  float wBody = fam.x / famSum;
  float wGrain = fam.y / famSum;
  float wDot = fam.z / famSum;
  float wRim = fam.w / famSum;

  float tick = floor(uTime * 9.0);
  float r = hash21(cellCoord + tick * 0.13);
  float rSlow = hash21(cellCoord + floor(uTime * 1.8) * 1.7);

  int gIdx = 0;

  if (youth > 0.48 && r > 0.68) {
    // Crisp energetic flicker while petals unfurl or notes resonate
    int sIdx = int(floor(r * float(uSparkleLen)));
    gIdx = uSparkleRamp[clamp(sIdx, 0, uSparkleLen - 1)];
  } else if (wDot > 0.44) {
    int dIdx = int(clamp(litLvl * float(uDotLen - 1) + 0.35, 0.0, float(uDotLen - 1)));
    gIdx = uDotRamp[dIdx];
  } else if (wRim > 0.54 && lvl > 0.22) {
    // Crisp bright lip accent on rolled rose edges & overlapping petal rims
    int rmIdx = int(clamp(litLvl * float(uRimLen - 1) + 0.45, 0.0, float(uRimLen - 1)));
    gIdx = uRimRamp[rmIdx];
  } else if (isSilhouette && lvl > 0.12) {
    // Sketch crisp directional contour strokes (/, \, |, -) along overlapping petal ridges
    float eAng = atan(-gx, gy);
    gIdx = pickStroke(eAng);
  } else if (wGrain > 0.48) {
    float ang = 0.5 * atan(grain.y, grain.x);
    if (litLvl > 0.66 && abs(ang) < 0.25) {
      gIdx = uStrokeHBold;
    } else if (rSlow > 0.9 && abs(ang) < 0.35) {
      gIdx = uStrokeTilde;
    } else {
      gIdx = pickStroke(ang);
    }
  } else {
    // Petal body strictly mapped across ordered command-line ASCII symbols
    float jitter = (rSlow > 0.96 ? (r - 0.5) * 0.1 : 0.0);
    int bIdx = int(clamp((litLvl + jitter) * float(uBodyLen - 1), 0.0, float(uBodyLen - 1)));
    gIdx = uBodyRamp[bIdx];
    if (litLvl > 0.88 && r > 0.97) {
      gIdx = uSparkleRamp[int(mod(r * 13.0, float(uSparkleLen)))];
    }
  }

  float sdf = sampleAtlas(gIdx, localUv);
  float aa = max(0.036, fwidth(sdf) * 0.65);
  float mask = smoothstep(0.42 - aa, 0.42 + aa, sdf);

  // Perceptual saturation boost preserves electric jewel-toned botanical hues
  vec3 tint = field.rgb / max(1e-4, lum);
  float tLum = dot(tint, vec3(0.299, 0.587, 0.114));
  tint = max(vec3(0.0), mix(vec3(tLum), tint, 1.44));

  // Shift deep cast shadows subtly cooler for painterly 3D depth separation
  vec3 coolTint = tint * vec3(0.76, 0.66, 1.12);
  tint = mix(coolTint, tint, smoothstep(0.18, 0.92, depthShade));

  float edgeBoost = (wRim > 0.54 || isSilhouette) ? 0.38 : 0.0;
  vec3 inkColor = tint * (0.28 + 1.88 * pow(litLvl, 1.04) + edgeBoost + youth * 0.65) * mix(0.46, 1.08, depthShade);
  if (uIsLight > 0.5) {
    inkColor = tint * (0.24 + 0.92 * litLvl) * mix(0.55, 1.0, depthShade);
  }

  fragColor = vec4(inkColor * mask, mask);
}`;

const DOWN_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
out vec4 fragColor;
void main() {
  vec3 sum = texture(uTex, vUv).rgb * 4.0;
  sum += texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  sum += texture(uTex, vUv + uTexel * vec2( 1.0, -1.0)).rgb;
  sum += texture(uTex, vUv + uTexel * vec2(-1.0,  1.0)).rgb;
  sum += texture(uTex, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
  fragColor = vec4(sum * 0.125, 1.0);
}`;

const UP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
out vec4 fragColor;
void main() {
  vec3 sum = vec3(0.0);
  sum += texture(uTex, vUv + uTexel * vec2(-2.0,  0.0)).rgb;
  sum += texture(uTex, vUv + uTexel * vec2( 2.0,  0.0)).rgb;
  sum += texture(uTex, vUv + uTexel * vec2( 0.0, -2.0)).rgb;
  sum += texture(uTex, vUv + uTexel * vec2( 0.0,  2.0)).rgb;
  sum += texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb * 2.0;
  sum += texture(uTex, vUv + uTexel * vec2( 1.0, -1.0)).rgb * 2.0;
  sum += texture(uTex, vUv + uTexel * vec2(-1.0,  1.0)).rgb * 2.0;
  sum += texture(uTex, vUv + uTexel * vec2( 1.0,  1.0)).rgb * 2.0;
  fragColor = vec4(sum / 12.0, 1.0);
}`;

const COMP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;

uniform sampler2D uGlyphTex;
uniform sampler2D uBloomTex;
uniform vec3 uBg;
uniform float uIsLight;
uniform float uTime;

out vec4 fragColor;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float ditherHash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec2 centered = vUv - 0.5;
  float dist = length(centered);

  vec4 g = texture(uGlyphTex, vUv);

  // Subtle chromatic-aberrated bloom halo around glowing command-line symbols
  vec2 ca = centered * 0.0065 * (0.4 + dist);
  vec3 bloom = vec3(
    texture(uBloomTex, vUv + ca).r,
    texture(uBloomTex, vUv).g,
    texture(uBloomTex, vUv - ca).b
  );

  vec3 col;
  if (uIsLight > 0.5) {
    // Crisp dark archival ink on warm paper
    vec3 paper = uBg * (1.0 - dist * 0.16);
    float inkAmt = clamp(g.a * 1.15, 0.0, 1.0);
    col = mix(paper, clamp(g.rgb * 0.92, 0.0, 1.0), inkAmt);
  } else {
    // Deep velvet terminal void + crisp hue-preserving filmic color grade
    vec3 voidBg = uBg + vec3(0.001, 0.002, 0.006) * (1.0 - smoothstep(0.0, 0.88, dist));
    vec3 hdr = voidBg + g.rgb * 1.44 + bloom * 0.44;

    // Hue-preserving tone curve prevents saturated crimson/violet/gold from bleaching white!
    vec3 stdAces = aces(hdr * 1.12);
    float peak = max(hdr.r, max(hdr.g, hdr.b));
    float mappedPeak = (peak * (2.51 * peak + 0.03)) / (peak * (2.43 * peak + 0.59) + 0.14);
    vec3 huePreserved = hdr * (mappedPeak / max(1e-4, peak));
    col = mix(stdAces, huePreserved, 0.62);

    // Rich botanical vibrance + subtle S-curve punch for crisp shadows & vivid glows
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    float satBoost = 1.24 * (1.0 - 0.3 * l);
    col = max(vec3(0.0), mix(vec3(l), col, 1.0 + satBoost * 0.32));
    col = pow(clamp(col, 0.0, 1.0), vec3(1.06));

    // Faint warm-highlight / cool-shadow terminal grade
    col += mix(vec3(-0.005, 0.001, 0.011), vec3(0.010, 0.002, -0.003), l) * (0.4 + 0.6 * l);
    // Soft vignette framing specimen
    col *= 1.0 - smoothstep(0.46, 1.08, dist) * 0.52;
    // Whisper-subtle CRT scanline texture
    float scan = 0.975 + 0.025 * sin(gl_FragCoord.y * 1.65);
    col *= scan;
  }

  // Linear -> sRGB + faint film dither
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  col += (ditherHash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.006;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error('Shader allocation failed');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s) || 'Unknown shader compile error';
    gl.deleteShader(s);
    throw new Error(log);
  }
  return s;
}

function linkProgram(
  gl: WebGL2RenderingContext,
  vsSrc: string,
  fsSrc: string,
  attribs?: Array<[number, string]>
): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  if (!p) throw new Error('Program allocation failed');
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  if (attribs) {
    for (const [loc, name] of attribs) {
      gl.bindAttribLocation(p, loc, name);
    }
  }
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p) || 'Unknown program link error';
    gl.deleteProgram(p);
    throw new Error(log);
  }
  return p;
}

const SHARED_ATTRIBS: Array<[number, string]> = [
  [0, 'aPos'],
  [1, 'aSize'],
  [2, 'aColor'],
  [3, 'aFam'],
  [4, 'aGrain'],
  [5, 'aYouth'],
];

export class WebGLAsciiRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private useFloat = false;
  private options: RendererOptions;
  private atlas: GlyphAtlas;
  private atlasTex: WebGLTexture | null = null;

  private depthProg: WebGLProgram | null = null;
  private ptProg: WebGLProgram | null = null;
  private cellProg: WebGLProgram | null = null;
  private glyphProg: WebGLProgram | null = null;
  private downProg: WebGLProgram | null = null;
  private upProg: WebGLProgram | null = null;
  private compProg: WebGLProgram | null = null;

  private pointVao: WebGLVertexArrayObject | null = null;
  private quadVao: WebGLVertexArrayObject | null = null;
  private posBuf: WebGLBuffer | null = null;
  private sizeBuf: WebGLBuffer | null = null;
  private colorBuf: WebGLBuffer | null = null;
  private famBuf: WebGLBuffer | null = null;
  private grainBuf: WebGLBuffer | null = null;
  private youthBuf: WebGLBuffer | null = null;

  private depthFbo: FBO | null = null;
  private mrtFbo: MRTFBO | null = null;
  private cellDepthFbo: FBO | null = null;
  private glyphFbo: FBO | null = null;
  private downFbos: FBO[] = [];
  private upFbos: FBO[] = [];

  private width = 1;
  private height = 1;
  private gridCols = 96;
  private gridRows = 64;
  private pointCount = 0;

  // Fallback 2D context if WebGL2 fails
  private ctx2d: CanvasRenderingContext2D | null = null;
  private fallbackMode = false;

  constructor(canvas: HTMLCanvasElement, options: RendererOptions) {
    this.canvas = canvas;
    this.options = options;
    this.atlas = buildGlyphAtlas(options.symbolSet);

    try {
      const gl = canvas.getContext('webgl2', {
        antialias: false,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      if (!gl) throw new Error('WebGL2 unavailable');
      this.gl = gl;

      // Enable half-float FBO rendering + blending when supported
      const extFloat = gl.getExtension('EXT_color_buffer_float');
      const extHalf = gl.getExtension('EXT_color_buffer_half_float');
      this.useFloat = Boolean(extFloat || extHalf);

      this.initPrograms();
      this.initAtlasTexture();
      this.initGeometryBuffers();
      this.uploadGlyphRampUniforms();
    } catch {
      this.gl = null;
      this.fallbackMode = true;
      this.ctx2d = canvas.getContext('2d');
    }
  }

  isFallback(): boolean {
    return this.fallbackMode;
  }

  private initPrograms(): void {
    const gl = this.gl!;
    this.depthProg = linkProgram(gl, DEPTH_VERT, DEPTH_FRAG, SHARED_ATTRIBS);
    this.ptProg = linkProgram(gl, POINT_VERT, POINT_FRAG, SHARED_ATTRIBS);
    this.cellProg = linkProgram(gl, FULLSCREEN_VERT, CELL_DEPTH_FRAG);
    this.glyphProg = linkProgram(gl, FULLSCREEN_VERT, GLYPH_FRAG);
    this.downProg = linkProgram(gl, FULLSCREEN_VERT, DOWN_FRAG);
    this.upProg = linkProgram(gl, FULLSCREEN_VERT, UP_FRAG);
    this.compProg = linkProgram(gl, FULLSCREEN_VERT, COMP_FRAG);
  }

  private initAtlasTexture(): void {
    const gl = this.gl!;
    if (this.atlasTex) gl.deleteTexture(this.atlasTex);
    const tex = gl.createTexture();
    if (!tex) throw new Error('Atlas texture allocation failed');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      this.atlas.width,
      this.atlas.height,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      this.atlas.data
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.atlasTex = tex;
  }

  private uploadGlyphRampUniforms(): void {
    const gl = this.gl!;
    const p = this.glyphProg!;
    gl.useProgram(p);
    gl.uniform2f(gl.getUniformLocation(p, 'uAtlasGrid'), this.atlas.cols, this.atlas.rows);

    const setIntArr = (name: string, maxLen: number, arr: number[]) => {
      const padded = new Int32Array(maxLen);
      for (let i = 0; i < Math.min(maxLen, arr.length); i++) padded[i] = arr[i];
      gl.uniform1i(gl.getUniformLocation(p, `${name}Len`), Math.min(maxLen, arr.length));
      gl.uniform1iv(gl.getUniformLocation(p, name), padded);
    };

    setIntArr('uBodyRamp', 24, this.atlas.bodyRamp);
    setIntArr('uDotRamp', 8, this.atlas.dotRamp);
    setIntArr('uRimRamp', 10, this.atlas.rimRamp);
    setIntArr('uSparkleRamp', 8, this.atlas.sparkleRamp);

    const st = this.atlas.strokeIndices;
    gl.uniform1i(gl.getUniformLocation(p, 'uStrokeHThin'), st.hThin);
    gl.uniform1i(gl.getUniformLocation(p, 'uStrokeHBold'), st.hBold);
    gl.uniform1i(gl.getUniformLocation(p, 'uStrokeDiagUp'), st.diagUp);
    gl.uniform1i(gl.getUniformLocation(p, 'uStrokeVert'), st.vert);
    gl.uniform1i(gl.getUniformLocation(p, 'uStrokeDiagDown'), st.diagDown);
    gl.uniform1i(gl.getUniformLocation(p, 'uStrokeTilde'), st.tilde);
    gl.uniform1i(gl.getUniformLocation(p, 'uStrokeUnder'), st.under);
  }

  private initGeometryBuffers(): void {
    const gl = this.gl!;
    this.quadVao = gl.createVertexArray();
    this.pointVao = gl.createVertexArray();
    this.posBuf = gl.createBuffer();
    this.sizeBuf = gl.createBuffer();
    this.colorBuf = gl.createBuffer();
    this.famBuf = gl.createBuffer();
    this.grainBuf = gl.createBuffer();
    this.youthBuf = gl.createBuffer();

    gl.bindVertexArray(this.pointVao);

    const bindAttr = (loc: number, buf: WebGLBuffer | null, comps: number) => {
      if (!buf) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, comps, gl.FLOAT, false, 0, 0);
    };

    bindAttr(0, this.posBuf, 3);
    bindAttr(1, this.sizeBuf, 1);
    bindAttr(2, this.colorBuf, 4);
    bindAttr(3, this.famBuf, 4);
    bindAttr(4, this.grainBuf, 3);
    bindAttr(5, this.youthBuf, 1);

    gl.bindVertexArray(null);
  }

  private makeTex(w: number, h: number, filter: number): WebGLTexture {
    const gl = this.gl!;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (this.useFloat) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  private makeFBO(w: number, h: number, filter: number): FBO {
    const gl = this.gl!;
    const tex = this.makeTex(w, h, filter);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, tex, w, h };
  }

  private deleteFBO(fbo: FBO | null): void {
    if (!fbo || !this.gl) return;
    this.gl.deleteFramebuffer(fbo.fb);
    this.gl.deleteTexture(fbo.tex);
  }

  private rebuildTargets(): void {
    if (!this.gl) return;
    const gl = this.gl;

    this.deleteFBO(this.depthFbo);
    if (this.mrtFbo) {
      gl.deleteFramebuffer(this.mrtFbo.fb);
      gl.deleteTexture(this.mrtFbo.fieldTex);
      gl.deleteTexture(this.mrtFbo.famTex);
      gl.deleteTexture(this.mrtFbo.grainTex);
    }
    this.deleteFBO(this.cellDepthFbo);
    this.deleteFBO(this.glyphFbo);
    this.downFbos.forEach((f) => this.deleteFBO(f));
    this.upFbos.forEach((f) => this.deleteFBO(f));
    this.downFbos = [];
    this.upFbos = [];

    const w = this.width;
    const h = this.height;
    const filter = this.useFloat ? gl.LINEAR : gl.LINEAR;

    // Offscreen splat & depth resolution (slightly lower than full DPR for silky perf)
    const splatScale = Math.min(1.0, 1280 / Math.max(w, h));
    const sw = Math.max(64, Math.round(w * splatScale));
    const sh = Math.max(64, Math.round(h * splatScale));

    this.depthFbo = this.makeFBO(sw, sh, gl.NEAREST);

    const fieldTex = this.makeTex(sw, sh, filter);
    const famTex = this.makeTex(sw, sh, filter);
    const grainTex = this.makeTex(sw, sh, filter);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fieldTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, famTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, grainTex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.mrtFbo = { fb, fieldTex, famTex, grainTex, w: sw, h: sh };

    this.computeGrid();
    this.cellDepthFbo = this.makeFBO(this.gridCols, this.gridRows, gl.NEAREST);
    this.glyphFbo = this.makeFBO(w, h, gl.LINEAR);

    // 5-level Kawase bloom pyramid
    let bw = Math.max(8, w >> 1);
    let bh = Math.max(8, h >> 1);
    for (let i = 0; i < 5; i++) {
      this.downFbos.push(this.makeFBO(bw, bh, gl.LINEAR));
      this.upFbos.push(this.makeFBO(bw, bh, gl.LINEAR));
      bw = Math.max(4, bw >> 1);
      bh = Math.max(4, bh >> 1);
    }
  }

  private computeGrid(): void {
    const baseRows =
      this.options.density === 'low' ? 88 : this.options.density === 'high' ? 148 : 120;
    const aspect = this.width / Math.max(1, this.height);
    const isPortrait = aspect < 0.78;
    const targetRows = isPortrait ? Math.round(baseRows * 0.88) : baseRows;
    // Monospace character height : width ratio (~1.52) so cells read like crisp CLI text
    this.gridRows = targetRows;
    this.gridCols = Math.max(isPortrait ? 58 : 54, Math.round(targetRows * aspect * 1.52));
  }

  setOptions(next: Partial<RendererOptions>): void {
    const symbolChanged = next.symbolSet && next.symbolSet !== this.options.symbolSet;
    const densityChanged = next.density && next.density !== this.options.density;
    this.options = { ...this.options, ...next };
    if (this.gl) {
      if (symbolChanged) {
        this.atlas = buildGlyphAtlas(this.options.symbolSet);
        this.initAtlasTexture();
        this.uploadGlyphRampUniforms();
      }
      if (densityChanged) {
        this.computeGrid();
        this.deleteFBO(this.cellDepthFbo);
        this.cellDepthFbo = this.makeFBO(this.gridCols, this.gridRows, this.gl.NEAREST);
      }
    }
  }

  resize(cssWidth: number, cssHeight: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.floor(cssWidth * dpr));
    const h = Math.max(2, Math.floor(cssHeight * dpr));
    if (w === this.width && h === this.height && this.depthFbo) return;
    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;
    if (this.gl) {
      this.rebuildTargets();
    }
  }

  uploadFlower(flower: Flower3DData): void {
    this.pointCount = flower.count;
    if (!this.gl) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, flower.pos, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sizeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, flower.size, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.colorBuf);
    gl.bufferData(gl.ARRAY_BUFFER, flower.color, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.famBuf);
    gl.bufferData(gl.ARRAY_BUFFER, flower.fam, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.grainBuf);
    gl.bufferData(gl.ARRAY_BUFFER, flower.grain, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.youthBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(flower.count), gl.DYNAMIC_DRAW);
  }

  render(
    viewProj: Float32Array,
    animPos: Float32Array,
    animYouth: Float32Array,
    flower: Flower3DData,
    time: number
  ): void {
    if (this.fallbackMode || !this.gl) {
      this.renderFallback2D(viewProj, animPos, animYouth, flower);
      return;
    }

    const gl = this.gl;
    if (!this.depthFbo || !this.mrtFbo || !this.cellDepthFbo || !this.glyphFbo) return;

    // Stream animated vertex positions & ripple/growth glow flash
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, animPos);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.youthBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, animYouth);

    const sw = this.mrtFbo.w;
    const sh = this.mrtFbo.h;
    const pointScale = 0.066;
    const useFloatF = this.useFloat ? 1.0 : 0.0;

    gl.bindVertexArray(this.pointVao);
    gl.disable(gl.DEPTH_TEST);

    // -------------------------------------------------------------
    // Pass 1: MIN-blended front-most depth buffer
    // -------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.depthFbo.fb);
    gl.viewport(0, 0, sw, sh);
    gl.clearColor(this.useFloat ? 18.0 : 1.0, this.useFloat ? 18.0 : 1.0, this.useFloat ? 18.0 : 1.0, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MIN);
    gl.blendFunc(gl.ONE, gl.ONE);

    gl.useProgram(this.depthProg!);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.depthProg!, 'uVP'), false, viewProj);
    gl.uniform2f(gl.getUniformLocation(this.depthProg!, 'uViewport'), sw, sh);
    gl.uniform1f(gl.getUniformLocation(this.depthProg!, 'uPointScale'), pointScale);
    gl.uniform1f(gl.getUniformLocation(this.depthProg!, 'uUseFloat'), useFloatF);
    gl.uniform1f(gl.getUniformLocation(this.depthProg!, 'uMirror'), 0.0);
    gl.uniform1f(gl.getUniformLocation(this.depthProg!, 'uMirrorY'), flower.mirrorY);
    gl.drawArrays(gl.POINTS, 0, this.pointCount);

    // -------------------------------------------------------------
    // Pass 2: Additive MRT point splatting (depth-occluded)
    // -------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.mrtFbo.fb);
    gl.viewport(0, 0, sw, sh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);

    gl.useProgram(this.ptProg!);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.ptProg!, 'uVP'), false, viewProj);
    gl.uniform2f(gl.getUniformLocation(this.ptProg!, 'uViewport'), sw, sh);
    gl.uniform1f(gl.getUniformLocation(this.ptProg!, 'uPointScale'), pointScale);
    gl.uniform1f(gl.getUniformLocation(this.ptProg!, 'uUseFloat'), useFloatF);
    gl.uniform1f(gl.getUniformLocation(this.ptProg!, 'uDepthK'), 3.4);
    gl.uniform1f(gl.getUniformLocation(this.ptProg!, 'uTime'), time);
    gl.uniform1f(gl.getUniformLocation(this.ptProg!, 'uMirrorY'), flower.mirrorY);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.depthFbo.tex);
    gl.uniform1i(gl.getUniformLocation(this.ptProg!, 'uDepthTex'), 0);

    // Optional rippled water mirror pass (Lotus)
    if (flower.hasWaterMirror) {
      gl.uniform1f(gl.getUniformLocation(this.ptProg!, 'uMirror'), 1.0);
      gl.drawArrays(gl.POINTS, 0, this.pointCount);
    }
    gl.uniform1f(gl.getUniformLocation(this.ptProg!, 'uMirror'), 0.0);
    gl.drawArrays(gl.POINTS, 0, this.pointCount);

    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.quadVao);

    // -------------------------------------------------------------
    // Pass 3: Downsample depth into discrete text cell grid
    // -------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.cellDepthFbo.fb);
    gl.viewport(0, 0, this.gridCols, this.gridRows);
    gl.useProgram(this.cellProg!);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.depthFbo.tex);
    gl.uniform1i(gl.getUniformLocation(this.cellProg!, 'uDepthTex'), 0);
    gl.uniform2f(gl.getUniformLocation(this.cellProg!, 'uGrid'), this.gridCols, this.gridRows);
    gl.uniform1f(gl.getUniformLocation(this.cellProg!, 'uUseFloat'), useFloatF);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // -------------------------------------------------------------
    // Pass 4: Pure command-line ASCII symbol grid shader
    // -------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.glyphFbo.fb);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.glyphProg!);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.mrtFbo.fieldTex);
    gl.uniform1i(gl.getUniformLocation(this.glyphProg!, 'uFieldTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.mrtFbo.famTex);
    gl.uniform1i(gl.getUniformLocation(this.glyphProg!, 'uFamTex'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.mrtFbo.grainTex);
    gl.uniform1i(gl.getUniformLocation(this.glyphProg!, 'uGrainTex'), 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.cellDepthFbo.tex);
    gl.uniform1i(gl.getUniformLocation(this.glyphProg!, 'uCellDepthTex'), 3);

    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.uniform1i(gl.getUniformLocation(this.glyphProg!, 'uAtlasTex'), 4);

    gl.uniform2f(gl.getUniformLocation(this.glyphProg!, 'uGrid'), this.gridCols, this.gridRows);
    gl.uniform1f(gl.getUniformLocation(this.glyphProg!, 'uTime'), time);
    gl.uniform1f(gl.getUniformLocation(this.glyphProg!, 'uUseFloat'), useFloatF);
    gl.uniform1f(gl.getUniformLocation(this.glyphProg!, 'uIsLight'), this.options.isLight ? 1.0 : 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // -------------------------------------------------------------
    // Pass 5: 5-level dual-filter Kawase bloom pyramid
    // -------------------------------------------------------------
    if (!this.options.isLight) {
      let srcTex = this.glyphFbo.tex;
      let srcW = this.width;
      let srcH = this.height;

      gl.useProgram(this.downProg!);
      for (let i = 0; i < this.downFbos.length; i++) {
        const dst = this.downFbos[i];
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
        gl.viewport(0, 0, dst.w, dst.h);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, srcTex);
        gl.uniform1i(gl.getUniformLocation(this.downProg!, 'uTex'), 0);
        gl.uniform2f(gl.getUniformLocation(this.downProg!, 'uTexel'), 1 / srcW, 1 / srcH);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        srcTex = dst.tex;
        srcW = dst.w;
        srcH = dst.h;
      }

      gl.useProgram(this.upProg!);
      for (let i = this.upFbos.length - 1; i >= 0; i--) {
        const dst = this.upFbos[i];
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
        gl.viewport(0, 0, dst.w, dst.h);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, srcTex);
        gl.uniform1i(gl.getUniformLocation(this.upProg!, 'uTex'), 0);
        gl.uniform2f(gl.getUniformLocation(this.upProg!, 'uTexel'), 1 / srcW, 1 / srcH);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        srcTex = dst.tex;
        srcW = dst.w;
        srcH = dst.h;
      }
    }

    // -------------------------------------------------------------
    // Pass 6: Composite (chromatic halo + ACES + vignette + dither)
    // -------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.compProg!);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.glyphFbo.tex);
    gl.uniform1i(gl.getUniformLocation(this.compProg!, 'uGlyphTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.upFbos[0].tex);
    gl.uniform1i(gl.getUniformLocation(this.compProg!, 'uBloomTex'), 1);

    const [br, bg, bb] = this.options.bg;
    gl.uniform3f(gl.getUniformLocation(this.compProg!, 'uBg'), br, bg, bb);
    gl.uniform1f(gl.getUniformLocation(this.compProg!, 'uIsLight'), this.options.isLight ? 1.0 : 0.0);
    gl.uniform1f(gl.getUniformLocation(this.compProg!, 'uTime'), time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
  }

  /**
   * Pure 2D canvas ASCII symbol fallback in case WebGL2 is unavailable.
   */
  private renderFallback2D(
    vp: Float32Array,
    animPos: Float32Array,
    animYouth: Float32Array,
    flower: Flower3DData
  ): void {
    const ctx = this.ctx2d;
    if (!ctx) return;
    const w = this.width;
    const h = this.height;
    const [br, bg, bb] = this.options.bg;
    ctx.fillStyle = `rgb(${Math.round(Math.pow(br, 1 / 2.2) * 255)}, ${Math.round(
      Math.pow(bg, 1 / 2.2) * 255
    )}, ${Math.round(Math.pow(bb, 1 / 2.2) * 255)})`;
    ctx.fillRect(0, 0, w, h);

    const ramp = ['.', ':', '-', '~', '+', '=', '^', '!', '*', '/', '(', '%', '&', '$', '#', '@'];
    ctx.font = `600 ${Math.max(9, Math.round(h / 72))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const step = Math.max(1, Math.floor(flower.count / 2400));
    for (let i = 0; i < flower.count; i += step) {
      const x = animPos[i * 3];
      const y = animPos[i * 3 + 1];
      const z = animPos[i * 3 + 2];
      if (y < -50) continue;
      const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
      const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
      const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      if (cw <= 0.1) continue;
      const sx = (cx / cw * 0.5 + 0.5) * w;
      const sy = (0.5 - cy / cw * 0.5) * h;
      const r = Math.min(1, Math.pow(flower.color[i * 4] * (1 + animYouth[i]), 1 / 2.2));
      const g = Math.min(1, Math.pow(flower.color[i * 4 + 1] * (1 + animYouth[i]), 1 / 2.2));
      const b = Math.min(1, Math.pow(flower.color[i * 4 + 2] * (1 + animYouth[i]), 1 / 2.2));
      const lum = r * 0.3 + g * 0.59 + b * 0.11;
      const ch = ramp[Math.max(0, Math.min(ramp.length - 1, Math.floor(lum * ramp.length)))];
      ctx.fillStyle = `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},0.92)`;
      ctx.fillText(ch, sx, sy);
    }
  }

  dispose(): void {
    const gl = this.gl;
    if (!gl) return;
    this.deleteFBO(this.depthFbo);
    if (this.mrtFbo) {
      gl.deleteFramebuffer(this.mrtFbo.fb);
      gl.deleteTexture(this.mrtFbo.fieldTex);
      gl.deleteTexture(this.mrtFbo.famTex);
      gl.deleteTexture(this.mrtFbo.grainTex);
    }
    this.deleteFBO(this.cellDepthFbo);
    this.deleteFBO(this.glyphFbo);
    this.downFbos.forEach((f) => this.deleteFBO(f));
    this.upFbos.forEach((f) => this.deleteFBO(f));
    if (this.atlasTex) gl.deleteTexture(this.atlasTex);
    [this.posBuf, this.sizeBuf, this.colorBuf, this.famBuf, this.grainBuf, this.youthBuf].forEach((b) => {
      if (b) gl.deleteBuffer(b);
    });
    if (this.pointVao) gl.deleteVertexArray(this.pointVao);
    if (this.quadVao) gl.deleteVertexArray(this.quadVao);
    [this.depthProg, this.ptProg, this.cellProg, this.glyphProg, this.downProg, this.upProg, this.compProg].forEach(
      (p) => {
        if (p) gl.deleteProgram(p);
      }
    );
    this.gl = null;
  }
}
