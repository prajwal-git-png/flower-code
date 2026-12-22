import { useEffect, useMemo, useRef } from 'react';
import { generateFlowerGeometry } from '../engine/flowerGeometry';
import { createFlowerLiveState, renderFlower } from '../engine/flowerRenderer';
import { PALETTES, type PaletteId, type RenderStyle, type SpeciesId } from '../engine/species';

interface FlowerThumbnailProps {
  species: SpeciesId;
  paletteId: PaletteId;
  seed: number;
  style?: RenderStyle;
  className?: string;
}

/**
 * Crisp deterministic canvas thumbnail for Collection cards and lightbox previews.
 */
export function FlowerThumbnail({
  species,
  paletteId,
  seed,
  style = 'glyphs',
  className,
}: FlowerThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const geometry = useMemo(() => generateFlowerGeometry(species, seed), [species, seed]);
  const palette = PALETTES[paletteId];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 420;
    const h = 420;
    canvas.width = w;
    canvas.height = h;

    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.44, 8, w * 0.5, h * 0.46, w * 0.65);
    bgGrad.addColorStop(0, palette.bgInner);
    bgGrad.addColorStop(1, palette.bg);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const state = createFlowerLiveState(geometry);
    renderFlower(ctx, geometry, state, {
      cx: w * 0.5,
      cy: h * 0.47,
      radius: 132,
      time: 0.4,
      style,
      palette,
      reducedMotion: true,
      showHalo: true,
      showStem: true,
      showRipples: false,
      compact: true,
    });
  }, [geometry, palette, style]);

  return (
    <canvas
      ref={canvasRef}
      className={`block w-full h-full object-cover ${className ?? ''}`}
      aria-hidden="true"
    />
  );
}
