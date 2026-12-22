import { SeededRNG } from './rng';
import { SPECIES, type SpeciesId } from './species';

export interface GlyphPoint {
  x: number; // local petal or bloom coords
  y: number;
  rot: number;
  char: string;
  size: number;
  alpha: number;
  layer: 'petal' | 'edge' | 'vein' | 'core' | 'stamen' | 'stem' | 'leaf';
  colorTier: number; // 0..4 index into palette.petals, or -1 center, -2 centerAlt, -3 stem, -4 leaf
}

export interface PetalShape {
  id: number;
  noteIndex: number;
  layerIndex: number; // draw order (0 = back, higher = front)
  /** Anchor offset relative to bloom center (normalized, bloom radius ≈ 1.0) */
  cx: number;
  cy: number;
  /** Orientation angle in radians */
  angle: number;
  /** Petal length & width in normalized units */
  length: number;
  width: number;
  /** Tip pointiness (0 = rounded cup, 1 = sharp pointed) */
  pointiness: number;
  /** Cupping / curl amount for rolled rose lips or recurved lily tepals */
  curl: number;
  /** Asymmetry skew */
  skew: number;
  /** Visual notch at tip (rose heart edge) */
  notch: number;
  /** Base pigment tier 0..4 */
  colorTier: number;
  /** Outline curve points in local petal space (base at 0,0, tip at 0,-length) */
  outline: Array<{ x: number; y: number }>;
  /** Midrib/vein guide lines */
  veins: Array<Array<{ x: number; y: number }>>;
  /** Precomputed glyphs in local petal space */
  glyphs: GlyphPoint[];
  /** Hit-test center in bloom coords */
  hitX: number;
  hitY: number;
  hitRadius: number;
  /** Subtle ambient phase offset */
  phase: number;
  /** Override for pure filament rays (passion flower corona) */
  isFilament?: boolean;
  filamentColor?: number;
}

export interface CenterDiscDot {
  x: number;
  y: number;
  r: number;
  char: string;
  colorType: 'center' | 'centerAlt' | 'petalHigh';
  alpha: number;
  noteIndex: number;
  phase: number;
}

export interface StamenLine {
  x0: number;
  y0: number;
  cpX: number;
  cpY: number;
  x1: number;
  y1: number;
  antherAngle: number;
  antherSize: number;
  noteIndex: number;
}

export interface LeafDef {
  attachT: number; // 0..1 along stem from top
  side: -1 | 1;
  angle: number;
  length: number;
  width: number;
  serrated: boolean;
  outline: Array<{ x: number; y: number }>;
  glyphs: GlyphPoint[];
}

export interface FlowerGeometry {
  species: SpeciesId;
  seed: number;
  petals: PetalShape[];
  centerDots: CenterDiscDot[];
  stamens: StamenLine[];
  leaves: LeafDef[];
  stemCurve: {
    x0: number;
    y0: number;
    cp1x: number;
    cp1y: number;
    cp2x: number;
    cp2y: number;
    x1: number;
    y1: number;
  };
  thorns: Array<{ t: number; side: -1 | 1 }>;
  bloomOffsetY: number; // normalized vertical offset for balanced composition
  stemGlyphs: GlyphPoint[];
  ambientSeeds: Array<{ angle: number; dist: number; size: number; char: string; speed: number; phase: number }>;
}

/**
 * Generates a closed organic petal contour in local space
 * where base sits at (0, 0) and tip reaches (0, -length).
 */
function buildPetalOutline(
  length: number,
  width: number,
  pointiness: number,
  curl: number,
  skew: number,
  notch: number,
  steps = 22
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  const half = steps / 2;

  for (let i = 0; i <= steps; i++) {
    const isRight = i <= half;
    const t = isRight ? i / half : (steps - i) / half; // 0 at base, 1 at tip
    const side = isRight ? 1 : -1;

    // Width envelope: fuller near upper third for roses/orchids, sleeker for lotus/lily
    const power = 0.72 + pointiness * 0.68;
    const bulge = Math.sin(Math.pow(t, 0.78) * Math.PI);
    const wideEnvelope =
      (1 - pointiness * 0.38) * Math.sin(Math.pow(t, 0.56) * Math.PI) +
      pointiness * 0.38 * Math.pow(bulge, power);

    // Rolled lip flare near t = 0.75..0.95
    const lipFlare = curl * Math.pow(Math.max(0, t - 0.55) / 0.45, 2) * 0.22;
    let x = side * width * 0.5 * (wideEnvelope + lipFlare);
    x += skew * t * t * width * 0.35;

    let y = -t * length;
    // Heart-like rose notch dip right at tip
    if (notch > 0 && t > 0.85) {
      const dip = Math.pow((t - 0.85) / 0.15, 2) * notch * length * 0.08;
      y += dip * (1 - Math.abs(side) * 0.1);
    }

    // Subtle ruffled curl displacement along outer edge
    if (curl !== 0 && t > 0.6) {
      y += Math.sin(t * Math.PI * 3.5) * curl * length * 0.032;
    }

    pts.push({ x, y });
  }
  return pts;
}

function buildPetalVeins(
  length: number,
  width: number,
  pointiness: number,
  skew: number,
  count = 5
): Array<Array<{ x: number; y: number }>> {
  const veins: Array<Array<{ x: number; y: number }>> = [];
  for (let v = 0; v < count; v++) {
    const spread = count === 1 ? 0 : (v / (count - 1)) * 2 - 1;
    const pts: Array<{ x: number; y: number }> = [];
    const segs = 10;
    const veinLen = length * (0.86 - Math.abs(spread) * 0.22);
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const wFactor = Math.sin(Math.pow(t, 0.72) * Math.PI * (0.82 + pointiness * 0.1));
      const x = spread * width * 0.34 * wFactor + skew * t * t * width * 0.28;
      const y = -t * veinLen;
      pts.push({ x, y });
    }
    veins.push(pts);
  }
  return veins;
}

function populatePetalGlyphs(
  rng: SeededRNG,
  species: SpeciesId,
  length: number,
  width: number,
  pointiness: number,
  curl: number,
  skew: number,
  colorTier: number,
  densityScale = 1.0
): GlyphPoint[] {
  const cfg = SPECIES[species];
  const glyphs: GlyphPoint[] = [];

  const rows = Math.max(5, Math.round(length * 22 * densityScale));
  for (let r = 1; r <= rows; r++) {
    const t = r / (rows + 0.4);
    const bulge = Math.sin(Math.pow(t, 0.68) * Math.PI);
    const halfW = width * 0.5 * (bulge * (1 - pointiness * 0.22) + curl * Math.pow(t, 3) * 0.08);
    const cols = Math.max(2, Math.round(halfW * 2 * 22 * densityScale));

    for (let c = 0; c < cols; c++) {
      const v = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
      const isEdge = c === 0 || c === cols - 1 || r === rows;
      const jitterX = rng.jitter(0.012);
      const jitterY = rng.jitter(0.012);
      const x = v * halfW + skew * t * t * width * 0.32 + jitterX;
      const y = -t * length + jitterY;

      // Skip a few inner spots organically so petals breathe
      if (!isEdge && rng.chance(0.18)) continue;

      const rot = -Math.PI / 2 + v * 0.55 + rng.jitter(0.18);
      const char = isEdge
        ? rng.pick(cfg.edgeGlyphs)
        : t > 0.72 && rng.chance(0.42)
          ? rng.pick(cfg.edgeGlyphs)
          : rng.pick(cfg.petalGlyphs);

      // Luminous rim near tip & edges, deeper near base
      const tier = isEdge
        ? Math.min(4, colorTier + 1)
        : t > 0.7
          ? Math.min(4, colorTier + 1)
          : t < 0.28
            ? Math.max(0, colorTier - 1)
            : colorTier;

      glyphs.push({
        x,
        y,
        rot,
        char,
        size: isEdge ? rng.range(0.068, 0.095) : rng.range(0.056, 0.082),
        alpha: isEdge ? rng.range(0.78, 0.98) : 0.35 + t * 0.45 + rng.jitter(0.08),
        layer: isEdge ? 'edge' : 'petal',
        colorTier: tier,
      });
    }
  }
  return glyphs;
}

function buildLeaf(
  rng: SeededRNG,
  species: SpeciesId,
  attachT: number,
  side: -1 | 1,
  angle: number,
  length: number,
  width: number,
  serrated: boolean
): LeafDef {
  const outline: Array<{ x: number; y: number }> = [];
  const steps = 20;
  const half = steps / 2;
  for (let i = 0; i <= steps; i++) {
    const isRight = i <= half;
    const t = isRight ? i / half : (steps - i) / half;
    const s = isRight ? 1 : -1;
    let w = width * 0.5 * Math.sin(Math.pow(t, 0.74) * Math.PI);
    if (serrated && t > 0.12 && t < 0.92) {
      w *= 1 + (i % 2 === 0 ? 0.14 : -0.04);
    }
    outline.push({ x: s * w, y: -t * length });
  }

  const cfg = SPECIES[species];
  const glyphs: GlyphPoint[] = [];
  const rows = Math.max(5, Math.round(length * 19));
  for (let r = 1; r <= rows; r++) {
    const t = r / (rows + 0.5);
    const halfW = width * 0.5 * Math.sin(Math.pow(t, 0.74) * Math.PI);
    const cols = Math.max(2, Math.round(halfW * 2 * 16));
    for (let c = 0; c < cols; c++) {
      const v = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
      const isEdge = c === 0 || c === cols - 1 || r === rows;
      const isMid = Math.abs(v) < 0.16;
      if (!isEdge && !isMid && rng.chance(0.26)) continue;
      glyphs.push({
        x: v * halfW + rng.jitter(0.01),
        y: -t * length + rng.jitter(0.01),
        rot: isMid ? 0 : v * 0.65,
        char: isMid ? '│' : isEdge ? rng.pick(['╱', '╲', '·', '∙']) : rng.pick(cfg.petalGlyphs),
        size: isEdge || isMid ? 0.068 : 0.056,
        alpha: isMid ? 0.78 : isEdge ? 0.68 : 0.42,
        layer: 'leaf',
        colorTier: -4,
      });
    }
  }

  return { attachT, side, angle, length, width, serrated, outline, glyphs };
}

function sampleCubic(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number
): number {
  const mt = 1 - t;
  return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3;
}

export function generateFlowerGeometry(species: SpeciesId, seed: number): FlowerGeometry {
  const rng = new SeededRNG(seed * 2654435761 ^ species.charCodeAt(0) * 97);
  const cfg = SPECIES[species];
  const petals: PetalShape[] = [];
  const centerDots: CenterDiscDot[] = [];
  const stamens: StamenLine[] = [];
  const leaves: LeafDef[] = [];
  const thorns: Array<{ t: number; side: -1 | 1 }> = [];
  let bloomOffsetY = -0.18;

  const bend = rng.range(-0.18, 0.18);
  const stemCurve = {
    x0: 0,
    y0: 0.08,
    cp1x: bend * 0.6,
    cp1y: 0.52,
    cp2x: -bend * 0.9,
    cp2y: 1.05,
    x1: bend * 0.35,
    y1: 1.48,
  };

  let petalId = 0;

  if (species === 'rose') {
    // Sculptural layered spiral garden rose (outer broad reflexed -> tight coiled velvet bud)
    bloomOffsetY = -0.22;
    const rings = [
      { count: rng.int(7, 8), dist: 0.24, len: 0.72, wid: 0.58, tier: 2, curl: 0.52, notch: 0.75, dens: 0.95 },
      { count: rng.int(7, 8), dist: 0.2, len: 0.62, wid: 0.52, tier: 2, curl: 0.44, notch: 0.65, dens: 0.92 },
      { count: rng.int(6, 7), dist: 0.14, len: 0.5, wid: 0.44, tier: 1, curl: 0.34, notch: 0.48, dens: 0.9 },
      { count: rng.int(5, 6), dist: 0.09, len: 0.39, wid: 0.34, tier: 1, curl: 0.24, notch: 0.35, dens: 0.85 },
      { count: 5, dist: 0.04, len: 0.27, wid: 0.24, tier: 0, curl: 0.18, notch: 0.2, dens: 0.82 },
    ];

    rings.forEach((ring, ri) => {
      const startAngle = ri * 0.58 + rng.range(0, Math.PI * 2);
      for (let i = 0; i < ring.count; i++) {
        const a = startAngle + (i / ring.count) * Math.PI * 2 + rng.jitter(0.14);
        const len = ring.len * rng.range(0.92, 1.08);
        const wid = ring.wid * rng.range(0.93, 1.08);
        const dist = ring.dist * rng.range(0.85, 1.15);
        const cx = Math.cos(a) * dist;
        const cy = Math.sin(a) * dist;
        const rotAngle = a + Math.PI / 2 + rng.jitter(0.08);
        const skew = rng.jitter(0.26);
        const noteIndex = (i + ri * 2) % cfg.noteCount;
        const colorTier = Math.min(4, ring.tier + (rng.chance(0.32) ? 1 : 0));

        const outline = buildPetalOutline(len, wid, 0.14, ring.curl, skew, ring.notch, 24);
        const veins = buildPetalVeins(len, wid, 0.14, skew, 5);
        const glyphs = populatePetalGlyphs(rng, species, len, wid, 0.14, ring.curl, skew, colorTier, ring.dens);

        petals.push({
          id: petalId++,
          noteIndex,
          layerIndex: ri,
          cx,
          cy,
          angle: rotAngle,
          length: len,
          width: wid,
          pointiness: 0.14,
          curl: ring.curl,
          skew,
          notch: ring.notch,
          colorTier,
          outline,
          veins,
          glyphs,
          hitX: cx + Math.cos(a) * len * 0.52,
          hitY: cy + Math.sin(a) * len * 0.52,
          hitRadius: Math.max(len, wid) * 0.42,
          phase: rng.range(0, Math.PI * 2),
        });
      }
    });

    // Tight inner spiral core glyphs
    const coreCount = 26;
    for (let i = 0; i < coreCount; i++) {
      const t = i / coreCount;
      const a = i * 2.39996 + rng.jitter(0.08);
      const r = Math.sqrt(t) * 0.17;
      centerDots.push({
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        r: rng.range(0.014, 0.025),
        char: rng.pick(cfg.coreGlyphs),
        colorType: i < 8 ? 'center' : 'petalHigh',
        alpha: 0.65 + (1 - t) * 0.3,
        noteIndex: i % cfg.noteCount,
        phase: rng.range(0, Math.PI * 2),
      });
    }

    leaves.push(buildLeaf(rng, species, 0.34, -1, -1.08, 0.56, 0.3, true));
    leaves.push(buildLeaf(rng, species, 0.42, 1, 1.02, 0.52, 0.28, true));
    leaves.push(buildLeaf(rng, species, 0.68, -1, -1.2, 0.46, 0.25, true));
    thorns.push({ t: 0.22, side: 1 }, { t: 0.54, side: -1 }, { t: 0.78, side: 1 });
  } else if (species === 'lotus') {
    bloomOffsetY = -0.2;
    const rings = [
      { count: 12, dist: 0.18, len: 0.84, wid: 0.36, tier: 1, point: 0.72 },
      { count: 10, dist: 0.15, len: 0.71, wid: 0.33, tier: 2, point: 0.78 },
      { count: 8, dist: 0.12, len: 0.56, wid: 0.29, tier: 3, point: 0.85 },
    ];

    rings.forEach((ring, ri) => {
      const start = ri * (Math.PI / ring.count) + rng.range(0, 0.2);
      for (let i = 0; i < ring.count; i++) {
        const a = start + (i / ring.count) * Math.PI * 2;
        const len = ring.len * rng.range(0.95, 1.05);
        const wid = ring.wid * rng.range(0.95, 1.05);
        const cx = Math.cos(a) * ring.dist;
        const cy = Math.sin(a) * ring.dist;
        const outline = buildPetalOutline(len, wid, ring.point, 0.08, 0, 0, 22);
        const veins = buildPetalVeins(len, wid, ring.point, 0, 5);
        const glyphs = populatePetalGlyphs(rng, species, len, wid, ring.point, 0.08, 0, ring.tier, 0.92);

        petals.push({
          id: petalId++,
          noteIndex: i % cfg.noteCount,
          layerIndex: ri,
          cx,
          cy,
          angle: a + Math.PI / 2,
          length: len,
          width: wid,
          pointiness: ring.point,
          curl: 0.08,
          skew: 0,
          notch: 0,
          colorTier: ring.tier,
          outline,
          veins,
          glyphs,
          hitX: cx + Math.cos(a) * len * 0.58,
          hitY: cy + Math.sin(a) * len * 0.58,
          hitRadius: wid * 0.55,
          phase: rng.range(0, Math.PI * 2),
        });
      }
    });

    // Golden lotus seed pod receptacle with concentric carpel rings
    for (let i = 0; i < 48; i++) {
      const t = i / 48;
      const a = i * 2.39996;
      const r = Math.sqrt(t) * 0.21;
      centerDots.push({
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        r: i < 16 ? 0.02 : 0.014,
        char: i < 16 ? 'o' : rng.pick(cfg.coreGlyphs),
        colorType: i < 16 ? 'centerAlt' : 'center',
        alpha: 0.92,
        noteIndex: i % cfg.noteCount,
        phase: rng.range(0, Math.PI * 2),
      });
    }

    leaves.push(buildLeaf(rng, species, 0.72, -1, -1.25, 0.65, 0.48, false));
    leaves.push(buildLeaf(rng, species, 0.76, 1, 1.2, 0.6, 0.44, false));
  } else if (species === 'orchid') {
    // Bilateral butterfly symmetry: dorsal sepal, 2 lower sepals, 2 broad wings, central spotted lip
    bloomOffsetY = -0.18;
    const parts = [
      // 3 narrower back sepals
      { angle: -Math.PI / 2, len: 0.86, wid: 0.34, point: 0.65, tier: 1, layer: 0, note: 0, curl: 0.14 },
      { angle: Math.PI / 2 - 0.62, len: 0.8, wid: 0.32, point: 0.62, tier: 1, layer: 0, note: 1, curl: 0.12 },
      { angle: Math.PI / 2 + 0.62, len: 0.8, wid: 0.32, point: 0.62, tier: 1, layer: 0, note: 2, curl: 0.12 },
      // 2 sweeping broad lateral wing petals
      { angle: -0.14, len: 0.96, wid: 0.72, point: 0.22, tier: 2, layer: 1, note: 3, curl: 0.26 },
      { angle: Math.PI + 0.14, len: 0.96, wid: 0.72, point: 0.22, tier: 2, layer: 1, note: 4, curl: 0.26 },
      // Lower lip (labellum) — 3 sculpted lobes
      { angle: Math.PI / 2, len: 0.48, wid: 0.42, point: 0.35, tier: 3, layer: 2, note: 5, curl: 0.32 },
      { angle: Math.PI / 2 - 0.92, len: 0.32, wid: 0.24, point: 0.4, tier: 3, layer: 2, note: 6, curl: 0.2 },
      { angle: Math.PI / 2 + 0.92, len: 0.32, wid: 0.24, point: 0.4, tier: 3, layer: 2, note: 7, curl: 0.2 },
    ];

    parts.forEach((p) => {
      const len = p.len * rng.range(0.95, 1.05);
      const wid = p.wid * rng.range(0.95, 1.05);
      const outline = buildPetalOutline(len, wid, p.point, p.curl, 0, p.layer === 2 ? 0.3 : 0, 26);
      const veins = buildPetalVeins(len, wid, p.point, 0, p.layer === 1 ? 7 : 5);
      const glyphs = populatePetalGlyphs(rng, species, len, wid, p.point, p.curl, 0, p.tier, 1.02);

      petals.push({
        id: petalId++,
        noteIndex: p.note,
        layerIndex: p.layer,
        cx: Math.cos(p.angle) * 0.06,
        cy: Math.sin(p.angle) * 0.06,
        angle: p.angle + Math.PI / 2,
        length: len,
        width: wid,
        pointiness: p.point,
        curl: p.curl,
        skew: 0,
        notch: 0,
        colorTier: p.tier,
        outline,
        veins,
        glyphs,
        hitX: Math.cos(p.angle) * len * 0.56,
        hitY: Math.sin(p.angle) * len * 0.56,
        hitRadius: Math.max(len, wid) * 0.4,
        phase: rng.range(0, Math.PI * 2),
      });
    });

    // Spotted labellum crest dots
    for (let i = 0; i < 34; i++) {
      const a = rng.range(0.4, Math.PI - 0.4);
      const r = rng.range(0.03, 0.24);
      centerDots.push({
        x: Math.cos(a) * r * 0.9,
        y: Math.sin(a) * r * 1.1 - 0.02,
        r: rng.range(0.012, 0.022),
        char: rng.pick(cfg.coreGlyphs),
        colorType: i < 12 ? 'center' : 'centerAlt',
        alpha: 0.9,
        noteIndex: i % cfg.noteCount,
        phase: rng.range(0, Math.PI * 2),
      });
    }

    leaves.push(buildLeaf(rng, species, 0.62, -1, -1.32, 0.62, 0.28, false));
    leaves.push(buildLeaf(rng, species, 0.72, 1, 1.24, 0.56, 0.26, false));
  } else if (species === 'passion') {
    // 10 pale alternating tepals beneath an intricate radial corona of wavy filaments
    bloomOffsetY = -0.18;
    const outerCount = 10;
    for (let i = 0; i < outerCount; i++) {
      const a = (i / outerCount) * Math.PI * 2 - Math.PI / 2;
      const isSepal = i % 2 === 0;
      const len = isSepal ? 0.98 : 0.92;
      const wid = isSepal ? 0.28 : 0.25;
      const outline = buildPetalOutline(len, wid, 0.52, 0.06, 0, 0, 20);
      const veins = buildPetalVeins(len, wid, 0.52, 0, 3);
      const glyphs = populatePetalGlyphs(rng, species, len, wid, 0.52, 0.06, 0, isSepal ? 3 : 2, 0.95);

      petals.push({
        id: petalId++,
        noteIndex: i % cfg.noteCount,
        layerIndex: 0,
        cx: 0,
        cy: 0,
        angle: a + Math.PI / 2,
        length: len,
        width: wid,
        pointiness: 0.52,
        curl: 0.06,
        skew: 0,
        notch: 0,
        colorTier: isSepal ? 3 : 2,
        outline,
        veins,
        glyphs,
        hitX: Math.cos(a) * len * 0.66,
        hitY: Math.sin(a) * len * 0.66,
        hitRadius: wid * 0.52,
        phase: rng.range(0, Math.PI * 2),
      });
    }

    // Iconic wavy radial corona filament crown (76 filaments banded by glyph rhythm)
    const filCount = rng.int(72, 86);
    for (let i = 0; i < filCount; i++) {
      const a = (i / filCount) * Math.PI * 2;
      const len = rng.range(0.56, 0.68);
      const waveAmp = rng.range(0.018, 0.04);
      const waveFreq = rng.range(10, 14);
      const phase = rng.range(0, Math.PI * 2);
      const outline: Array<{ x: number; y: number }> = [];
      const glyphs: GlyphPoint[] = [];
      const segs = 12;
      for (let s = 1; s <= segs; s++) {
        const t = s / segs;
        const r = 0.14 + t * (len - 0.14);
        const wx = Math.sin(t * waveFreq + phase) * waveAmp * t;
        const x = wx;
        const y = -r;
        outline.push({ x, y });
        const bandTier = t < 0.35 ? 0 : t < 0.56 ? 3 : t < 0.78 ? 1 : 4;
        glyphs.push({
          x,
          y,
          rot: Math.cos(t * waveFreq + phase) * 0.28,
          char: t < 0.38 ? '•' : t < 0.56 ? ':' : t < 0.8 ? '|' : '·',
          size: s === segs ? 0.072 : 0.056,
          alpha: 0.75 + t * 0.2,
          layer: 'edge',
          colorTier: bandTier,
        });
      }

      petals.push({
        id: petalId++,
        noteIndex: Math.floor((i / filCount) * cfg.noteCount) % cfg.noteCount,
        layerIndex: 1,
        cx: 0,
        cy: 0,
        angle: a + Math.PI / 2,
        length: len,
        width: 0.025,
        pointiness: 1,
        curl: 0,
        skew: 0,
        notch: 0,
        colorTier: i % 3 === 0 ? 3 : 1,
        outline,
        veins: [],
        glyphs,
        hitX: Math.cos(a) * len * 0.65,
        hitY: Math.sin(a) * len * 0.65,
        hitRadius: 0.12,
        phase: rng.range(0, Math.PI * 2),
        isFilament: true,
        filamentColor: i % 2 === 0 ? 2 : 3,
      });
    }

    // 5 prominent hovering anthers + 3 central style arms
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      stamens.push({
        x0: 0,
        y0: 0,
        cpX: Math.cos(a) * 0.16,
        cpY: Math.sin(a) * 0.16,
        x1: Math.cos(a) * 0.3,
        y1: Math.sin(a) * 0.3,
        antherAngle: a + Math.PI / 2,
        antherSize: 0.085,
        noteIndex: i % cfg.noteCount,
      });
    }

    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      centerDots.push({
        x: Math.cos(a) * 0.12,
        y: Math.sin(a) * 0.12,
        r: 0.014,
        char: i % 2 === 0 ? '×' : '•',
        colorType: 'center',
        alpha: 0.92,
        noteIndex: i % cfg.noteCount,
        phase: rng.range(0, Math.PI * 2),
      });
    }

    leaves.push(buildLeaf(rng, species, 0.44, -1, -1.0, 0.48, 0.34, true));
    leaves.push(buildLeaf(rng, species, 0.56, 1, 1.08, 0.46, 0.32, true));
  } else if (species === 'sunflower') {
    bloomOffsetY = -0.18;
    const outerCount = rng.int(17, 20);
    const innerCount = outerCount;

    for (let ring = 0; ring < 2; ring++) {
      const count = ring === 0 ? outerCount : innerCount;
      const start = ring === 0 ? 0 : Math.PI / count;
      for (let i = 0; i < count; i++) {
        const a = start + (i / count) * Math.PI * 2 + rng.jitter(0.03);
        const len = (ring === 0 ? 0.66 : 0.6) * rng.range(0.92, 1.08);
        const wid = (ring === 0 ? 0.18 : 0.16) * rng.range(0.92, 1.08);
        const dist = 0.36;
        const cx = Math.cos(a) * dist;
        const cy = Math.sin(a) * dist;
        const outline = buildPetalOutline(len, wid, 0.72, 0.06, rng.jitter(0.08), 0, 18);
        const veins = buildPetalVeins(len, wid, 0.72, 0, 3);
        const glyphs = populatePetalGlyphs(
          rng,
          species,
          len,
          wid,
          0.72,
          0.06,
          0,
          ring === 0 ? 2 : 3,
          0.9
        );

        petals.push({
          id: petalId++,
          noteIndex: i % cfg.noteCount,
          layerIndex: ring,
          cx,
          cy,
          angle: a + Math.PI / 2,
          length: len,
          width: wid,
          pointiness: 0.72,
          curl: 0.06,
          skew: 0,
          notch: 0,
          colorTier: ring === 0 ? 2 : 3,
          outline,
          veins,
          glyphs,
          hitX: cx + Math.cos(a) * len * 0.56,
          hitY: cy + Math.sin(a) * len * 0.56,
          hitRadius: wid * 0.72,
          phase: rng.range(0, Math.PI * 2),
        });
      }
    }

    // Genuine Vogel Fibonacci golden-angle phyllotaxis seed spiral disk!
    const goldenAngle = 2.399963229728653; // ~137.508 deg
    const seedCount = 195;
    for (let i = 0; i < seedCount; i++) {
      const t = i / seedCount;
      const r = Math.sqrt(t) * 0.39;
      const a = i * goldenAngle;
      centerDots.push({
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        r: 0.011 + t * 0.008,
        char: t > 0.72 ? '•' : t > 0.35 ? 'o' : '·',
        colorType: t > 0.78 ? 'centerAlt' : t < 0.25 ? 'center' : 'center',
        alpha: 0.55 + t * 0.4,
        noteIndex: i % cfg.noteCount,
        phase: rng.range(0, Math.PI * 2),
      });
    }

    leaves.push(buildLeaf(rng, species, 0.45, -1, -1.04, 0.62, 0.46, true));
    leaves.push(buildLeaf(rng, species, 0.58, 1, 1.0, 0.58, 0.42, true));
  } else if (species === 'iris') {
    bloomOffsetY = -0.14;
    // 3 upright pleated standards
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i - 1) * 0.85;
      const len = i === 1 ? 0.92 : 0.82;
      const wid = i === 1 ? 0.46 : 0.4;
      const outline = buildPetalOutline(len, wid, 0.28, 0.48, (i - 1) * -0.2, 0, 24);
      const veins = buildPetalVeins(len, wid, 0.28, 0, 5);
      const glyphs = populatePetalGlyphs(rng, species, len, wid, 0.28, 0.48, (i - 1) * -0.2, 3, 1.0);

      petals.push({
        id: petalId++,
        noteIndex: i,
        layerIndex: 0,
        cx: Math.cos(a) * 0.08,
        cy: Math.sin(a) * 0.06,
        angle: a + Math.PI / 2,
        length: len,
        width: wid,
        pointiness: 0.28,
        curl: 0.48,
        skew: (i - 1) * -0.2,
        notch: 0,
        colorTier: 3,
        outline,
        veins,
        glyphs,
        hitX: Math.cos(a) * len * 0.54,
        hitY: Math.sin(a) * len * 0.54,
        hitRadius: wid * 0.55,
        phase: rng.range(0, Math.PI * 2),
      });
    }
    // 3 drooping architectural bearded falls
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i - 1) * 1.1;
      const len = i === 1 ? 0.9 : 0.84;
      const wid = 0.46;
      const outline = buildPetalOutline(len, wid, 0.16, 0.56, (i - 1) * 0.18, 0.25, 24);
      const veins = buildPetalVeins(len, wid, 0.16, 0, 7);
      const glyphs = populatePetalGlyphs(rng, species, len, wid, 0.16, 0.56, (i - 1) * 0.18, 1, 1.02);

      petals.push({
        id: petalId++,
        noteIndex: (i + 3) % cfg.noteCount,
        layerIndex: 1,
        cx: Math.cos(a) * 0.09,
        cy: Math.sin(a) * 0.06,
        angle: a + Math.PI / 2,
        length: len,
        width: wid,
        pointiness: 0.16,
        curl: 0.56,
        skew: (i - 1) * 0.18,
        notch: 0.25,
        colorTier: 1,
        outline,
        veins,
        glyphs,
        hitX: Math.cos(a) * len * 0.54,
        hitY: Math.sin(a) * len * 0.54,
        hitRadius: wid * 0.55,
        phase: rng.range(0, Math.PI * 2),
      });

      // Golden beard crest ticks running down each fall
      for (let b = 0; b < 8; b++) {
        const dist = 0.1 + b * 0.048;
        centerDots.push({
          x: Math.cos(a) * dist + rng.jitter(0.014),
          y: Math.sin(a) * dist + rng.jitter(0.014),
          r: 0.016,
          char: b % 2 === 0 ? '!' : '✦',
          colorType: 'center',
          alpha: 0.94,
          noteIndex: (i + 5) % cfg.noteCount,
          phase: rng.range(0, Math.PI * 2),
        });
      }
    }

    // Sword-like Iris leaves
    leaves.push(buildLeaf(rng, species, 0.78, -1, -0.52, 0.88, 0.18, false));
    leaves.push(buildLeaf(rng, species, 0.82, 1, 0.48, 0.82, 0.17, false));
  } else if (species === 'dahlia') {
    bloomOffsetY = -0.2;
    const rings = [
      { count: 16, dist: 0.14, len: 0.84, wid: 0.24, tier: 3 },
      { count: 14, dist: 0.11, len: 0.7, wid: 0.22, tier: 2 },
      { count: 12, dist: 0.09, len: 0.56, wid: 0.2, tier: 2 },
      { count: 10, dist: 0.06, len: 0.43, wid: 0.18, tier: 1 },
      { count: 8, dist: 0.03, len: 0.3, wid: 0.15, tier: 0 },
    ];

    rings.forEach((ring, ri) => {
      const start = ri * 0.31;
      for (let i = 0; i < ring.count; i++) {
        const a = start + (i / ring.count) * Math.PI * 2 + rng.jitter(0.04);
        const len = ring.len * rng.range(0.95, 1.05);
        const wid = ring.wid * rng.range(0.95, 1.05);
        const cx = Math.cos(a) * ring.dist;
        const cy = Math.sin(a) * ring.dist;
        const outline = buildPetalOutline(len, wid, 0.42, 0.24, 0, 0, 16);
        const veins = buildPetalVeins(len, wid, 0.42, 0, 3);
        const glyphs = populatePetalGlyphs(rng, species, len, wid, 0.42, 0.24, 0, ring.tier, 0.76);

        petals.push({
          id: petalId++,
          noteIndex: (i + ri) % cfg.noteCount,
          layerIndex: ri,
          cx,
          cy,
          angle: a + Math.PI / 2,
          length: len,
          width: wid,
          pointiness: 0.42,
          curl: 0.24,
          skew: 0,
          notch: 0,
          colorTier: ring.tier,
          outline,
          veins,
          glyphs,
          hitX: cx + Math.cos(a) * len * 0.62,
          hitY: cy + Math.sin(a) * len * 0.62,
          hitRadius: wid * 0.72,
          phase: rng.range(0, Math.PI * 2),
        });
      }
    });

    for (let i = 0; i < 24; i++) {
      const a = i * 2.39996;
      const r = Math.sqrt(i / 24) * 0.14;
      centerDots.push({
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        r: 0.014,
        char: rng.pick(cfg.coreGlyphs),
        colorType: 'center',
        alpha: 0.88,
        noteIndex: i % cfg.noteCount,
        phase: rng.range(0, Math.PI * 2),
      });
    }

    leaves.push(buildLeaf(rng, species, 0.46, -1, -1.1, 0.5, 0.28, true));
    leaves.push(buildLeaf(rng, species, 0.54, 1, 1.04, 0.48, 0.26, true));
  } else {
    // Morning Lily: 6 sweeping recurved star tepals + 6 arching pollen stamens
    bloomOffsetY = -0.18;
    const count = 6;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2;
      const isInner = i % 2 === 1;
      const len = isInner ? 0.96 : 0.92;
      const wid = isInner ? 0.36 : 0.32;
      const outline = buildPetalOutline(len, wid, 0.68, 0.32, rng.jitter(0.08), 0, 22);
      const veins = buildPetalVeins(len, wid, 0.68, 0, 5);
      const glyphs = populatePetalGlyphs(rng, species, len, wid, 0.68, 0.32, 0, isInner ? 3 : 2, 0.96);

      petals.push({
        id: petalId++,
        noteIndex: i % cfg.noteCount,
        layerIndex: isInner ? 1 : 0,
        cx: Math.cos(a) * 0.04,
        cy: Math.sin(a) * 0.04,
        angle: a + Math.PI / 2,
        length: len,
        width: wid,
        pointiness: 0.68,
        curl: 0.32,
        skew: 0,
        notch: 0,
        colorTier: isInner ? 3 : 2,
        outline,
        veins,
        glyphs,
        hitX: Math.cos(a) * len * 0.56,
        hitY: Math.sin(a) * len * 0.56,
        hitRadius: wid * 0.6,
        phase: rng.range(0, Math.PI * 2),
      });

      // Arching pollen-laden stamen
      const sa = a + 0.28;
      stamens.push({
        x0: 0,
        y0: 0,
        cpX: Math.cos(sa) * 0.25,
        cpY: Math.sin(sa) * 0.25 - 0.08,
        x1: Math.cos(sa) * 0.48,
        y1: Math.sin(sa) * 0.48,
        antherAngle: sa + 1.1,
        antherSize: 0.08,
        noteIndex: (i + 2) % cfg.noteCount,
      });
    }

    for (let i = 0; i < 36; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0.06, 0.34);
      centerDots.push({
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        r: 0.011,
        char: rng.pick(['·', '•', '∙']),
        colorType: 'centerAlt',
        alpha: 0.78,
        noteIndex: i % cfg.noteCount,
        phase: rng.range(0, Math.PI * 2),
      });
    }

    leaves.push(buildLeaf(rng, species, 0.38, -1, -0.92, 0.58, 0.16, false));
    leaves.push(buildLeaf(rng, species, 0.48, 1, 0.88, 0.56, 0.16, false));
    leaves.push(buildLeaf(rng, species, 0.64, -1, -1.04, 0.5, 0.14, false));
  }

  // Stem glyphs along the cubic Bezier
  const stemGlyphs: GlyphPoint[] = [];
  const stemSteps = 34;
  for (let i = 1; i <= stemSteps; i++) {
    const t = i / stemSteps;
    const x = sampleCubic(stemCurve.x0, stemCurve.cp1x, stemCurve.cp2x, stemCurve.x1, t);
    const y = sampleCubic(stemCurve.y0, stemCurve.cp1y, stemCurve.cp2y, stemCurve.y1, t);
    const tx = sampleCubic(stemCurve.x0, stemCurve.cp1x, stemCurve.cp2x, stemCurve.x1, Math.min(1, t + 0.02)) - x;
    const ty = sampleCubic(stemCurve.y0, stemCurve.cp1y, stemCurve.cp2y, stemCurve.y1, Math.min(1, t + 0.02)) - y;
    const rot = Math.atan2(ty, tx) - Math.PI / 2;
    stemGlyphs.push({
      x,
      y,
      rot,
      char: rng.pick(cfg.stemGlyphs),
      size: 0.072,
      alpha: 0.62 * (1 - t * 0.25),
      layer: 'stem',
      colorTier: -3,
    });
  }

  // Drifting ambient spore / pollen glyphs
  const ambientSeeds: FlowerGeometry['ambientSeeds'] = [];
  const sporeChars = ['·', '∙', '∘', '✦', '˙', '+'];
  for (let i = 0; i < 26; i++) {
    ambientSeeds.push({
      angle: rng.range(0, Math.PI * 2),
      dist: rng.range(0.68, 1.48),
      size: rng.range(0.042, 0.072),
      char: rng.pick(sporeChars),
      speed: rng.range(0.18, 0.48) * (rng.chance(0.5) ? 1 : -1),
      phase: rng.range(0, Math.PI * 2),
    });
  }

  // Sort petals back-to-front for crisp overlapping depth
  petals.sort((a, b) => a.layerIndex - b.layerIndex);

  return {
    species,
    seed,
    petals,
    centerDots,
    stamens,
    leaves,
    stemCurve,
    thorns,
    bloomOffsetY,
    stemGlyphs,
    ambientSeeds,
  };
}

export function getStemPoint(
  curve: FlowerGeometry['stemCurve'],
  t: number
): { x: number; y: number } {
  return {
    x: sampleCubic(curve.x0, curve.cp1x, curve.cp2x, curve.x1, t),
    y: sampleCubic(curve.y0, curve.cp1y, curve.cp2y, curve.y1, t),
  };
}
