import { getStemPoint, type FlowerGeometry, type PetalShape } from './flowerGeometry';
import type { PaletteConfig, RenderStyle } from './species';

export interface RippleEffect {
  x: number; // local bloom space
  y: number;
  age: number;
  maxAge: number;
  color: string;
  noteLabel: string;
}

export interface SparkGlyph {
  x: number;
  y: number;
  vx: number;
  vy: number;
  char: string;
  age: number;
  maxAge: number;
  color: string;
  size: number;
}

export interface FlowerLiveState {
  petalEnergy: Float32Array; // per petalId impulse (0..1.4)
  noteGlow: Float32Array; // per noteIndex glow (0..1)
  stemSway: number;
  stemVel: number;
  hoveredPetalId: number | null;
  activePetalId: number | null;
  ripples: RippleEffect[];
  sparks: SparkGlyph[];
}

export function createFlowerLiveState(geometry: FlowerGeometry): FlowerLiveState {
  return {
    petalEnergy: new Float32Array(Math.max(128, geometry.petals.length + 4)),
    noteGlow: new Float32Array(12),
    stemSway: 0,
    stemVel: 0,
    hoveredPetalId: null,
    activePetalId: null,
    ripples: [],
    sparks: [],
  };
}

export function stepFlowerPhysics(state: FlowerLiveState, dt: number): void {
  const clamped = Math.min(0.05, Math.max(0.001, dt));

  // Decay petal energies smoothly
  for (let i = 0; i < state.petalEnergy.length; i++) {
    if (state.petalEnergy[i] > 0.001) {
      state.petalEnergy[i] *= Math.exp(-3.4 * clamped);
    } else {
      state.petalEnergy[i] = 0;
    }
  }

  for (let i = 0; i < state.noteGlow.length; i++) {
    if (state.noteGlow[i] > 0.001) {
      state.noteGlow[i] *= Math.exp(-2.8 * clamped);
    } else {
      state.noteGlow[i] = 0;
    }
  }

  // Spring physics for stem sway
  const k = 28;
  const damping = 4.2;
  const acc = -k * state.stemSway - damping * state.stemVel;
  state.stemVel += acc * clamped;
  state.stemSway += state.stemVel * clamped;

  // Advance ripples
  for (let i = state.ripples.length - 1; i >= 0; i--) {
    state.ripples[i].age += clamped;
    if (state.ripples[i].age >= state.ripples[i].maxAge) {
      state.ripples.splice(i, 1);
    }
  }

  // Advance floating sparks
  for (let i = state.sparks.length - 1; i >= 0; i--) {
    const s = state.sparks[i];
    s.age += clamped;
    s.x += s.vx * clamped;
    s.y += s.vy * clamped;
    s.vy -= 0.14 * clamped; // delicate upward drift
    s.vx *= Math.exp(-1.5 * clamped);
    if (s.age >= s.maxAge) {
      state.sparks.splice(i, 1);
    }
  }
}

export function triggerPetalPluck(
  state: FlowerLiveState,
  geometry: FlowerGeometry,
  palette: PaletteConfig,
  noteIndex: number,
  noteLabel: string,
  specificPetalId?: number,
  intensity = 1.0
): PetalShape | null {
  const candidates = geometry.petals.filter((p) => p.noteIndex === noteIndex);
  const chosen =
    (specificPetalId !== undefined
      ? geometry.petals.find((p) => p.id === specificPetalId)
      : undefined) ??
    (candidates.length > 0 ? candidates[Math.floor(Math.random() * candidates.length)] : geometry.petals[0]);

  if (!chosen) return null;

  state.petalEnergy[chosen.id] = Math.min(1.5, Math.max(state.petalEnergy[chosen.id], intensity));
  // Subtle sympathetic resonance on sister petals sharing the same note
  candidates.forEach((p) => {
    if (p.id !== chosen.id) {
      state.petalEnergy[p.id] = Math.max(state.petalEnergy[p.id], intensity * 0.42);
    }
  });

  state.noteGlow[noteIndex % state.noteGlow.length] = Math.max(
    state.noteGlow[noteIndex % state.noteGlow.length],
    intensity
  );

  // Push stem slightly away from plucked petal side
  state.stemVel += (chosen.hitX >= 0 ? -1 : 1) * 0.22 * intensity;

  state.ripples.push({
    x: chosen.hitX,
    y: chosen.hitY,
    age: 0,
    maxAge: 1.45,
    color: palette.petals[3] ?? palette.accent,
    noteLabel,
  });

  // Burst of luminous glyph pollen
  const sparkChars = ['·', '∘', '✦', '∙', '*'];
  const count = Math.round(5 + intensity * 4);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const speed = 0.22 + Math.random() * 0.36;
    state.sparks.push({
      x: chosen.hitX,
      y: chosen.hitY,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 0.08,
      char: sparkChars[i % sparkChars.length],
      age: 0,
      maxAge: 0.9 + Math.random() * 0.65,
      color: i % 2 === 0 ? palette.center : palette.petals[4] ?? palette.accent,
      size: 0.055 + Math.random() * 0.04,
    });
  }

  return chosen;
}

export function hitTestFlower(
  geometry: FlowerGeometry,
  localX: number,
  localY: number
): PetalShape | null {
  // Check front-most petals first
  let best: PetalShape | null = null;
  let bestScore = Infinity;

  for (let i = geometry.petals.length - 1; i >= 0; i--) {
    const p = geometry.petals[i];
    const dx = localX - p.hitX;
    const dy = localY - p.hitY;
    const dist = Math.hypot(dx, dy);
    if (dist <= p.hitRadius) {
      // Bias slightly toward non-filament outer petals & closer center
      const score = dist / p.hitRadius + (p.isFilament ? 0.15 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = p;
      }
    }
  }
  return best;
}

function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const a = Math.max(0, Math.min(1, alpha));
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

function traceClosedCurve(ctx: CanvasRenderingContext2D, pts: Array<{ x: number; y: number }>, scale: number): void {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x * scale, pts[0].y * scale);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x * scale, pts[i].y * scale);
  }
  ctx.closePath();
}

export interface RenderOptions {
  cx: number;
  cy: number;
  radius: number;
  time: number;
  style: RenderStyle;
  palette: PaletteConfig;
  reducedMotion?: boolean;
  showHalo?: boolean;
  showStem?: boolean;
  showRipples?: boolean;
  compact?: boolean;
}

/**
 * Draws a living Glyphora flower directly onto a 2D canvas context.
 */
export function renderFlower(
  ctx: CanvasRenderingContext2D,
  geometry: FlowerGeometry,
  state: FlowerLiveState,
  opts: RenderOptions
): void {
  const { cx, cy, radius, time, style, palette, reducedMotion, showHalo = true, showStem = true, showRipples = true, compact = false } = opts;

  const breath = reducedMotion ? 0 : Math.sin(time * 0.95 + geometry.seed * 0.01) * 0.018;
  const sway = reducedMotion ? 0 : Math.sin(time * 0.62 + geometry.seed * 0.02) * 0.024 + state.stemSway;

  const originX = cx;
  const originY = cy + geometry.bloomOffsetY * radius * (showStem ? 1 : 0);

  ctx.save();

  // 1. Subtle radial ambient bloom aura
  if (showHalo) {
    const aura = ctx.createRadialGradient(originX, originY, radius * 0.08, originX, originY, radius * 1.45);
    const haloStrength = palette.mode === 'dark' ? 0.14 : 0.08;
    aura.addColorStop(0, hexWithAlpha(palette.halo, haloStrength + Math.max(...state.noteGlow) * 0.09));
    aura.addColorStop(0.55, hexWithAlpha(palette.halo, haloStrength * 0.35));
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(originX, originY, radius * 1.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Ambient botanical measurement halo ring (delicate archival framing on main stage)
  if (!compact) {
    ctx.save();
    ctx.translate(originX, originY);
    ctx.strokeStyle = hexWithAlpha(palette.ink, palette.mode === 'dark' ? 0.07 : 0.09);
    ctx.lineWidth = 0.8;
    ctx.setLineDash([2, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 3. Stem, thorns, and leaves anchored behind the bloom
  if (showStem) {
    ctx.save();
    ctx.translate(originX, originY);

    // Anchor bottom of stem slightly swayed inversely so bloom floats gracefully
    const sc = geometry.stemCurve;
    const bx = sc.x1 * radius - sway * radius * 0.18;
    const by = sc.y1 * radius;

    // Continuous stem curve
    ctx.beginPath();
    ctx.moveTo(sc.x0 * radius, sc.y0 * radius);
    ctx.bezierCurveTo(
      sc.cp1x * radius + sway * radius * 0.1,
      sc.cp1y * radius,
      sc.cp2x * radius,
      sc.cp2y * radius,
      bx,
      by
    );
    ctx.strokeStyle = hexWithAlpha(palette.stem, style === 'glyphs' ? 0.48 : 0.85);
    ctx.lineWidth = Math.max(1.2, radius * 0.022);
    ctx.lineCap = 'round';
    ctx.stroke();

    // Rose thorns
    if (geometry.thorns.length > 0) {
      geometry.thorns.forEach((th) => {
        const pt = getStemPoint(sc, th.t);
        const px = pt.x * radius;
        const py = pt.y * radius;
        ctx.beginPath();
        ctx.moveTo(px, py - radius * 0.025);
        ctx.lineTo(px + th.side * radius * 0.068, py - radius * 0.01);
        ctx.lineTo(px, py + radius * 0.024);
        ctx.closePath();
        ctx.fillStyle = hexWithAlpha(palette.stem, 0.82);
        ctx.fill();
      });
    }

    // Stem glyph spine
    if (style !== 'botanical' && !compact) {
      ctx.font = `${Math.max(8, Math.round(radius * 0.068))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = hexWithAlpha(palette.stem, 0.66);
      geometry.stemGlyphs.forEach((g) => {
        ctx.save();
        ctx.translate(g.x * radius, g.y * radius);
        ctx.rotate(g.rot);
        ctx.fillText(g.char, 0, 0);
        ctx.restore();
      });
    }

    // Leaves
    geometry.leaves.forEach((leaf, li) => {
      const pt = getStemPoint(sc, leaf.attachT);
      const leafBreath = reducedMotion ? 0 : Math.sin(time * 0.8 + li * 1.4) * 0.03;
      ctx.save();
      ctx.translate(pt.x * radius, pt.y * radius);
      ctx.rotate(leaf.angle + sway * 0.35 + leafBreath);

      if (style === 'botanical' || style === 'hybrid') {
        const lg = ctx.createLinearGradient(0, 0, 0, -leaf.length * radius);
        lg.addColorStop(0, hexWithAlpha(palette.leaf, 0.72));
        lg.addColorStop(1, hexWithAlpha(palette.stem, 0.56));
        traceClosedCurve(ctx, leaf.outline, radius);
        ctx.fillStyle = lg;
        ctx.fill();
        ctx.strokeStyle = hexWithAlpha(palette.stem, 0.75);
        ctx.lineWidth = Math.max(0.7, radius * 0.005);
        ctx.stroke();

        // Midrib vein
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -leaf.length * radius * 0.92);
        ctx.strokeStyle = hexWithAlpha(palette.stem, 0.55);
        ctx.stroke();
      }

      if (style === 'glyphs' || style === 'hybrid') {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const alphaMult = style === 'hybrid' ? 0.58 : 0.92;
        leaf.glyphs.forEach((g) => {
          ctx.save();
          ctx.translate(g.x * radius, g.y * radius);
          ctx.rotate(g.rot);
          ctx.font = `${Math.max(7, Math.round(g.size * radius))}px "JetBrains Mono", monospace`;
          ctx.fillStyle = hexWithAlpha(palette.leaf, g.alpha * alphaMult);
          ctx.fillText(g.char, 0, 0);
          ctx.restore();
        });
      }

      ctx.restore();
    });

    ctx.restore();
  }

  // 4. Bloom transform group
  ctx.translate(originX, originY);
  ctx.rotate(sway * 0.5);
  ctx.scale(1 + breath, 1 + breath);

  // 5. Render each petal back-to-front
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < geometry.petals.length; i++) {
    const p = geometry.petals[i];
    const energy = state.petalEnergy[p.id] ?? 0;
    const isHovered = state.hoveredPetalId === p.id;
    const hoverBoost = isHovered ? 0.24 : 0;
    const flutter = reducedMotion ? 0 : Math.sin(time * 1.15 + p.phase) * 0.018;
    const scaleBoost = 1 + energy * 0.095 + hoverBoost * 0.22;

    ctx.save();
    ctx.translate(p.cx * radius, p.cy * radius);
    ctx.rotate(p.angle + flutter + energy * 0.055 * (p.id % 2 === 0 ? 1 : -1));
    ctx.scale(scaleBoost, scaleBoost);

    if (p.isFilament) {
      // Passion flower corona wavy filament
      if (p.outline.length > 1) {
        ctx.beginPath();
        ctx.moveTo(0, -0.14 * radius);
        p.outline.forEach((pt) => ctx.lineTo(pt.x * radius, pt.y * radius));
        ctx.strokeStyle = hexWithAlpha(
          palette.petals[p.filamentColor ?? 2] ?? palette.accent,
          style === 'glyphs' ? 0.26 + energy * 0.55 : 0.72 + energy * 0.28
        );
        ctx.lineWidth = Math.max(0.9, radius * (0.008 + energy * 0.006));
        ctx.stroke();
      }
      if (style !== 'botanical') {
        p.glyphs.forEach((g) => {
          const baseColor = palette.petals[g.colorTier] ?? palette.accent;
          const col = energy > 0.35 || isHovered ? palette.petals[4] ?? palette.ink : baseColor;
          ctx.font = `${Math.max(7, Math.round(g.size * radius * (1 + energy * 0.2)))}px "JetBrains Mono", monospace`;
          ctx.fillStyle = hexWithAlpha(col, Math.min(1, g.alpha + energy * 0.4 + hoverBoost));
          ctx.fillText(g.char, g.x * radius, g.y * radius);
        });
      }
      ctx.restore();
      continue;
    }

    const baseColor = palette.petals[p.colorTier] ?? palette.petals[1];
    const outerColor = palette.petals[Math.min(4, p.colorTier + 1)] ?? palette.accent;
    const tipHighlight = palette.petals[4] ?? palette.ink;
    const deepCore = palette.petals[0];

    // Translucent botanical fill for 'botanical' & 'hybrid' (and faint silhouette veil in 'glyphs')
    if (style === 'botanical' || style === 'hybrid') {
      const grad = ctx.createLinearGradient(0, 0, 0, -p.length * radius);
      grad.addColorStop(0, hexWithAlpha(deepCore, style === 'hybrid' ? 0.62 : 0.88));
      grad.addColorStop(0.55, hexWithAlpha(baseColor, style === 'hybrid' ? 0.54 : 0.86));
      grad.addColorStop(0.92, hexWithAlpha(outerColor, style === 'hybrid' ? 0.68 : 0.92));
      grad.addColorStop(1, hexWithAlpha(tipHighlight, 0.9));

      traceClosedCurve(ctx, p.outline, radius);
      ctx.fillStyle = grad;
      ctx.fill();

      // Crisp hairline botanical contour
      ctx.strokeStyle = hexWithAlpha(
        energy > 0.25 || isHovered ? tipHighlight : outerColor,
        0.52 + energy * 0.45 + hoverBoost
      );
      ctx.lineWidth = Math.max(0.75, radius * (0.0045 + energy * 0.004));
      ctx.stroke();

      // Fine-line petal veins
      ctx.strokeStyle = hexWithAlpha(tipHighlight, (style === 'hybrid' ? 0.16 : 0.22) + energy * 0.28);
      ctx.lineWidth = Math.max(0.5, radius * 0.003);
      p.veins.forEach((vein) => {
        if (vein.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(vein[0].x * radius, vein[0].y * radius);
        for (let k = 1; k < vein.length; k++) {
          ctx.lineTo(vein[k].x * radius, vein[k].y * radius);
        }
        ctx.stroke();
      });
    } else {
      // Pure 'glyphs' mode: faint velvet depth shadow so layered rose petals remain sculptural!
      const veilGrad = ctx.createLinearGradient(0, 0, 0, -p.length * radius);
      veilGrad.addColorStop(0, hexWithAlpha(palette.bg, 0.78));
      veilGrad.addColorStop(0.55, hexWithAlpha(deepCore, 0.34 + energy * 0.18));
      veilGrad.addColorStop(1, hexWithAlpha(baseColor, 0.22 + energy * 0.32 + hoverBoost * 0.3));

      traceClosedCurve(ctx, p.outline, radius);
      ctx.fillStyle = veilGrad;
      ctx.fill();

      // Delicate whisper-thin petal edge line
      ctx.strokeStyle = hexWithAlpha(
        energy > 0.3 || isHovered ? tipHighlight : outerColor,
        0.24 + energy * 0.48 + hoverBoost * 0.65
      );
      ctx.lineWidth = Math.max(0.55, radius * 0.0032);
      ctx.stroke();
    }

    // Typographic glyph field for 'glyphs' and 'hybrid'
    if (style === 'glyphs' || style === 'hybrid') {
      const densitySkip = compact ? 2 : 1;
      const alphaScale = style === 'hybrid' ? 0.56 : 0.96;
      for (let gi = 0; gi < p.glyphs.length; gi += densitySkip) {
        const g = p.glyphs[gi];
        const col =
          energy > 0.45 && g.layer === 'edge'
            ? tipHighlight
            : isHovered && g.layer === 'edge'
              ? tipHighlight
              : palette.petals[g.colorTier] ?? baseColor;

        const fontSize = Math.max(6.5, Math.round(g.size * radius * (1 + energy * 0.24 + (compact ? 0.24 : 0))));
        ctx.font = `${fontSize}px "JetBrains Mono", monospace`;
        ctx.fillStyle = hexWithAlpha(col, Math.min(1, g.alpha * alphaScale + energy * 0.36 + hoverBoost * 0.5));

        if (compact) {
          ctx.fillText(g.char, g.x * radius, g.y * radius);
        } else {
          ctx.save();
          ctx.translate(g.x * radius, g.y * radius);
          ctx.rotate(g.rot);
          ctx.fillText(g.char, 0, 0);
          ctx.restore();
        }
      }
    }

    ctx.restore();
  }

  // 6. Center disk / seed receptacle / beard dots
  geometry.centerDots.forEach((d) => {
    const glow = state.noteGlow[d.noteIndex % state.noteGlow.length] ?? 0;
    const pulse = reducedMotion ? 0 : Math.sin(time * 1.8 + d.phase) * 0.14;
    const col =
      d.colorType === 'center'
        ? palette.center
        : d.colorType === 'centerAlt'
          ? palette.centerAlt
          : palette.petals[4] ?? palette.ink;

    if (style === 'botanical') {
      ctx.beginPath();
      ctx.arc(d.x * radius, d.y * radius, d.r * radius * (1 + pulse + glow * 0.45), 0, Math.PI * 2);
      ctx.fillStyle = hexWithAlpha(col, Math.min(1, d.alpha + glow * 0.25));
      ctx.fill();
    } else {
      ctx.font = `${Math.max(7, Math.round(d.r * radius * 5.2 * (1 + glow * 0.3)))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = hexWithAlpha(col, Math.min(1, d.alpha + glow * 0.3));
      ctx.fillText(d.char, d.x * radius, d.y * radius);
    }
  });

  // 7. Prominent arching stamens (lily & passion flower)
  geometry.stamens.forEach((st) => {
    const glow = state.noteGlow[st.noteIndex % state.noteGlow.length] ?? 0;
    const wob = reducedMotion ? 0 : Math.sin(time * 1.4 + st.noteIndex) * 0.015;
    const ex = (st.x1 + wob) * radius;
    const ey = st.y1 * radius;

    ctx.beginPath();
    ctx.moveTo(st.x0 * radius, st.y0 * radius);
    ctx.quadraticCurveTo(st.cpX * radius, st.cpY * radius, ex, ey);
    ctx.strokeStyle = hexWithAlpha(palette.center, 0.7 + glow * 0.3);
    ctx.lineWidth = Math.max(1, radius * 0.008);
    ctx.stroke();

    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(st.antherAngle);
    if (style === 'botanical') {
      ctx.beginPath();
      ctx.ellipse(0, 0, st.antherSize * radius, st.antherSize * radius * 0.36, 0, 0, Math.PI * 2);
      ctx.fillStyle = hexWithAlpha(palette.centerAlt, 0.94);
      ctx.fill();
    } else {
      ctx.font = `${Math.max(9, Math.round(st.antherSize * radius * 1.7))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = hexWithAlpha(palette.center, 0.96);
      ctx.fillText('═', 0, 0);
    }
    ctx.restore();
  });

  // 8. Drifting ambient glyph spores around the bloom
  if (!compact) {
    geometry.ambientSeeds.forEach((sp) => {
      const a = sp.angle + (reducedMotion ? 0 : time * sp.speed * 0.14);
      const r = (sp.dist + (reducedMotion ? 0 : Math.sin(time * 0.7 + sp.phase) * 0.06)) * radius;
      const sx = Math.cos(a) * r;
      const sy = Math.sin(a) * r;
      const twinkle = 0.18 + (reducedMotion ? 0.12 : (Math.sin(time * 1.5 + sp.phase) * 0.5 + 0.5) * 0.34);
      ctx.font = `${Math.max(8, Math.round(sp.size * radius * 1.4))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = hexWithAlpha(palette.ink, twinkle);
      ctx.fillText(sp.char, sx, sy);
    });
  }

  // 9. Harmonic pluck ripples & quiet floating note indicators
  if (showRipples) {
    state.ripples.forEach((rp) => {
      const p = rp.age / rp.maxAge;
      const eased = 1 - Math.pow(1 - p, 3);
      const rr = (0.08 + eased * 0.62) * radius;
      const alpha = (1 - p) * 0.62;

      ctx.beginPath();
      ctx.arc(rp.x * radius, rp.y * radius, rr, 0, Math.PI * 2);
      ctx.strokeStyle = hexWithAlpha(rp.color, alpha);
      ctx.lineWidth = Math.max(0.8, (1 - p) * 1.8);
      ctx.stroke();

      // Quiet rising note label (e.g. D4, F#4)
      ctx.font = `500 ${Math.max(10, Math.round(radius * 0.072))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = hexWithAlpha(palette.ink, (1 - p) * 0.88);
      ctx.fillText(rp.noteLabel, rp.x * radius, (rp.y - eased * 0.34) * radius);
    });

    state.sparks.forEach((sp) => {
      const p = sp.age / sp.maxAge;
      ctx.font = `${Math.max(7, Math.round(sp.size * radius * 1.8))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = hexWithAlpha(sp.color, (1 - p) * 0.88);
      ctx.fillText(sp.char, sp.x * radius, sp.y * radius);
    });
  }

  ctx.restore();
}
