import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { audioEngine } from '../engine/audio';
import { generateFlowerGeometry } from '../engine/flowerGeometry';
import {
  createFlowerLiveState,
  hitTestFlower,
  renderFlower,
  stepFlowerPhysics,
  triggerPetalPluck,
} from '../engine/flowerRenderer';
import { buildScaleNotes } from '../engine/music';
import {
  PALETTES,
  SPECIES,
  type PaletteId,
  type RenderStyle,
  type SpeciesId,
} from '../engine/species';

export interface FlowerCanvasHandle {
  pluckNote: (noteIndex: number, velocity?: number, duration?: number) => void;
  exportPng: (filename: string) => void;
}

interface FlowerCanvasProps {
  species: SpeciesId;
  paletteId: PaletteId;
  seed: number;
  style: RenderStyle;
  hoverPlay: boolean;
  onNotePlay?: (noteIndex: number, noteName: string) => void;
  className?: string;
}

export const FlowerCanvas = forwardRef<FlowerCanvasHandle, FlowerCanvasProps>(
  function FlowerCanvas(
    { species, paletteId, seed, style, hoverPlay, onNotePlay, className },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const sizeRef = useRef<{ w: number; h: number; dpr: number }>({ w: 800, h: 640, dpr: 2 });
    const palette = PALETTES[paletteId];
    const speciesCfg = SPECIES[species];

    const geometry = useMemo(() => generateFlowerGeometry(species, seed), [species, seed]);
    const scaleNotes = useMemo(
      () => buildScaleNotes(palette.rootMidi, palette.scaleId, speciesCfg.noteCount),
      [palette.rootMidi, palette.scaleId, speciesCfg.noteCount]
    );

    const liveStateRef = useRef(createFlowerLiveState(geometry));
    const lastGlidedPetalRef = useRef<number | null>(null);
    const isPointerDownRef = useRef(false);
    const heldVoiceRef = useRef<{ stop: () => void } | null>(null);
    const latestPropsRef = useRef({ palette, speciesCfg, scaleNotes, style, hoverPlay, onNotePlay });
    latestPropsRef.current = { palette, speciesCfg, scaleNotes, style, hoverPlay, onNotePlay };

    useEffect(() => {
      liveStateRef.current = createFlowerLiveState(geometry);
      lastGlidedPetalRef.current = null;
    }, [geometry]);

    const getBloomMetrics = () => {
      const { w, h } = sizeRef.current;
      const radius = Math.min(w * 0.34, h * 0.32, 235);
      const cx = w * 0.5;
      const cy = h * 0.44;
      return { cx, cy, radius };
    };

    const toLocalBloom = (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 99, y: 99, pan: 0 };
      const rect = canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const { cx, cy, radius } = getBloomMetrics();
      const originY = cy + geometry.bloomOffsetY * radius;
      return {
        x: (px - cx) / radius,
        y: (py - originY) / radius,
        pan: Math.max(-0.7, Math.min(0.7, (px - cx) / (rect.width * 0.5))),
      };
    };

    const triggerNoteInternal = (
      noteIndex: number,
      options?: {
        velocity?: number;
        duration?: number;
        pan?: number;
        hold?: boolean;
        petalId?: number;
      }
    ) => {
      const { palette: p, speciesCfg: s, scaleNotes: notes, onNotePlay: cb } = latestPropsRef.current;
      const safeIdx = ((noteIndex % notes.length) + notes.length) % notes.length;
      const note = notes[safeIdx];
      if (!note) return;

      audioEngine.unlock();
      const held = audioEngine.playNote(note.freq, s.voice, {
        velocity: options?.velocity ?? 0.78,
        duration: options?.duration,
        pan: options?.pan ?? 0,
        hold: options?.hold,
      });

      if (options?.hold && held) {
        heldVoiceRef.current?.stop();
        heldVoiceRef.current = held;
      }

      triggerPetalPluck(
        liveStateRef.current,
        geometry,
        p,
        safeIdx,
        note.name,
        options?.petalId,
        options?.velocity ?? 0.85
      );
      cb?.(safeIdx, note.name);
    };

    useImperativeHandle(ref, () => ({
      pluckNote: (noteIndex: number, velocity = 0.76, duration?: number) => {
        const pan = ((noteIndex / Math.max(1, scaleNotes.length - 1)) * 2 - 1) * 0.35;
        triggerNoteInternal(noteIndex, { velocity, duration, pan });
      },
      exportPng: (filename: string) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = filename;
        link.href = canvas.toDataURL('image/png');
        link.click();
      },
    }));

    // ResizeObserver & DPR sizing
    useEffect(() => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const updateSize = () => {
        const rect = container.getBoundingClientRect();
        const w = Math.max(280, Math.floor(rect.width));
        const h = Math.max(360, Math.floor(rect.height));
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        sizeRef.current = { w, h, dpr };
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      };

      updateSize();
      const ro = new ResizeObserver(updateSize);
      ro.observe(container);
      return () => ro.disconnect();
    }, []);

    // 60fps animation loop
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      let rafId = 0;
      let lastTime = performance.now();
      let elapsed = 0;

      const frame = (now: number) => {
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        elapsed += dt;

        const { w, h, dpr } = sizeRef.current;
        const { palette: p, style: st } = latestPropsRef.current;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // Rich gallery backdrop gradient
        const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.42, 10, w * 0.5, h * 0.44, Math.max(w, h) * 0.72);
        bgGrad.addColorStop(0, p.bgInner);
        bgGrad.addColorStop(1, p.bg);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        stepFlowerPhysics(liveStateRef.current, dt);

        const { cx, cy, radius } = getBloomMetrics();
        renderFlower(ctx, geometry, liveStateRef.current, {
          cx,
          cy,
          radius,
          time: elapsed,
          style: st,
          palette: p,
          reducedMotion,
          showHalo: true,
          showStem: true,
          showRipples: true,
        });

        rafId = requestAnimationFrame(frame);
      };

      rafId = requestAnimationFrame(frame);
      return () => cancelAnimationFrame(rafId);
    }, [geometry]);

    const releaseHold = () => {
      isPointerDownRef.current = false;
      lastGlidedPetalRef.current = null;
      if (heldVoiceRef.current) {
        heldVoiceRef.current.stop();
        heldVoiceRef.current = null;
      }
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      isPointerDownRef.current = true;
      const { x, y, pan } = toLocalBloom(e.clientX, e.clientY);
      const hit = hitTestFlower(geometry, x, y);
      if (hit) {
        lastGlidedPetalRef.current = hit.id;
        liveStateRef.current.hoveredPetalId = hit.id;
        triggerNoteInternal(hit.noteIndex, { velocity: 0.9, pan, hold: true, petalId: hit.id });
      } else if (Math.hypot(x, y) < 1.25) {
        // Plucking near the center plays the tonic note
        triggerNoteInternal(0, { velocity: 0.78, pan, hold: false });
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const { x, y, pan } = toLocalBloom(e.clientX, e.clientY);
      const hit = hitTestFlower(geometry, x, y);
      liveStateRef.current.hoveredPetalId = hit ? hit.id : null;

      if (hit && (isPointerDownRef.current || latestPropsRef.current.hoverPlay)) {
        if (lastGlidedPetalRef.current !== hit.id) {
          lastGlidedPetalRef.current = hit.id;
          // End any prior held voice when gliding into the next petal
          if (heldVoiceRef.current) {
            heldVoiceRef.current.stop();
            heldVoiceRef.current = null;
          }
          triggerNoteInternal(hit.noteIndex, {
            velocity: isPointerDownRef.current ? 0.78 : 0.56,
            pan,
            petalId: hit.id,
          });
        }
      } else if (!hit) {
        lastGlidedPetalRef.current = null;
      }
    };

    const handlePointerLeave = () => {
      liveStateRef.current.hoveredPetalId = null;
      releaseHold();
    };

    return (
      <div
        ref={containerRef}
        className={`relative w-full h-full overflow-hidden touch-none select-none ${className ?? ''}`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={releaseHold}
          onPointerCancel={releaseHold}
          onPointerLeave={handlePointerLeave}
          aria-label={`Interactive ${speciesCfg.name} musical flower. Click, hold, or drag across petals to play notes.`}
          className="block w-full h-full cursor-pointer"
        />
      </div>
    );
  }
);
