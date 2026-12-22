/**
 * Procedural 5x7 command-line ASCII symbol bitmap + SDF texture atlas.
 *
 * All glyphs are strictly printable ASCII punctuation/symbols (no letters,
 * no block-shading Unicode, no emoji) so every flower reads unmistakably
 * as command-line symbol art.
 */

export type SymbolSetId = 'symbols' | 'classic';

export interface GlyphAtlas {
  data: Uint8Array;
  width: number;
  height: number;
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  charIndex: Map<string, number>;
  bodyRamp: number[];
  strokeIndices: {
    hThin: number;
    hBold: number;
    diagUp: number;
    vert: number;
    diagDown: number;
    tilde: number;
    under: number;
  };
  dotRamp: number[];
  rimRamp: number[];
  sparkleRamp: number[];
}

/**
 * Hand-tuned 5x7 bitmaps for crisp, unmistakable command-line ASCII symbols.
 * Each string has 5 chars ('#' = ink, '.' = empty), 7 rows tall.
 */
const GLYPH_BITMAPS: Record<string, readonly string[]> = {
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '..#..', '..#..', '.#...'],
  '`': ['.##..', '..#..', '.....', '.....', '.....', '.....', '.....'],
  "'": ['..#..', '..#..', '.....', '.....', '.....', '.....', '.....'],
  ':': ['.....', '..#..', '..#..', '.....', '..#..', '..#..', '.....'],
  ';': ['.....', '..#..', '.....', '.....', '..#..', '..#..', '.#...'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '_': ['.....', '.....', '.....', '.....', '.....', '.....', '#####'],
  '~': ['.....', '.....', '.#.#.', '#.#.#', '.....', '.....', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '^': ['..#..', '.#.#.', '#...#', '.....', '.....', '.....', '.....'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '...#.', '..#..', '..#..', '.....', '..#..'],
  '/': ['....#', '...#.', '...#.', '..#..', '.#...', '.#...', '#....'],
  '\\': ['#....', '.#...', '.#...', '..#..', '...#.', '...#.', '....#'],
  '|': ['..#..', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '<': ['...#.', '..#..', '.#...', '#....', '.#...', '..#..', '...#.'],
  '>': ['.#...', '..#..', '...#.', '....#', '...#.', '..#..', '.#...'],
  '[': ['.###.', '.#...', '.#...', '.#...', '.#...', '.#...', '.###.'],
  ']': ['.###.', '...#.', '...#.', '...#.', '...#.', '...#.', '.###.'],
  '{': ['..##.', '.#...', '.#...', '#....', '.#...', '.#...', '..##.'],
  '}': ['.##..', '...#.', '...#.', '....#', '...#.', '...#.', '.##..'],
  '*': ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....'],
  '%': ['##..#', '##.#.', '..#..', '..#..', '..#..', '.#.##', '#..##'],
  '&': ['.##..', '#..#.', '#..#.', '.##..', '#.#.#', '#..#.', '.##.#'],
  '$': ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'],
  '@': ['.###.', '#...#', '#.###', '#.#.#', '#.###', '#....', '.###.'],
};

const SYMBOL_CHARS: readonly string[] = [
  ' ',
  '.',
  ',',
  '`',
  "'",
  ':',
  ';',
  '-',
  '_',
  '~',
  '=',
  '+',
  '^',
  '!',
  '?',
  '/',
  '\\',
  '|',
  '(',
  ')',
  '<',
  '>',
  '[',
  ']',
  '{',
  '}',
  '*',
  '%',
  '&',
  '$',
  '#',
  '@',
];

/**
 * Compute a smooth signed distance field for one 5x7 glyph bitmap rendered
 * into a cellW x cellH buffer (values in [0, 255], 128 = exact edge).
 */
function rasterizeGlyphSDF(
  bitmap: readonly string[],
  cellW: number,
  cellH: number,
  padX: number,
  padY: number
): Uint8Array {
  const bw = 5;
  const bh = 7;
  const scaleX = (cellW - padX * 2) / bw;
  const scaleY = (cellH - padY * 2) / bh;
  const strokeHalf = Math.min(scaleX, scaleY) * 0.42;
  const spread = Math.min(cellW, cellH) * 0.24;

  // Build list of active ink segment rectangles in cell pixel coordinates
  const rects: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
  for (let r = 0; r < bh; r++) {
    const row = bitmap[r];
    for (let c = 0; c < bw; c++) {
      if (row[c] === '#') {
        const cx = padX + (c + 0.5) * scaleX;
        const cy = padY + (r + 0.5) * scaleY;
        rects.push({
          x0: cx - strokeHalf,
          y0: cy - strokeHalf,
          x1: cx + strokeHalf,
          y1: cy + strokeHalf,
        });
      }
    }
  }

  const out = new Uint8Array(cellW * cellH);
  if (rects.length === 0) {
    return out; // Empty space glyph -> 0 everywhere
  }

  // Distance to union of slightly rounded pixel cells gives silky SDF glyphs
  for (let y = 0; y < cellH; y++) {
    const py = y + 0.5;
    for (let x = 0; x < cellW; x++) {
      const px = x + 0.5;
      let minDist = 1e6;
      for (let i = 0; i < rects.length; i++) {
        const rc = rects[i];
        const dx = Math.max(rc.x0 - px, 0, px - rc.x1);
        const dy = Math.max(rc.y0 - py, 0, py - rc.y1);
        const outside = Math.hypot(dx, dy);
        if (outside > 0) {
          if (outside < minDist) minDist = outside;
        } else {
          // Inside rect -> negative distance to nearest edge
          const inside = -Math.min(px - rc.x0, rc.x1 - px, py - rc.y0, rc.y1 - py);
          if (inside < minDist) minDist = inside;
        }
      }
      // Map signed distance: inside (>0) -> >128, outside (<0) -> <128
      const norm = 0.5 - minDist / (spread * 2);
      const v = Math.max(0, Math.min(255, Math.round(norm * 255)));
      out[y * cellW + x] = v;
    }
  }

  return out;
}

export function buildGlyphAtlas(symbolSet: SymbolSetId = 'symbols'): GlyphAtlas {
  const cols = 8;
  const rows = 4;
  const cellW = 24;
  const cellH = 36;
  const width = cols * cellW;
  const height = rows * cellH;
  const data = new Uint8Array(width * height);
  const charIndex = new Map<string, number>();

  for (let i = 0; i < SYMBOL_CHARS.length; i++) {
    const ch = SYMBOL_CHARS[i];
    charIndex.set(ch, i);
    const bitmap = GLYPH_BITMAPS[ch] ?? GLYPH_BITMAPS[' '];
    const cell = rasterizeGlyphSDF(bitmap, cellW, cellH, 2.6, 3.6);

    const gx = i % cols;
    const gy = Math.floor(i / cols);
    for (let y = 0; y < cellH; y++) {
      const dstOff = (gy * cellH + y) * width + gx * cellW;
      const srcOff = y * cellW;
      data.set(cell.subarray(srcOff, srcOff + cellW), dstOff);
    }
  }

  const idx = (ch: string) => charIndex.get(ch) ?? 0;

  // Monotonically increasing visual density strictly from command-line ASCII symbols
  const bodyRamp =
    symbolSet === 'symbols'
      ? [' ', '.', ',', ':', ';', '-', '~', '^', '!', '+', '=', '*', '(', '%', '&', '$', '#', '@'].map(idx)
      : [' ', '.', '`', ',', ':', ';', '-', '~', '=', '+', '(', ')', '{', '}', '*', '%', '&', '#', '@'].map(idx);

  const dotRamp =
    symbolSet === 'symbols'
      ? ['.', ':', '^', '*', '%', '@'].map(idx)
      : ['.', ',', ':', '+', '*', '@'].map(idx);

  const rimRamp =
    symbolSet === 'symbols'
      ? ['-', '~', '+', '=', '*', '&', '#', '@'].map(idx)
      : ['-', '~', '/', '\\', '*', '^', '$', '#'].map(idx);

  const sparkleRamp = ['*', '+', '^', '!', '%', '#'].map(idx);

  return {
    data,
    width,
    height,
    cols,
    rows,
    cellW,
    cellH,
    charIndex,
    bodyRamp,
    strokeIndices: {
      hThin: idx('-'),
      hBold: idx('='),
      diagUp: idx('/'),
      vert: idx('|'),
      diagDown: idx('\\'),
      tilde: idx('~'),
      under: idx('_'),
    },
    dotRamp,
    rimRamp,
    sparkleRamp,
  };
}
