/**
 * True 3D parametric botanical point-cloud generator for 8 flower species.
 *
 * Every vertex carries:
 *  - base 3D position (x, y, z)
 *  - point size multiplier
 *  - linear RGB color + alpha
 *  - 4-channel surface family weights (body, grain/stroke, dot, rim)
 *  - birth time [0..1] for organic growth animation (seed -> stem -> leaf -> bloom)
 *  - 3D grain tangent vector (for directional ASCII strokes: /, \, |, -)
 *  - physics part index + longitudinal factor t [0..1]
 */

import { SeededRNG } from './rng';
import type { PaletteId, SpeciesId } from './species';

export interface PaletteLinear {
  bg: [number, number, number];
  isLight: boolean;
  petals: Array<[number, number, number]>; // core -> mid -> outer -> edge -> tip
  center: [number, number, number];
  centerAlt: [number, number, number];
  stem: [number, number, number];
  leaf: [number, number, number];
  accent: [number, number, number];
}

function hexToLinear(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const srgb = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  return [
    Math.pow(srgb[0], 2.2),
    Math.pow(srgb[1], 2.2),
    Math.pow(srgb[2], 2.2),
  ];
}

/**
 * Rich, luminous linear palettes specifically calibrated for glowing
 * command-line ASCII symbol shading on a deep dark void (or warm paper).
 */
export function getLinearPalette(id: PaletteId): PaletteLinear {
  switch (id) {
    case 'vermilion':
      return {
        bg: [0.002, 0.001, 0.003],
        isLight: false,
        petals: [
          hexToLinear('#3d0518'),
          hexToLinear('#b50d34'),
          hexToLinear('#f52855'),
          hexToLinear('#ff6c90'),
          hexToLinear('#ffcedb'),
        ],
        center: hexToLinear('#ffc838'),
        centerAlt: hexToLinear('#ff6b26'),
        stem: hexToLinear('#1f9c60'),
        leaf: hexToLinear('#167a4e'),
        accent: hexToLinear('#ff5280'),
      };
    case 'jade':
      return {
        bg: [0.001, 0.004, 0.006],
        isLight: false,
        petals: [
          hexToLinear('#063338'),
          hexToLinear('#0e8a84'),
          hexToLinear('#1cdcc8'),
          hexToLinear('#7efce8'),
          hexToLinear('#d8fff8'),
        ],
        center: hexToLinear('#ffd24a'),
        centerAlt: hexToLinear('#ff7b3a'),
        stem: hexToLinear('#18a876'),
        leaf: hexToLinear('#107358'),
        accent: hexToLinear('#36f0d8'),
      };
    case 'twilight':
      return {
        bg: [0.003, 0.002, 0.008],
        isLight: false,
        petals: [
          hexToLinear('#240e5c'),
          hexToLinear('#6226d4'),
          hexToLinear('#a846ff'),
          hexToLinear('#e08cff'),
          hexToLinear('#f8dcff'),
        ],
        center: hexToLinear('#ffd042'),
        centerAlt: hexToLinear('#26f0e4'),
        stem: hexToLinear('#1e8e84'),
        leaf: hexToLinear('#145d5e'),
        accent: hexToLinear('#c66bff'),
      };
    case 'ochre':
      return {
        bg: [0.004, 0.002, 0.001],
        isLight: false,
        petals: [
          hexToLinear('#6e2404'),
          hexToLinear('#d95e0a'),
          hexToLinear('#ffa214'),
          hexToLinear('#ffd948'),
          hexToLinear('#fff4b8'),
        ],
        center: hexToLinear('#381408'),
        centerAlt: hexToLinear('#d46016'),
        stem: hexToLinear('#3b9e32'),
        leaf: hexToLinear('#246e24'),
        accent: hexToLinear('#ffbb2c'),
      };
    case 'obsidian':
      return {
        bg: [0.002, 0.003, 0.006],
        isLight: false,
        petals: [
          hexToLinear('#283148'),
          hexToLinear('#5f78a8'),
          hexToLinear('#a4c2f0'),
          hexToLinear('#dceaff'),
          hexToLinear('#ffffff'),
        ],
        center: hexToLinear('#ffd56b'),
        centerAlt: hexToLinear('#6692d4'),
        stem: hexToLinear('#42947e'),
        leaf: hexToLinear('#286458'),
        accent: hexToLinear('#9ec4ff'),
      };
    case 'parchment':
      // Classic bright CRT phosphor / ivory chalk mode — warm archival ink on light paper
      return {
        bg: [0.91, 0.88, 0.81],
        isLight: true,
        petals: [
          hexToLinear('#2a1816'),
          hexToLinear('#6b222c'),
          hexToLinear('#9e343e'),
          hexToLinear('#5c2426'),
          hexToLinear('#181412'),
        ],
        center: hexToLinear('#8c4f10'),
        centerAlt: hexToLinear('#3e2612'),
        stem: hexToLinear('#1e4a32'),
        leaf: hexToLinear('#2c6142'),
        accent: hexToLinear('#8f2432'),
      };
  }
}

export interface PhysicsPart {
  id: number;
  kind: 'stem' | 'leaf' | 'petal' | 'stamen' | 'corona';
  anchor: [number, number, number];
  tip: [number, number, number];
  noteIndex: number;
  stiffness: number;
  damping: number;
}

export interface Flower3DData {
  species: SpeciesId;
  seed: number;
  count: number;
  pos: Float32Array; // 3 * count
  size: Float32Array; // count
  color: Float32Array; // 4 * count (linear rgb + alpha)
  fam: Float32Array; // 4 * count (body, grain, dot, rim)
  birth: Float32Array; // count [0..1]
  grain: Float32Array; // 3 * count
  partIdx: Float32Array; // count
  partT: Float32Array; // count
  parts: PhysicsPart[];
  headCenter: [number, number, number];
  headRadius: number;
  hasWaterMirror: boolean;
  mirrorY: number;
  camHome: { yaw: number; pitch: number; dist: number; centerY: number };
  stemCount: number;
  petalCount: number;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function vAdd(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
function vSub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
function vScale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}
function vCross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
function vNorm(a: Vec3): Vec3 {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

function evalCubicBezier(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const u = 1 - t;
  const u2 = u * u;
  const t2 = t * t;
  const a = u2 * u;
  const b = 3 * u2 * t;
  const c = 3 * u * t2;
  const d = t2 * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    z: a * p0.z + b * p1.z + c * p2.z + d * p3.z,
  };
}

function evalCubicBezierTan(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const u = 1 - t;
  return vNorm({
    x: 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
    y: 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
    z: 3 * u * u * (p1.z - p0.z) + 6 * u * t * (p2.z - p1.z) + 3 * t * t * (p3.z - p2.z),
  });
}

function sampleRamp(ramp: Array<[number, number, number]>, t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t)) * (ramp.length - 1);
  const i = Math.min(ramp.length - 2, Math.floor(x));
  const f = x - i;
  const a = ramp[i];
  const b = ramp[i + 1];
  return [
    a[0] + (b[0] - a[0]) * f,
    a[1] + (b[1] - a[1]) * f,
    a[2] + (b[2] - a[2]) * f,
  ];
}

function mulRgb(c: [number, number, number], k: number): [number, number, number] {
  return [c[0] * k, c[1] * k, c[2] * k];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function basisFromUp(dir: Vec3, yawHint = 0): { fwd: Vec3; right: Vec3; up: Vec3 } {
  const fwd = vNorm(dir);
  const ref: Vec3 = Math.abs(fwd.y) > 0.92 ? { x: Math.cos(yawHint), y: 0, z: Math.sin(yawHint) } : { x: 0, y: 1, z: 0 };
  const right = vNorm(vCross(ref, fwd));
  const up = vNorm(vCross(fwd, right));
  return { fwd, right, up };
}

class PointBuilder {
  pos: number[] = [];
  size: number[] = [];
  color: number[] = [];
  fam: number[] = [];
  birth: number[] = [];
  grain: number[] = [];
  partIdx: number[] = [];
  partT: number[] = [];
  parts: PhysicsPart[] = [];
  stemCount = 0;
  petalCount = 0;

  addPart(part: Omit<PhysicsPart, 'id'>): number {
    const id = this.parts.length;
    this.parts.push({ ...part, id });
    if (part.kind === 'petal') this.petalCount++;
    if (part.kind === 'stem') this.stemCount++;
    return id;
  }

  push(
    x: number,
    y: number,
    z: number,
    size: number,
    rgb: [number, number, number],
    alpha: number,
    fam: [number, number, number, number],
    birth: number,
    gx: number,
    gy: number,
    gz: number,
    partId: number,
    partT: number
  ): void {
    this.pos.push(x, y, z);
    this.size.push(size);
    this.color.push(rgb[0], rgb[1], rgb[2], alpha);
    this.fam.push(fam[0], fam[1], fam[2], fam[3]);
    this.birth.push(birth);
    this.grain.push(gx, gy, gz);
    this.partIdx.push(partId);
    this.partT.push(partT);
  }

  addStem(
    p0: Vec3,
    p1: Vec3,
    p2: Vec3,
    p3: Vec3,
    rBase: number,
    rTip: number,
    rgb: [number, number, number],
    birth0: number,
    birth1: number,
    steps: number,
    partId: number
  ): void {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = evalCubicBezier(p0, p1, p2, p3, t);
      const tan = evalCubicBezierTan(p0, p1, p2, p3, t);
      const { right, up } = basisFromUp(tan);
      const rad = rBase + (rTip - rBase) * t;
      const ring = i % 2 === 0 ? 7 : 6;
      const birth = birth0 + (birth1 - birth0) * t;
      for (let j = 0; j < ring; j++) {
        const ang = (j / ring) * Math.PI * 2 + i * 0.41;
        const ox = Math.cos(ang);
        const oy = Math.sin(ang);
        const pos = vAdd(p, vAdd(vScale(right, ox * rad), vScale(up, oy * rad)));
        const shade = 0.62 + 0.55 * (0.5 + 0.5 * (ox * 0.65 + oy * 0.55));
        this.push(
          pos.x,
          pos.y,
          pos.z,
          0.92 + rad * 4.5,
          mulRgb(rgb, shade),
          0.88,
          [0.12, 0.96, 0.0, 0.14 * Math.max(0, ox * 0.7 + oy * 0.7)],
          birth,
          tan.x,
          tan.y,
          tan.z,
          partId,
          t
        );
      }
    }
  }

  addLeaf(
    origin: Vec3,
    yaw: number,
    pitch: number,
    length: number,
    width: number,
    droop: number,
    serration: number,
    rgb: [number, number, number],
    birth0: number,
    partId: number,
    rng: SeededRNG
  ): void {
    const uSteps = 18;
    const vSteps = 9;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);

    const dir: Vec3 = { x: cp * sy, y: sp, z: cp * cy };
    const side: Vec3 = { x: cy, y: 0, z: -sy };
    const up = vNorm(vCross(dir, side));

    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      const arch = Math.sin(u * Math.PI) * 0.12 - u * u * droop;
      const saw = serration > 0 ? 1 + serration * Math.sin(u * Math.PI * 12) : 1;
      const halfW = width * 0.5 * Math.pow(Math.sin(Math.pow(u, 0.78) * Math.PI), 0.85) * saw;
      for (let iv = -vSteps; iv <= vSteps; iv++) {
        const v = iv / vSteps;
        const av = Math.abs(v);
        if (av < 0.01 && iu % 2 === 1 && rng.chance(0.25)) continue;
        const vCup = Math.abs(v) * 0.08 * (1 - 0.3 * u);
        const along = u * length;
        const p = vAdd(
          origin,
          vAdd(vScale(dir, along), vAdd(vScale(side, v * halfW), vScale(up, arch + vCup)))
        );
        const isEdge = av > 0.84;
        const isVein = av < 0.1 || Math.abs((u * 6 - av * 1.9) % 1) < 0.08;
        const shade = 0.52 + 0.52 * u + (isVein ? 0.22 : 0) + (isEdge ? 0.32 : 0);
        const gx = dir.x + side.x * v * 0.55;
        const gy = dir.y + side.y * v * 0.55 - droop * u * 0.4;
        const gz = dir.z + side.z * v * 0.55;
        this.push(
          p.x,
          p.y,
          p.z,
          isEdge ? 0.86 : 0.96,
          mulRgb(rgb, shade),
          isEdge ? 0.95 : 0.76,
          [isVein ? 0.1 : 0.52, isVein || isEdge ? 0.88 : 0.5, 0.0, isEdge ? 0.58 : 0.0],
          birth0 + u * 0.22,
          gx,
          gy,
          gz,
          partId,
          u
        );
      }
    }
  }

  addPetal(params: {
    origin: Vec3;
    yaw: number;
    tilt: number; // angle from +Y axis (0 = straight up, PI/2 = horizontal)
    length: number;
    width: number;
    widthPow: number;
    round: number; // tip roundness (0.5 pointed, 1.8 broad rose)
    cup: number;
    curl: number;
    roll: number; // lip roll outward at tip
    ruffle: number;
    ruffleFreq: number;
    twist: number;
    notch: number;
    colorRamp: Array<[number, number, number]>;
    birth0: number;
    birthSpan: number;
    uSteps: number;
    vSteps: number;
    partId: number;
    rng: SeededRNG;
    speckle?: [number, number, number];
    veinBoost?: number;
  }): void {
    const {
      origin,
      yaw,
      tilt,
      length,
      width,
      widthPow,
      round,
      cup,
      curl,
      roll,
      ruffle,
      ruffleFreq,
      twist,
      notch,
      colorRamp,
      birth0,
      birthSpan,
      uSteps,
      vSteps,
      partId,
      rng,
      speckle,
      veinBoost = 0,
    } = params;

    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const radialOut: Vec3 = { x: sy, y: 0, z: cy };
    const tang: Vec3 = { x: cy, y: 0, z: -sy };
    const worldUp: Vec3 = { x: 0, y: 1, z: 0 };

    const st = Math.sin(tilt);
    const ct = Math.cos(tilt);
    const pDir: Vec3 = vAdd(vScale(radialOut, st), vScale(worldUp, ct));
    const pNorm: Vec3 = vSub(vScale(radialOut, -ct), vScale(worldUp, st));
    const lightDir: Vec3 = vNorm({ x: 0.42, y: 0.78, z: 0.48 });

    const rPhase = rng.range(0, Math.PI * 2);

    const evalSurf = (u: number, v: number): Vec3 => {
      const av = Math.abs(v);
      const uShape = Math.pow(Math.max(0, u), widthPow) * Math.pow(Math.max(0, 1 - Math.pow(u, round * 1.45)), 0.62);
      const tipNotch = notch * Math.pow(u, 4) * Math.exp(-v * v * 14);
      const uEff = Math.max(0, u - tipNotch);
      const halfW = width * 0.5 * uShape * 2.15;

      const cupZ = cup * (1 - Math.pow(1 - u, 2)) * (v * v * 1.15 - 0.15) * (1 - u * 0.35);
      const curlZ = -curl * Math.pow(u, 2.2) * (0.4 + 0.6 * (1 - av * 0.5));
      const rollZ = -roll * Math.pow(Math.max(0, u - 0.62) / 0.38, 2.1) * (1 - v * v * 0.5);
      const rufZ = ruffle * Math.pow(u, 1.35) * av * Math.sin(v * ruffleFreq + u * 4.5 + rPhase);
      const twistAng = twist * u * (1 - 0.25 * av);
      const ctw = Math.cos(twistAng);
      const stw = Math.sin(twistAng);

      const lx = v * halfW;
      const lz = cupZ + curlZ + rollZ + rufZ;
      const tx = lx * ctw - lz * stw;
      const tz = lx * stw + lz * ctw;
      const along = uEff * length;

      return vAdd(origin, vAdd(vScale(pDir, along), vAdd(vScale(tang, tx), vScale(pNorm, tz))));
    };

    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      for (let iv = -vSteps; iv <= vSteps; iv++) {
        const v = iv / vSteps;
        const av = Math.abs(v);
        const p = evalSurf(u, v);

        // Estimate local tangent & normal for crisp 3D shading + grain stroke alignment
        const pu = evalSurf(Math.min(1, u + 0.04), v);
        const pv = evalSurf(u, Math.min(1, v + 0.08));
        const du = vSub(pu, p);
        const dv = vSub(pv, p);
        const n = vNorm(vCross(dv, du));
        // Orient normal gracefully outward for consistent key-light vs shadow side
        const rawDot = n.x * lightDir.x + n.y * lightDir.y + n.z * lightDir.z;
        const keyLit = Math.max(0, rawDot);
        const sssBack = Math.max(0, -rawDot);
        const hemi = 0.5 + 0.5 * n.y;

        const isEdge = av > 0.87 || u > 0.93;
        const isVein =
          (veinBoost > 0 && Math.abs(Math.sin(v * 16 + u * 2.0)) > 0.92 && u > 0.1 && u < 0.92) ||
          (av < 0.06 && u > 0.1 && u < 0.86);
        const baseCol = sampleRamp(colorRamp, 0.08 + 0.84 * Math.pow(u, 0.9) + (isEdge ? 0.18 : 0));
        const specDot =
          speckle && u > 0.06 && u < 0.58 && av < 0.58 && rng.chance(0.095) ? true : false;

        let rgb = baseCol;
        if (specDot && speckle) {
          rgb = mixRgb(rgb, speckle, 0.88);
        }

        // Dramatic crease AO + true signed key shadow + cool-indigo underside fill
        const ao = 0.09 + 0.91 * Math.pow(u, 1.48);
        const coolShadow: [number, number, number] = [rgb[0] * 0.42, rgb[1] * 0.36, rgb[2] * 0.72 + 0.02];
        const sssCol: [number, number, number] = [rgb[0] * 1.18, rgb[1] * 0.62, rgb[2] * 0.55];
        const litMix = Math.min(1, keyLit * 1.25 + hemi * 0.18);
        let shadedCol = mixRgb(coolShadow, rgb, litMix);
        if (sssBack > 0.15) {
          shadedCol = mixRgb(shadedCol, sssCol, sssBack * 0.32);
        }

        const fresnel = Math.pow(1 - Math.min(1, Math.abs(rawDot)), 1.8);
        const tipGlow = isEdge ? 0.92 + fresnel * 0.55 : 0.0;
        const shade =
          ao * (0.24 + 1.18 * Math.pow(keyLit, 1.05) + 0.16 * hemi + (isVein ? 0.24 + veinBoost * 0.42 : 0)) +
          tipGlow;

        const fam: [number, number, number, number] = isEdge
          ? [0.06, 0.2, 0.0, 1.0]
          : specDot
          ? [0.1, 0.06, 0.98, 0.22]
          : isVein
          ? [0.18, 0.88, 0.0, 0.26]
          : [0.94, 0.1 + 0.12 * av, 0.0, fresnel * 0.36];

        const tDir = vNorm(du);
        const alpha = isEdge ? 1.0 : 0.5 + 0.46 * (0.3 + 0.7 * u);
        const pSize = isEdge ? 1.08 : 0.96 + 0.14 * (1 - av);

        this.push(
          p.x,
          p.y,
          p.z,
          pSize,
          mulRgb(shadedCol, shade),
          alpha,
          fam,
          birth0 + u * birthSpan,
          tDir.x,
          tDir.y,
          tDir.z,
          partId,
          u
        );
      }
    }
  }

  /**
   * True cylindrical-wrap spiral rose petal: hugs the rose axis tightly in
   * inner bud layers with a helical swirl, swells into a rounded chalice belly,
   * and flares/rolls its upper scalloped lip outward with deep crease AO so
   * every nested rose ridge reads unmistakably as a velvet garden rose.
   */
  addRosePetal(params: {
    centerY: number;
    yaw: number;
    arcSpan: number; // wrap angle around vertical axis (radians)
    rBase: number;
    rBelly: number;
    height: number;
    flare: number; // outward curl of upper edge
    lipRoll: number; // downward rolled-back top lip
    pinch: number; // classic pointed bow notch at center top
    swirl: number; // helical twist across u for tight inner rose swirl
    taper: number; // side taper near top
    colorRamp: Array<[number, number, number]>;
    birth0: number;
    birthSpan: number;
    uSteps: number;
    vSteps: number;
    partId: number;
    f: number; // 0 = innermost bud heart, 1 = outermost reflexed collar
  }): void {
    const {
      centerY,
      yaw,
      arcSpan,
      rBase,
      rBelly,
      height,
      flare,
      lipRoll,
      pinch,
      swirl,
      taper,
      colorRamp,
      birth0,
      birthSpan,
      uSteps,
      vSteps,
      partId,
      f,
    } = params;

    const lightDir: Vec3 = vNorm({ x: 0.38, y: 0.84, z: 0.44 });

    const evalSurf = (u: number, v: number): Vec3 => {
      const av = Math.abs(v);
      // Taper bottom smoothly into chalice and keep upper shoulders broad & lush
      const shoulder = Math.sin(Math.pow(u, 0.58) * Math.PI * 0.62);
      const sideWidth = (0.34 + 0.66 * shoulder) * (1 - taper * Math.pow(av, 2.6) * (1 - u));
      const theta = yaw + v * arcSpan * 0.5 * sideWidth + swirl * (u - 0.35);

      // Rose belly curves outward, inner petals cup tightly back in near top
      const bellyCurve = Math.sin(u * Math.PI * 0.78);
      const cupIn = -0.14 * (1 - f) * Math.pow(u, 2.0) * (1 - 0.3 * av * av);
      const lipOut = flare * Math.pow(Math.max(0, u - 0.42) / 0.58, 2.15) * (0.45 + 0.55 * (1 - av * 0.55));
      // Classic pointed reflexed center peak at rose petal lip (v ≈ 0)
      const bowPoint = pinch * Math.pow(Math.max(0, u - 0.6) / 0.4, 2.2) * Math.exp(-v * v * 5.2);
      const edgeWave = 0.028 * f * Math.pow(u, 1.8) * Math.sin(v * 5.5);

      const r = Math.max(0.03, rBase + (rBelly - rBase) * bellyCurve + cupIn + lipOut + bowPoint + edgeWave);

      // Height rises with rounded scalloped top arch and curls gracefully back down at lip
      const topArch = Math.pow(1 - Math.pow(av, 2.3), 0.46);
      const yRoll = -lipRoll * Math.pow(Math.max(0, u - 0.74) / 0.26, 2.0) * (0.4 + 0.6 * (1 - av * 0.5));
      const yBow = -pinch * 0.42 * Math.pow(Math.max(0, u - 0.72) / 0.28, 2.0) * Math.exp(-v * v * 6.0);
      const y = centerY + u * height * topArch + yRoll + yBow;

      return {
        x: Math.sin(theta) * r,
        y,
        z: Math.cos(theta) * r,
      };
    };

    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      for (let iv = -vSteps; iv <= vSteps; iv++) {
        const v = iv / vSteps;
        const av = Math.abs(v);
        const p = evalSurf(u, v);

        const pu = evalSurf(Math.min(1, u + 0.04), v);
        const pv = evalSurf(u, Math.min(1, v + 0.08));
        const du = vSub(pu, p);
        const dv = vSub(pv, p);
        const nRaw = vNorm(vCross(dv, du));
        // Ensure normal faces generally outward from central rose axis for accurate key/shadow side
        const outwardBias = p.x * nRaw.x + p.z * nRaw.z < 0 ? -1 : 1;
        const n = vScale(nRaw, outwardBias);
        const rawDot = n.x * lightDir.x + n.y * lightDir.y + n.z * lightDir.z;
        const keyLit = Math.max(0, rawDot);
        const sssBack = Math.max(0, -rawDot);
        const hemi = 0.5 + 0.5 * n.y;

        const isTopLip = u >= 0.89;
        const isSideEdge = av >= 0.9 && u > 0.2;
        const isMicroVein =
          !isTopLip &&
          !isSideEdge &&
          u > 0.18 &&
          u < 0.86 &&
          Math.abs(Math.sin(v * 18.0 + (u - 0.5) * 1.4)) > 0.94;
        const isDewdrop =
          f > 0.62 &&
          u > 0.68 &&
          u < 0.86 &&
          Math.abs(v - 0.42 * Math.sin(yaw * 3.1)) < 0.045 &&
          Math.abs(Math.sin(yaw * 7.3)) > 0.82;

        // Deep shadowed burgundy creases -> rich scarlet body -> luminous pearl-blush rim
        const creaseAO = 0.05 + 0.95 * Math.pow(u, 2.1) * (0.5 + 0.5 * (1 - av * 0.32));
        const innerFade = 0.38 + 0.62 * f;
        const baseCol = sampleRamp(
          colorRamp,
          isDewdrop
            ? 0.98
            : isTopLip
            ? 0.95
            : Math.min(0.86, Math.pow(u, 1.32) * 0.82 + (isSideEdge ? 0.2 : 0))
        );

        // Cool wine-indigo shadows vs warm glowing sunlit face
        const coolShadow: [number, number, number] = [
          baseCol[0] * 0.38,
          baseCol[1] * 0.26,
          baseCol[2] * 0.64 + 0.015,
        ];
        const sssWarm: [number, number, number] = [
          Math.min(1, baseCol[0] * 1.25),
          baseCol[1] * 0.55,
          baseCol[2] * 0.48,
        ];
        let shadedCol = mixRgb(coolShadow, baseCol, Math.min(1, keyLit * 1.25 + hemi * 0.16));
        if (sssBack > 0.2) {
          shadedCol = mixRgb(shadedCol, sssWarm, sssBack * 0.28);
        }

        const specRim = Math.pow(keyLit, 4.0) * 0.72;
        const shade = isDewdrop
          ? 2.85
          : isTopLip
          ? (1.55 + 0.88 * keyLit + 0.38 * Math.exp(-v * v * 2.4)) * (0.68 + 0.38 * innerFade)
          : isSideEdge
          ? (0.72 + 0.88 * u) * (0.58 + 0.52 * keyLit)
          : creaseAO * (0.2 + 1.18 * keyLit + 0.16 * hemi + specRim + (isMicroVein ? 0.22 : 0)) * innerFade;

        const fam: [number, number, number, number] = isDewdrop
          ? [0.05, 0.0, 1.0, 0.9]
          : isTopLip
          ? [0.05, 0.14, 0.0, 1.0]
          : isSideEdge
          ? [0.16, 0.42, 0.0, 0.92]
          : isMicroVein
          ? [0.22, 0.82, 0.0, 0.18]
          : [0.95, 0.08, 0.0, 0.14 * u];

        // Tangent follows top lip along rim, delicate vertical veins across belly
        const tDir = isTopLip ? vNorm(dv) : vNorm(du);
        const alpha = isDewdrop || isTopLip ? 1.0 : isSideEdge ? 0.94 : 0.48 + 0.46 * Math.pow(u, 1.1);
        const pSize = isDewdrop ? 1.32 : isTopLip ? 1.14 : isSideEdge ? 0.98 : 0.94 + 0.12 * u;

        this.push(
          p.x,
          p.y,
          p.z,
          pSize,
          mulRgb(shadedCol, shade),
          alpha,
          fam,
          birth0 + u * birthSpan,
          tDir.x,
          tDir.y,
          tDir.z,
          partId,
          u
        );
      }
    }
  }

  addStamen(
    origin: Vec3,
    yaw: number,
    tilt: number,
    length: number,
    curve: number,
    filamentCol: [number, number, number],
    antherCol: [number, number, number],
    birth0: number,
    partId: number,
    antherDots = 7
  ): void {
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    const out: Vec3 = { x: sy, y: 0, z: cy };
    const up: Vec3 = { x: 0, y: 1, z: 0 };
    const p0 = origin;
    const p1 = vAdd(origin, vAdd(vScale(out, Math.sin(tilt) * length * 0.42), vScale(up, Math.cos(tilt) * length * 0.5)));
    const p2 = vAdd(origin, vAdd(vScale(out, Math.sin(tilt) * length * 0.85), vScale(up, Math.cos(tilt) * length * 0.85 + curve * 0.4)));
    const p3 = vAdd(origin, vAdd(vScale(out, Math.sin(tilt) * length), vScale(up, Math.cos(tilt) * length + curve)));

    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = evalCubicBezier(p0, p1, p2, p3, t);
      const tan = evalCubicBezierTan(p0, p1, p2, p3, t);
      this.push(
        p.x,
        p.y,
        p.z,
        0.72,
        mulRgb(filamentCol, 0.72 + 0.48 * t),
        0.85,
        [0.12, 0.94, 0.0, 0.25 * t],
        birth0 + t * 0.14,
        tan.x,
        tan.y,
        tan.z,
        partId,
        t
      );
    }

    // Glowing pollen anther cap
    for (let j = 0; j < antherDots; j++) {
      const ang = (j / antherDots) * Math.PI * 2;
      const rad = 0.042;
      const ax = p3.x + Math.cos(ang) * rad;
      const ay = p3.y + Math.sin(ang * 2) * rad * 0.55;
      const az = p3.z + Math.sin(ang) * rad;
      this.push(
        ax,
        ay,
        az,
        1.15,
        mulRgb(antherCol, 1.25),
        1.0,
        [0.15, 0.0, 1.0, 0.55],
        birth0 + 0.16,
        0,
        1,
        0,
        partId,
        1
      );
    }
  }
}

export function buildFlower3D(
  species: SpeciesId,
  paletteId: PaletteId,
  seed: number
): Flower3DData {
  const rng = new SeededRNG(seed * 2654435761 + species.length * 997);
  const pal = getLinearPalette(paletteId);
  const b = new PointBuilder();
  const golden = 2.399963229728653;

  const baseStemId = b.addPart({
    kind: 'stem',
    anchor: [0, -1.55, 0],
    tip: [0, 0.75, 0],
    noteIndex: 0,
    stiffness: 18,
    damping: 4.5,
  });

  let headCenter: [number, number, number] = [0, 0.95, 0];
  let headRadius = 1.25;
  let hasWaterMirror = false;
  let mirrorY = -1.25;
  let camHome = { yaw: 0.25, pitch: 0.34, dist: 5.2, centerY: 0.42 };

  const stemSwayX = rng.range(-0.18, 0.18);
  const stemSwayZ = rng.range(-0.14, 0.14);

  if (species === 'rose') {
    // Graceful thorned stem rising into the swelling rose hip receptacle
    const p0: Vec3 = { x: -stemSwayX * 0.35, y: -1.62, z: -stemSwayZ * 0.25 };
    const p1: Vec3 = { x: stemSwayX * 0.55, y: -0.78, z: stemSwayZ * 0.35 };
    const p2: Vec3 = { x: -stemSwayX * 0.25, y: -0.05, z: -stemSwayZ * 0.2 };
    const p3: Vec3 = { x: 0, y: 0.44, z: 0 };
    b.addStem(p0, p1, p2, p3, 0.068, 0.052, pal.stem, 0.0, 0.32, 34, baseStemId);

    // Sculpted urn-shaped rose calyx receptacle (hip) cradling the bloom base
    for (let ir = 0; ir <= 7; ir++) {
      const t = ir / 7;
      const y = 0.26 + t * 0.26;
      const rad = 0.06 + Math.sin(t * Math.PI * 0.72) * 0.19;
      const segs = 12;
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2 + ir * 0.25;
        b.push(
          Math.sin(a) * rad,
          y,
          Math.cos(a) * rad,
          0.92,
          mulRgb(pal.stem, 0.55 + 0.48 * t),
          0.86,
          [0.2, 0.85, 0.0, t > 0.78 ? 0.35 : 0.0],
          0.28 + t * 0.08,
          Math.sin(a) * 0.4,
          0.9,
          Math.cos(a) * 0.4,
          baseStemId,
          t
        );
      }
    }

    // Crisp sharp rose thorns along stem
    for (let i = 0; i < 4; i++) {
      const t = 0.18 + i * 0.2;
      const pt = evalCubicBezier(p0, p1, p2, p3, t);
      const yaw = i * 2.15 + rng.range(-0.25, 0.25);
      for (let k = 0; k < 5; k++) {
        const s = k / 4;
        b.push(
          pt.x + Math.sin(yaw) * (0.045 + s * 0.12),
          pt.y - s * 0.055,
          pt.z + Math.cos(yaw) * (0.045 + s * 0.12),
          0.78 - s * 0.22,
          mulRgb(pal.stem, 1.15),
          0.94,
          [0.08, 0.92, 0.0, 0.45],
          0.12 + t * 0.2,
          Math.sin(yaw),
          -0.3,
          Math.cos(yaw),
          baseStemId,
          t
        );
      }
    }

    // Two compound serrated rose leaf clusters (classic 3-leaflet fan)
    for (let i = 0; i < 2; i++) {
      const t = i === 0 ? 0.38 : 0.64;
      const anchor = evalCubicBezier(p0, p1, p2, p3, t);
      const yaw = i === 0 ? 1.25 + rng.range(-0.15, 0.15) : -1.48 + rng.range(-0.15, 0.15);
      const lId = b.addPart({
        kind: 'leaf',
        anchor: [anchor.x, anchor.y, anchor.z],
        tip: [anchor.x + Math.sin(yaw) * 1.1, anchor.y + 0.1, anchor.z + Math.cos(yaw) * 1.1],
        noteIndex: i,
        stiffness: 14,
        damping: 4.2,
      });
      b.addLeaf(anchor, yaw, 0.22, 1.06, 0.56, 0.36, 0.12, pal.leaf, 0.22 + i * 0.07, lId, rng);
      b.addLeaf(anchor, yaw + 0.62, 0.32, 0.66, 0.36, 0.24, 0.11, pal.leaf, 0.25 + i * 0.07, lId, rng);
      b.addLeaf(anchor, yaw - 0.62, 0.32, 0.66, 0.36, 0.24, 0.11, pal.leaf, 0.25 + i * 0.07, lId, rng);
    }

    // 5 sweeping pointed calyx sepals fanning out beneath the rose petals
    for (let s = 0; s < 5; s++) {
      const yaw = (s / 5) * Math.PI * 2 + 0.3;
      const sId = b.addPart({
        kind: 'leaf',
        anchor: [0, 0.48, 0],
        tip: [Math.sin(yaw) * 0.92, 0.18, Math.cos(yaw) * 0.92],
        noteIndex: s % 8,
        stiffness: 20,
        damping: 5,
      });
      b.addLeaf({ x: 0, y: 0.48, z: 0 }, yaw, -0.22, 0.95, 0.24, 0.62, 0.06, pal.stem, 0.32, sId, rng);
    }

    // High-centered spiral Garden Rose: 40 detailed cylindrical-wrapped petals across 5 whorls
    const tiers = [
      { count: 5, r0: 0.035, r1: 0.15, arc: 2.45, h: 0.64, y: 0.58, flare: 0.03, roll: 0.015, pinch: 0.02, swirl: 0.78, f0: 0.02, f1: 0.18, uS: 11, vS: 8 },
      { count: 6, r0: 0.09, r1: 0.28, arc: 2.08, h: 0.74, y: 0.55, flare: 0.11, roll: 0.05, pinch: 0.05, swirl: 0.56, f0: 0.2, f1: 0.38, uS: 12, vS: 9 },
      { count: 8, r0: 0.16, r1: 0.46, arc: 1.76, h: 0.83, y: 0.51, flare: 0.24, roll: 0.11, pinch: 0.11, swirl: 0.36, f0: 0.4, f1: 0.6, uS: 14, vS: 10 },
      { count: 10, r0: 0.24, r1: 0.66, arc: 1.50, h: 0.88, y: 0.47, flare: 0.44, roll: 0.19, pinch: 0.17, swirl: 0.20, f0: 0.62, f1: 0.82, uS: 15, vS: 11 },
      { count: 11, r0: 0.32, r1: 0.88, arc: 1.32, h: 0.82, y: 0.44, flare: 0.64, roll: 0.28, pinch: 0.22, swirl: 0.10, f0: 0.84, f1: 1.0, uS: 15, vS: 11 },
    ];

    let pCounter = 0;
    tiers.forEach((tr, tIdx) => {
      const tierPhase = tIdx * 0.68 + seed * 0.13;
      for (let i = 0; i < tr.count; i++) {
        const f = tr.f0 + ((tr.f1 - tr.f0) * i) / Math.max(1, tr.count - 1);
        const yaw = (i / tr.count) * Math.PI * 2 + tierPhase + rng.range(-0.07, 0.07);
        const pId = b.addPart({
          kind: 'petal',
          anchor: [Math.sin(yaw) * tr.r0, tr.y, Math.cos(yaw) * tr.r0],
          tip: [
            Math.sin(yaw) * (tr.r1 + tr.flare),
            tr.y + tr.h * 0.88,
            Math.cos(yaw) * (tr.r1 + tr.flare),
          ],
          noteIndex: pCounter % 8,
          stiffness: 18 + (1 - f) * 14,
          damping: 4.5,
        });
        pCounter++;

        const pRamp: Array<[number, number, number]> = [
          mulRgb(pal.petals[0], 0.65 + 0.35 * f),
          pal.petals[1],
          mixRgb(pal.petals[2], pal.petals[3], f * 0.45),
          pal.petals[4],
        ];

        b.addRosePetal({
          centerY: tr.y,
          yaw,
          arcSpan: tr.arc + rng.range(-0.08, 0.08),
          rBase: tr.r0 + (i % 2) * 0.015,
          rBelly: tr.r1 + rng.range(-0.025, 0.03),
          height: tr.h + rng.range(-0.03, 0.04),
          flare: tr.flare + rng.range(-0.03, 0.04),
          lipRoll: tr.roll,
          pinch: tr.pinch,
          swirl: tr.swirl,
          taper: 0.12,
          colorRamp: pRamp,
          birth0: 0.36 + f * 0.34,
          birthSpan: 0.24,
          uSteps: tr.uS,
          vSteps: tr.vS,
          partId: pId,
          f,
        });
      }
    });

    headCenter = [0, 0.86, 0];
    headRadius = 1.28;
    // Proud 3/4 portrait camera showcases BOTH the hypnotic spiral swirl AND stem/leaves
    camHome = { yaw: 0.22, pitch: 0.62, dist: 4.35, centerY: 0.34 };
  } else if (species === 'lotus') {
    hasWaterMirror = true;
    mirrorY = -1.18;
    const p0: Vec3 = { x: 0, y: -1.18, z: 0 };
    const p1: Vec3 = { x: stemSwayX * 0.5, y: -0.62, z: stemSwayZ * 0.5 };
    const p2: Vec3 = { x: stemSwayX * 0.25, y: -0.05, z: stemSwayZ * 0.25 };
    const p3: Vec3 = { x: 0, y: 0.42, z: 0 };
    b.addStem(p0, p1, p2, p3, 0.062, 0.05, pal.stem, 0.0, 0.34, 28, baseStemId);

    // Floating lily pad resting calmly on mirror plane
    const padId = b.addPart({
      kind: 'leaf',
      anchor: [0.92, -1.15, 0.25],
      tip: [1.55, -1.15, 0.25],
      noteIndex: 0,
      stiffness: 9,
      damping: 3.5,
    });
    for (let r = 0.12; r <= 1.08; r += 0.11) {
      const segs = Math.max(10, Math.round(r * 28));
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        if (Math.abs(a - 0.85) < 0.26) continue; // classic notch
        const x = 0.92 + Math.cos(a) * r;
        const z = -0.3 + Math.sin(a) * r * 0.96;
        const isEdge = r > 0.98;
        b.push(
          x,
          -1.14 + (isEdge ? 0.03 : 0),
          z,
          isEdge ? 0.85 : 0.95,
          mulRgb(pal.leaf, isEdge ? 1.1 : 0.62 + r * 0.25),
          isEdge ? 0.88 : 0.56,
          [0.35, 0.72, 0.0, isEdge ? 0.48 : 0.0],
          0.22 + r * 0.15,
          -Math.sin(a),
          0,
          Math.cos(a),
          padId,
          r
        );
      }
    }

    // Golden flat-top lotus seed pod receptacle
    for (let k = 0; k < 44; k++) {
      const r = 0.28 * Math.sqrt(k / 44);
      const a = k * golden;
      b.push(
        Math.sin(a) * r,
        0.72 + (1 - r / 0.3) * 0.08,
        Math.cos(a) * r,
        1.1,
        mulRgb(k % 5 === 0 ? pal.centerAlt : pal.center, 1.18),
        1.0,
        [0.12, 0.0, 1.0, 0.35],
        0.44 + (k / 44) * 0.14,
        0,
        1,
        0,
        baseStemId,
        1
      );
    }

    // 3 tiered rings of pointed boat-shaped lotus petals
    const rings = [
      { n: 8, tilt: 0.48, len: 0.88, wid: 0.42, birth: 0.44, y: 0.48 },
      { n: 10, tilt: 0.82, len: 1.14, wid: 0.48, birth: 0.56, y: 0.44 },
      { n: 12, tilt: 1.18, len: 1.28, wid: 0.52, birth: 0.68, y: 0.4 },
    ];
    rings.forEach((ring, rIdx) => {
      for (let i = 0; i < ring.n; i++) {
        const yaw = (i / ring.n) * Math.PI * 2 + rIdx * 0.31;
        const pId = b.addPart({
          kind: 'petal',
          anchor: [Math.sin(yaw) * 0.22, ring.y, Math.cos(yaw) * 0.22],
          tip: [Math.sin(yaw) * (0.22 + ring.len), ring.y + Math.cos(ring.tilt) * ring.len, Math.cos(yaw) * (0.22 + ring.len)],
          noteIndex: i % 8,
          stiffness: 16,
          damping: 4.2,
        });
        b.addPetal({
          origin: { x: Math.sin(yaw) * 0.18, y: ring.y, z: Math.cos(yaw) * 0.18 },
          yaw,
          tilt: ring.tilt,
          length: ring.len,
          width: ring.wid,
          widthPow: 0.68,
          round: 0.72,
          cup: 0.48,
          curl: 0.14,
          roll: 0.08,
          ruffle: 0.025,
          ruffleFreq: 2.2,
          twist: 0,
          notch: 0,
          colorRamp: pal.petals,
          birth0: ring.birth,
          birthSpan: 0.24,
          uSteps: 14,
          vSteps: 8,
          partId: pId,
          rng,
          veinBoost: 0.55,
        });
      }
    });

    headCenter = [0, 0.72, 0];
    headRadius = 1.45;
    camHome = { yaw: 0.18, pitch: 0.34, dist: 4.85, centerY: -0.05 };
  } else if (species === 'orchid') {
    const p0: Vec3 = { x: -0.35, y: -1.55, z: -0.2 };
    const p1: Vec3 = { x: -0.5, y: -0.42, z: -0.1 };
    const p2: Vec3 = { x: -0.15, y: 0.58, z: 0.1 };
    const p3: Vec3 = { x: 0.18, y: 0.75, z: 0.12 };
    b.addStem(p0, p1, p2, p3, 0.056, 0.036, pal.stem, 0.0, 0.35, 34, baseStemId);

    // 2 basal arching strap leaves
    for (let i = 0; i < 2; i++) {
      const yaw = i === 0 ? -0.9 : 1.7;
      const lId = b.addPart({
        kind: 'leaf',
        anchor: [-0.35, -1.35, -0.2],
        tip: [-0.35 + Math.sin(yaw) * 1.1, -1.15, -0.2 + Math.cos(yaw) * 1.1],
        noteIndex: i,
        stiffness: 12,
        damping: 4.5,
      });
      b.addLeaf({ x: -0.35, y: -1.35, z: -0.2 }, yaw, 0.2, 1.25, 0.52, 0.55, 0, pal.leaf, 0.18, lId, rng);
    }

    const head = p3;
    // 3 narrow sepals behind
    const sepalAngles = [0, 2.094, -2.094];
    sepalAngles.forEach((ang, idx) => {
      const pId = b.addPart({
        kind: 'petal',
        anchor: [head.x, head.y, head.z],
        tip: [head.x + Math.sin(ang) * 0.95, head.y + Math.cos(ang) * 0.95, head.z - 0.12],
        noteIndex: idx,
        stiffness: 18,
        damping: 4.8,
      });
      b.addPetal({
        origin: head,
        yaw: ang + 0.08,
        tilt: 1.38 + (idx === 0 ? -0.35 : 0.15),
        length: 1.05,
        width: 0.44,
        widthPow: 0.68,
        round: 0.85,
        cup: 0.16,
        curl: 0.22,
        roll: 0.1,
        ruffle: 0.03,
        ruffleFreq: 2.5,
        twist: 0.08,
        notch: 0,
        colorRamp: pal.petals.slice(0, 4),
        birth0: 0.36 + idx * 0.05,
        birthSpan: 0.25,
        uSteps: 14,
        vSteps: 8,
        partId: pId,
        rng,
        veinBoost: 0.65,
      });
    });

    // 2 wide bilateral butterfly wing petals
    [-1.48, 1.48].forEach((yaw, idx) => {
      const pId = b.addPart({
        kind: 'petal',
        anchor: [head.x, head.y, head.z],
        tip: [head.x + Math.sin(yaw) * 1.15, head.y + 0.15, head.z + 0.22],
        noteIndex: 3 + idx,
        stiffness: 14,
        damping: 4.0,
      });
      b.addPetal({
        origin: { x: head.x, y: head.y, z: head.z + 0.06 },
        yaw,
        tilt: 1.46,
        length: 1.18,
        width: 0.86,
        widthPow: 0.52,
        round: 1.65,
        cup: 0.18,
        curl: 0.12,
        roll: 0.14,
        ruffle: 0.065,
        ruffleFreq: 4.2,
        twist: idx === 0 ? 0.18 : -0.18,
        notch: 0.04,
        colorRamp: pal.petals,
        birth0: 0.5 + idx * 0.06,
        birthSpan: 0.26,
        uSteps: 16,
        vSteps: 10,
        partId: pId,
        rng,
        speckle: pal.center,
        veinBoost: 0.72,
      });
    });

    // Intricate speckled curved lip (labellum) facing viewer
    const lipId = b.addPart({
      kind: 'petal',
      anchor: [head.x, head.y - 0.05, head.z + 0.1],
      tip: [head.x, head.y - 0.45, head.z + 0.65],
      noteIndex: 6,
      stiffness: 22,
      damping: 5.0,
    });
    b.addPetal({
      origin: { x: head.x, y: head.y - 0.06, z: head.z + 0.12 },
      yaw: 0.0,
      tilt: 1.98,
      length: 0.62,
      width: 0.54,
      widthPow: 0.5,
      round: 1.35,
      cup: 0.52,
      curl: 0.45,
      roll: 0.22,
      ruffle: 0.08,
      ruffleFreq: 5.0,
      twist: 0,
      notch: 0.12,
      colorRamp: [pal.center, pal.centerAlt, pal.petals[2], pal.petals[4]],
      birth0: 0.62,
      birthSpan: 0.24,
      uSteps: 14,
      vSteps: 9,
      partId: lipId,
      rng,
      speckle: pal.petals[4],
    });

    // Central column jewel
    for (let k = 0; k < 14; k++) {
      const a = k * golden;
      b.push(
        head.x + Math.cos(a) * 0.08,
        head.y + 0.02 + Math.sin(a) * 0.06,
        head.z + 0.22 + (k / 14) * 0.08,
        1.1,
        mulRgb(pal.center, 1.35),
        1.0,
        [0.1, 0.0, 1.0, 0.5],
        0.65,
        0,
        1,
        0,
        lipId,
        0.4
      );
    }

    headCenter = [head.x, head.y, head.z];
    headRadius = 1.35;
    camHome = { yaw: 0.12, pitch: 0.2, dist: 4.55, centerY: 0.15 };
  } else if (species === 'passion') {
    const p0: Vec3 = { x: -0.15, y: -1.62, z: -0.08 };
    const p1: Vec3 = { x: 0.15, y: -0.68, z: 0.04 };
    const p2: Vec3 = { x: -0.05, y: 0.18, z: 0.0 };
    const p3: Vec3 = { x: 0, y: 0.7, z: 0 };
    b.addStem(p0, p1, p2, p3, 0.054, 0.04, pal.stem, 0.0, 0.34, 30, baseStemId);

    // 10 alternating tepals
    for (let i = 0; i < 10; i++) {
      const yaw = (i / 10) * Math.PI * 2;
      const pId = b.addPart({
        kind: 'petal',
        anchor: [0, 0.68, 0],
        tip: [Math.sin(yaw) * 1.25, 0.65, Math.cos(yaw) * 1.25],
        noteIndex: i % 8,
        stiffness: 18,
        damping: 4.5,
      });
      b.addPetal({
        origin: { x: 0, y: 0.68, z: 0 },
        yaw,
        tilt: 1.48 + (i % 2) * 0.08,
        length: 1.28,
        width: 0.36,
        widthPow: 0.62,
        round: 0.85,
        cup: 0.18,
        curl: 0.25,
        roll: 0.12,
        ruffle: 0.025,
        ruffleFreq: 3.0,
        twist: 0,
        notch: 0,
        colorRamp: pal.petals,
        birth0: 0.34 + (i % 2) * 0.06,
        birthSpan: 0.25,
        uSteps: 14,
        vSteps: 7,
        partId: pId,
        rng,
      });
    }

    // Intricate clockwork wheel of 68 wavy radial corona filaments
    const cCount = 68;
    for (let i = 0; i < cCount; i++) {
      const yaw = (i / cCount) * Math.PI * 2;
      const cId = b.addPart({
        kind: 'corona',
        anchor: [Math.sin(yaw) * 0.18, 0.74, Math.cos(yaw) * 0.18],
        tip: [Math.sin(yaw) * 0.96, 0.88, Math.cos(yaw) * 0.96],
        noteIndex: i % 8,
        stiffness: 26,
        damping: 5.2,
      });
      const steps = 11;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const r = 0.16 + t * 0.82;
        const wave = Math.sin(t * Math.PI * 3.5 + i * 0.5) * 0.045 * t;
        const band = s === 3 || s === 6 ? pal.center : s > 7 ? pal.petals[4] : pal.petals[1];
        b.push(
          Math.sin(yaw) * r + Math.cos(yaw) * wave,
          0.74 + Math.sin(t * Math.PI * 0.65) * 0.16,
          Math.cos(yaw) * r - Math.sin(yaw) * wave,
          0.72 + (s > 8 ? 0.18 : 0),
          mulRgb(band, 0.9 + 0.5 * t),
          0.92,
          [0.08, 0.88, t > 0.85 ? 0.65 : 0.0, 0.32 * t],
          0.5 + t * 0.25,
          Math.sin(yaw),
          0.2,
          Math.cos(yaw),
          cId,
          t
        );
      }
    }

    // 5 hovering golden anthers + central pistil crown
    for (let a = 0; a < 5; a++) {
      const yaw = (a / 5) * Math.PI * 2 + 0.3;
      const stId = b.addPart({
        kind: 'stamen',
        anchor: [0, 0.82, 0],
        tip: [Math.sin(yaw) * 0.42, 1.18, Math.cos(yaw) * 0.42],
        noteIndex: a % 8,
        stiffness: 28,
        damping: 5.5,
      });
      b.addStamen({ x: 0, y: 0.8, z: 0 }, yaw, 0.72, 0.52, 0.12, pal.stem, pal.center, 0.62, stId, 9);
    }

    headCenter = [0, 0.82, 0];
    headRadius = 1.4;
    camHome = { yaw: 0.2, pitch: 0.78, dist: 4.35, centerY: 0.48 };
  } else if (species === 'sunflower') {
    const p0: Vec3 = { x: -0.1, y: -1.72, z: -0.06 };
    const p1: Vec3 = { x: 0.12, y: -0.78, z: 0.08 };
    const p2: Vec3 = { x: -0.05, y: 0.12, z: 0.02 };
    const p3: Vec3 = { x: 0, y: 0.78, z: 0.05 };
    b.addStem(p0, p1, p2, p3, 0.088, 0.072, pal.stem, 0.0, 0.32, 34, baseStemId);

    // Broad heart-shaped leaves
    for (let i = 0; i < 2; i++) {
      const t = 0.35 + i * 0.26;
      const anchor = evalCubicBezier(p0, p1, p2, p3, t);
      const yaw = i === 0 ? 1.35 : -1.5;
      const lId = b.addPart({
        kind: 'leaf',
        anchor: [anchor.x, anchor.y, anchor.z],
        tip: [anchor.x + Math.sin(yaw) * 1.15, anchor.y, anchor.z + Math.cos(yaw) * 1.15],
        noteIndex: i,
        stiffness: 12,
        damping: 4.2,
      });
      b.addLeaf(anchor, yaw, 0.22, 1.18, 0.74, 0.42, 0.07, pal.leaf, 0.2 + i * 0.08, lId, rng);
    }

    // Thick Fibonacci Vogel-spiral seed dome facing gently forward-up
    const faceTilt = 0.65;
    const cf = Math.cos(faceTilt);
    const sf = Math.sin(faceTilt);
    const seedCount = 260;
    for (let k = 0; k < seedCount; k++) {
      const f = k / seedCount;
      const r = 0.62 * Math.sqrt(f);
      const a = k * golden;
      const lx = Math.sin(a) * r;
      const ly = Math.cos(a) * r;
      const lz = (1 - f) * 0.24;
      // Rotate dome around X axis to face viewer nicely
      const wx = p3.x + lx;
      const wy = p3.y + ly * cf + lz * sf;
      const wz = p3.z - ly * sf + lz * cf;
      const col = f > 0.76 ? pal.centerAlt : mixRgb(pal.center, pal.centerAlt, f * 0.8);
      b.push(
        wx,
        wy,
        wz,
        0.92 + (1 - f) * 0.22,
        mulRgb(col, 0.85 + 0.55 * f),
        0.95,
        [0.18, 0.0, 0.96, f > 0.82 ? 0.4 : 0.0],
        0.34 + f * 0.24,
        0,
        sf,
        cf,
        baseStemId,
        f
      );
    }

    // Two staggered rings of 32 sweeping golden ray petals
    const rayCount = 30;
    for (let i = 0; i < rayCount; i++) {
      const yaw = (i / rayCount) * Math.PI * 2 + (i % 2) * 0.05;
      const ring = i % 2;
      const lx = Math.sin(yaw) * 0.56;
      const ly = Math.cos(yaw) * 0.56;
      const ox = p3.x + lx;
      const oy = p3.y + ly * cf;
      const oz = p3.z - ly * sf;
      const tx = Math.sin(yaw);
      const ty = Math.cos(yaw) * cf;
      const tz = -Math.cos(yaw) * sf;
      const pId = b.addPart({
        kind: 'petal',
        anchor: [ox, oy, oz],
        tip: [ox + tx * 0.95, oy + ty * 0.95, oz + tz * 0.95],
        noteIndex: i % 8,
        stiffness: 18,
        damping: 4.5,
      });
      const len = 0.86 + ring * 0.14 + rng.range(-0.04, 0.04);
      const uSteps = 12;
      const vSteps = 5;
      for (let iu = 0; iu <= uSteps; iu++) {
        const u = iu / uSteps;
        const w = 0.14 * Math.sin(Math.pow(u, 0.6) * Math.PI);
        const droop = -0.14 * u * u + ring * 0.06;
        for (let iv = -vSteps; iv <= vSteps; iv++) {
          const v = iv / vSteps;
          const sx = Math.cos(yaw) * v * w;
          const sy = -Math.sin(yaw) * v * w * cf;
          const sz = Math.sin(yaw) * v * w * sf;
          const px = ox + tx * u * len + sx;
          const py = oy + ty * u * len + sy + droop * sf;
          const pz = oz + tz * u * len + sz + droop * cf;
          const isEdge = Math.abs(v) > 0.78 || u > 0.92;
          const col = sampleRamp(pal.petals, 0.25 + u * 0.72);
          b.push(
            px,
            py,
            pz,
            isEdge ? 0.84 : 0.96,
            mulRgb(col, 0.78 + u * 0.45 + (isEdge ? 0.26 : 0)),
            isEdge ? 0.95 : 0.82,
            [0.65, 0.35, 0.0, isEdge ? 0.62 : 0.0],
            0.52 + u * 0.26 + ring * 0.06,
            tx,
            ty,
            tz,
            pId,
            u
          );
        }
      }
    }

    headCenter = [p3.x, p3.y, p3.z];
    headRadius = 1.5;
    camHome = { yaw: 0.12, pitch: 0.16, dist: 4.65, centerY: 0.25 };
  } else if (species === 'iris') {
    const p0: Vec3 = { x: -0.12, y: -1.68, z: 0 };
    const p1: Vec3 = { x: 0.08, y: -0.7, z: 0.04 };
    const p2: Vec3 = { x: -0.04, y: 0.08, z: -0.04 };
    const p3: Vec3 = { x: 0, y: 0.56, z: 0 };
    b.addStem(p0, p1, p2, p3, 0.072, 0.052, pal.stem, 0.0, 0.32, 32, baseStemId);

    // Tall sword-shaped iris leaves
    [-0.75, 1.35].forEach((yaw, i) => {
      const lId = b.addPart({
        kind: 'leaf',
        anchor: [0, -1.52, 0],
        tip: [Math.sin(yaw) * 0.65, 0.25, Math.cos(yaw) * 0.65],
        noteIndex: i,
        stiffness: 16,
        damping: 4.8,
      });
      b.addLeaf({ x: 0, y: -1.5, z: 0 }, yaw, 1.18, 1.75, 0.24, 0.16, 0, pal.leaf, 0.14 + i * 0.06, lId, rng);
    });

    // 3 upright arched standards
    for (let i = 0; i < 3; i++) {
      const yaw = (i / 3) * Math.PI * 2 + 0.15;
      const pId = b.addPart({
        kind: 'petal',
        anchor: [0, 0.56, 0],
        tip: [Math.sin(yaw) * 0.38, 1.48, Math.cos(yaw) * 0.38],
        noteIndex: i,
        stiffness: 16,
        damping: 4.4,
      });
      b.addPetal({
        origin: { x: Math.sin(yaw) * 0.08, y: 0.58, z: Math.cos(yaw) * 0.08 },
        yaw,
        tilt: 0.38,
        length: 1.08,
        width: 0.62,
        widthPow: 0.6,
        round: 1.25,
        cup: 0.42,
        curl: -0.35,
        roll: 0.08,
        ruffle: 0.08,
        ruffleFreq: 4.8,
        twist: 0.12,
        notch: 0,
        colorRamp: pal.petals.slice(1),
        birth0: 0.42 + i * 0.05,
        birthSpan: 0.28,
        uSteps: 16,
        vSteps: 9,
        partId: pId,
        rng,
        veinBoost: 0.65,
      });
    }

    // 3 gracefully drooping veined falls with golden beard accents
    for (let i = 0; i < 3; i++) {
      const yaw = (i / 3) * Math.PI * 2 + Math.PI / 3 + 0.15;
      const pId = b.addPart({
        kind: 'petal',
        anchor: [0, 0.54, 0],
        tip: [Math.sin(yaw) * 1.15, 0.02, Math.cos(yaw) * 1.15],
        noteIndex: 3 + i,
        stiffness: 14,
        damping: 4.0,
      });
      b.addPetal({
        origin: { x: Math.sin(yaw) * 0.12, y: 0.54, z: Math.cos(yaw) * 0.12 },
        yaw,
        tilt: 1.72,
        length: 1.16,
        width: 0.72,
        widthPow: 0.68,
        round: 1.4,
        cup: 0.18,
        curl: 0.72,
        roll: 0.16,
        ruffle: 0.095,
        ruffleFreq: 5.2,
        twist: 0,
        notch: 0,
        colorRamp: pal.petals,
        birth0: 0.54 + i * 0.06,
        birthSpan: 0.28,
        uSteps: 16,
        vSteps: 10,
        partId: pId,
        rng,
        speckle: pal.center,
        veinBoost: 0.85,
      });
      // Golden beard crest down throat
      for (let k = 0; k < 10; k++) {
        const t = 0.14 + k * 0.04;
        b.push(
          Math.sin(yaw) * t * 0.9,
          0.56 - t * 0.18,
          Math.cos(yaw) * t * 0.9,
          0.95,
          mulRgb(pal.center, 1.35),
          1.0,
          [0.12, 0.0, 1.0, 0.45],
          0.66 + k * 0.015,
          Math.sin(yaw),
          -0.2,
          Math.cos(yaw),
          pId,
          t
        );
      }
    }

    headCenter = [0, 0.78, 0];
    headRadius = 1.35;
    camHome = { yaw: 0.32, pitch: 0.28, dist: 4.65, centerY: 0.28 };
  } else if (species === 'dahlia') {
    const p0: Vec3 = { x: 0, y: -1.65, z: 0 };
    const p1: Vec3 = { x: stemSwayX * 0.4, y: -0.78, z: stemSwayZ * 0.4 };
    const p2: Vec3 = { x: -stemSwayX * 0.2, y: 0.08, z: 0 };
    const p3: Vec3 = { x: 0, y: 0.72, z: 0 };
    b.addStem(p0, p1, p2, p3, 0.068, 0.052, pal.stem, 0.0, 0.32, 30, baseStemId);

    // Dense pompon dome of 56 cupped fluted quill petals
    const total = 56;
    for (let i = 0; i < total; i++) {
      const f = i / (total - 1);
      const yaw = i * golden;
      const tilt = 0.16 + Math.pow(f, 0.85) * 1.48;
      const origin: Vec3 = {
        x: Math.sin(yaw) * (0.04 + f * 0.28),
        y: 0.78 + (1 - f) * 0.24 - f * 0.12,
        z: Math.cos(yaw) * (0.04 + f * 0.28),
      };
      const pId = b.addPart({
        kind: 'petal',
        anchor: [origin.x, origin.y, origin.z],
        tip: [origin.x + Math.sin(yaw) * 0.8, origin.y + Math.cos(tilt) * 0.8, origin.z + Math.cos(yaw) * 0.8],
        noteIndex: i % 8,
        stiffness: 20,
        damping: 4.8,
      });
      b.addPetal({
        origin,
        yaw,
        tilt,
        length: 0.38 + f * 0.54,
        width: 0.26 + f * 0.18,
        widthPow: 0.65,
        round: 1.5,
        cup: 0.68,
        curl: 0.06,
        roll: 0.05,
        ruffle: 0.015,
        ruffleFreq: 2.0,
        twist: 0,
        notch: 0,
        colorRamp: [pal.petals[0], pal.petals[1], mixRgb(pal.petals[2], pal.petals[3], f), pal.petals[4]],
        birth0: 0.34 + f * 0.42,
        birthSpan: 0.18,
        uSteps: 9,
        vSteps: 5,
        partId: pId,
        rng,
      });
    }

    headCenter = [0, 0.88, 0];
    headRadius = 1.25;
    camHome = { yaw: 0.24, pitch: 0.62, dist: 4.25, centerY: 0.42 };
  } else {
    // 'lily' — 6 dramatic recurved star tepals + 6 arching pollen stamens
    const p0: Vec3 = { x: -0.14, y: -1.65, z: -0.06 };
    const p1: Vec3 = { x: 0.1, y: -0.72, z: 0.08 };
    const p2: Vec3 = { x: -0.05, y: 0.1, z: -0.02 };
    const p3: Vec3 = { x: 0, y: 0.62, z: 0 };
    b.addStem(p0, p1, p2, p3, 0.062, 0.048, pal.stem, 0.0, 0.34, 32, baseStemId);

    for (let i = 0; i < 3; i++) {
      const t = 0.25 + i * 0.18;
      const anchor = evalCubicBezier(p0, p1, p2, p3, t);
      const yaw = i * 2.15 + 0.5;
      const lId = b.addPart({
        kind: 'leaf',
        anchor: [anchor.x, anchor.y, anchor.z],
        tip: [anchor.x + Math.sin(yaw) * 0.9, anchor.y - 0.1, anchor.z + Math.cos(yaw) * 0.9],
        noteIndex: i,
        stiffness: 14,
        damping: 4.2,
      });
      b.addLeaf(anchor, yaw, 0.55, 0.95, 0.28, 0.45, 0, pal.leaf, 0.2 + i * 0.06, lId, rng);
    }

    for (let i = 0; i < 6; i++) {
      const yaw = (i / 6) * Math.PI * 2;
      const outer = i % 2 === 1;
      const pId = b.addPart({
        kind: 'petal',
        anchor: [0, 0.64, 0],
        tip: [Math.sin(yaw) * 1.25, 0.98, Math.cos(yaw) * 1.25],
        noteIndex: i % 8,
        stiffness: 15,
        damping: 4.2,
      });
      b.addPetal({
        origin: { x: 0, y: 0.64, z: 0 },
        yaw,
        tilt: outer ? 1.18 : 0.98,
        length: 1.38,
        width: outer ? 0.52 : 0.6,
        widthPow: 0.62,
        round: 0.72,
        cup: 0.28,
        curl: 0.68,
        roll: 0.24,
        ruffle: 0.055,
        ruffleFreq: 3.8,
        twist: 0.05,
        notch: 0,
        colorRamp: pal.petals,
        birth0: 0.36 + (outer ? 0.08 : 0.0),
        birthSpan: 0.28,
        uSteps: 17,
        vSteps: 9,
        partId: pId,
        rng,
        speckle: pal.centerAlt,
        veinBoost: 0.42,
      });
    }

    // 6 graceful arching stamens crowned with glowing pollen anthers
    for (let s = 0; s < 6; s++) {
      const yaw = (s / 6) * Math.PI * 2 + 0.52;
      const stId = b.addPart({
        kind: 'stamen',
        anchor: [0, 0.68, 0],
        tip: [Math.sin(yaw) * 0.58, 1.48, Math.cos(yaw) * 0.58],
        noteIndex: s % 8,
        stiffness: 24,
        damping: 4.8,
      });
      b.addStamen({ x: 0, y: 0.68, z: 0 }, yaw, 0.48, 0.95, 0.16, pal.petals[3], pal.center, 0.58 + s * 0.03, stId, 11);
    }

    headCenter = [0, 0.92, 0];
    headRadius = 1.45;
    camHome = { yaw: 0.24, pitch: 0.46, dist: 4.65, centerY: 0.36 };
  }

  // Soft ambient floating pollen / terminal dust motes around the specimen
  const moteCount = 46;
  for (let i = 0; i < moteCount; i++) {
    const rad = rng.range(1.15, 2.7);
    const ang = rng.range(0, Math.PI * 2);
    const y = rng.range(-1.2, 2.1);
    const col = i % 3 === 0 ? pal.center : pal.accent;
    b.push(
      Math.cos(ang) * rad,
      y,
      Math.sin(ang) * rad,
      rng.range(0.55, 0.95),
      mulRgb(col, rng.range(0.35, 0.72)),
      rng.range(0.28, 0.62),
      [0.05, 0.0, 0.95, 0.35],
      rng.range(0.0, 0.85),
      0,
      1,
      0,
      -1,
      0
    );
  }

  const count = b.size.length;
  return {
    species,
    seed,
    count,
    pos: new Float32Array(b.pos),
    size: new Float32Array(b.size),
    color: new Float32Array(b.color),
    fam: new Float32Array(b.fam),
    birth: new Float32Array(b.birth),
    grain: new Float32Array(b.grain),
    partIdx: new Float32Array(b.partIdx),
    partT: new Float32Array(b.partT),
    parts: b.parts,
    headCenter,
    headRadius,
    hasWaterMirror,
    mirrorY,
    camHome,
    stemCount: b.stemCount,
    petalCount: b.petalCount,
  };
}
