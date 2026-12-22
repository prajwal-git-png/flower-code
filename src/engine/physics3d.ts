/**
 * Lightweight spring-damper physics for interactive 3D flower petals/stems
 * plus expanding luminous ripple pulses triggered on pluck/tap.
 */

import type { Flower3DData } from './flower3d';

export interface RipplePulse {
  origin: [number, number, number];
  age: number;
  maxAge: number;
  strength: number;
}

export interface PhysicsState {
  partOffset: Float32Array; // 3 * partCount
  partVel: Float32Array; // 3 * partCount
  partGlow: Float32Array; // partCount
  ripples: RipplePulse[];
  shake: number;
}

export function createPhysicsState(flower: Flower3DData): PhysicsState {
  const n = flower.parts.length;
  return {
    partOffset: new Float32Array(n * 3),
    partVel: new Float32Array(n * 3),
    partGlow: new Float32Array(n),
    ripples: [],
    shake: 0,
  };
}

export function impulsePart(
  state: PhysicsState,
  partId: number,
  ix: number,
  iy: number,
  iz: number,
  glow = 0.85
): void {
  const count = state.partGlow.length;
  if (partId < 0 || partId >= count) return;
  const o = partId * 3;
  state.partVel[o] += ix;
  state.partVel[o + 1] += iy;
  state.partVel[o + 2] += iz;
  state.partGlow[partId] = Math.min(1.6, Math.max(state.partGlow[partId], glow));
}

export function impulseNoteGroup(
  state: PhysicsState,
  flower: Flower3DData,
  noteIndex: number,
  strength = 1.0
): void {
  for (let i = 0; i < flower.parts.length; i++) {
    const p = flower.parts[i];
    if (p.noteIndex === noteIndex && (p.kind === 'petal' || p.kind === 'stamen' || p.kind === 'corona')) {
      const dx = p.tip[0] - flower.headCenter[0];
      const dz = p.tip[2] - flower.headCenter[2];
      const len = Math.hypot(dx, dz) || 1;
      impulsePart(
        state,
        i,
        (dx / len) * 0.45 * strength,
        0.55 * strength,
        (dz / len) * 0.45 * strength,
        1.25 * strength
      );
    }
  }
  state.ripples.push({
    origin: [...flower.headCenter],
    age: 0,
    maxAge: 1.5,
    strength: 0.75 * strength,
  });
}

export function pokeFlower(state: PhysicsState, flower: Flower3DData, strength = 1.0): void {
  state.shake = Math.min(1.4, state.shake + 0.8 * strength);
  for (let i = 0; i < flower.parts.length; i++) {
    const p = flower.parts[i];
    const dx = p.tip[0] - flower.headCenter[0];
    const dz = p.tip[2] - flower.headCenter[2];
    const len = Math.hypot(dx, dz) || 1;
    const jitter = ((i * 73) % 19) / 19 - 0.5;
    impulsePart(
      state,
      i,
      (dx / len) * (0.85 + jitter * 0.5) * strength,
      (0.95 + jitter * 0.4) * strength,
      (dz / len) * (0.85 - jitter * 0.5) * strength,
      1.15 * strength
    );
  }
  state.ripples.push({
    origin: [...flower.headCenter],
    age: 0,
    maxAge: 1.75,
    strength: 1.15 * strength,
  });
}

export function stepPhysics(
  state: PhysicsState,
  flower: Flower3DData,
  dt: number
): void {
  const h = Math.min(dt, 0.04);
  state.shake *= Math.exp(-h * 5.2);

  for (let i = 0; i < flower.parts.length; i++) {
    const p = flower.parts[i];
    const o = i * 3;
    const k = p.stiffness;
    const d = p.damping;
    for (let c = 0; c < 3; c++) {
      const x = state.partOffset[o + c];
      const v = state.partVel[o + c];
      const acc = -k * x - d * v;
      const nv = v + acc * h;
      state.partVel[o + c] = nv;
      state.partOffset[o + c] = Math.max(-0.55, Math.min(0.55, x + nv * h));
    }
    state.partGlow[i] *= Math.exp(-h * 2.8);
  }

  for (let i = state.ripples.length - 1; i >= 0; i--) {
    state.ripples[i].age += h;
    if (state.ripples[i].age >= state.ripples[i].maxAge) {
      state.ripples.splice(i, 1);
    }
  }
}

/**
 * Updates animated vertex positions & glow flash in-place for GPU streaming.
 */
export function writeAnimatedPositions(
  flower: Flower3DData,
  physics: PhysicsState,
  outPos: Float32Array,
  outYouth: Float32Array,
  growth: number,
  time: number,
  reducedMotion: boolean
): void {
  const base = flower.pos;
  const birth = flower.birth;
  const pIdx = flower.partIdx;
  const pT = flower.partT;
  const off = physics.partOffset;
  const glow = physics.partGlow;
  const ripples = physics.ripples;
  const motionScale = reducedMotion ? 0.15 : 1.0;

  for (let i = 0; i < flower.count; i++) {
    const i3 = i * 3;
    const b = birth[i];

    // Smooth unfurl reveal from seed/base up to bloom tips
    const rawReveal = (growth - b) / 0.14;
    const reveal = rawReveal <= 0 ? 0 : rawReveal >= 1 ? 1 : rawReveal * rawReveal * (3 - 2 * rawReveal);

    let x = base[i3];
    let y = base[i3 + 1];
    let z = base[i3 + 2];

    let youth = 0;
    const pid = pIdx[i];

    if (reveal < 0.001) {
      // Collapse unborn point safely out of view
      outPos[i3] = 0;
      outPos[i3 + 1] = -999;
      outPos[i3 + 2] = 0;
      outYouth[i] = 0;
      continue;
    }

    if (reveal < 1) {
      const s = 0.12 + 0.88 * reveal;
      const anchor = pid >= 0 ? flower.parts[pid].anchor : flower.headCenter;
      x = anchor[0] + (x - anchor[0]) * s;
      y = anchor[1] + (y - anchor[1]) * s;
      z = anchor[2] + (z - anchor[2]) * s;
      youth = Math.sin(reveal * Math.PI) * 1.15;
    }

    if (pid >= 0) {
      const t = pT[i];
      const o = pid * 3;
      const flex = 0.25 + 0.75 * t * t;
      x += off[o] * flex;
      y += off[o + 1] * flex;
      z += off[o + 2] * flex;
      youth += glow[pid] * (0.35 + 0.65 * t);

      // Gentle ambient wind sway + slow breathing expansion
      const wind =
        motionScale *
        (0.022 + 0.02 * (y + 1.2)) *
        Math.sin(time * 1.05 + y * 0.9 + x * 0.6);
      const windZ = motionScale * 0.014 * Math.cos(time * 0.78 + z * 1.1 + y * 0.5);
      x += wind;
      z += windZ;
      if (t > 0.05) {
        const breathe = motionScale * 0.018 * Math.sin(time * 0.72) * t;
        x += (x - flower.headCenter[0]) * breathe;
        y += (y - flower.headCenter[1]) * breathe * 0.4;
        z += (z - flower.headCenter[2]) * breathe;
      }
    } else {
      // Ambient floating dust / pollen motes drift gracefully
      x += Math.sin(time * 0.42 + i * 1.7) * 0.16 * motionScale;
      y += ((time * 0.075 + i * 0.37) % 2.8) - 1.4 > 1.0 ? 0 : Math.sin(time * 0.31 + i * 2.1) * 0.18 * motionScale;
      z += Math.cos(time * 0.38 + i * 1.3) * 0.16 * motionScale;
    }

    // Expanding radial note/tap ripple flash
    for (let r = 0; r < ripples.length; r++) {
      const rp = ripples[r];
      const rad = rp.age * 2.6;
      const dx = x - rp.origin[0];
      const dy = y - rp.origin[1];
      const dz = z - rp.origin[2];
      const dist = Math.hypot(dx, dy, dz);
      const band = Math.exp(-Math.pow((dist - rad) * 3.4, 2));
      const fade = Math.max(0, 1 - rp.age / rp.maxAge);
      youth += band * fade * rp.strength * 1.35;
    }

    outPos[i3] = x;
    outPos[i3 + 1] = y;
    outPos[i3 + 2] = z;
    outYouth[i] = Math.min(1.6, youth);
  }
}
