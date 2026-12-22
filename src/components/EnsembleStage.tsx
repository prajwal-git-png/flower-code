import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Square, Volume2, VolumeX, Shuffle } from 'lucide-react';
import { audioEngine } from '../engine/audio';
import { generateFlowerGeometry } from '../engine/flowerGeometry';
import {
  createFlowerLiveState,
  hitTestFlower,
  renderFlower,
  stepFlowerPhysics,
  triggerPetalPluck,
} from '../engine/flowerRenderer';
import { buildScaleNotes, composeSeedMelody } from '../engine/music';
import { formatSeed, randomSeed } from '../engine/rng';
import {
  PALETTES,
  PALETTE_LIST,
  SPECIES,
  SPECIES_LIST,
  type PaletteId,
  type RenderStyle,
  type SpeciesId,
} from '../engine/species';
import type { EnsembleSlot } from '../types/specimen';

interface EnsembleStageProps {
  slots: EnsembleSlot[];
  onChangeSlots: (slots: EnsembleSlot[]) => void;
  style: RenderStyle;
  bpm: number;
  onChangeBpm: (bpm: number) => void;
  activePaletteId: PaletteId;
  onGlobalNote?: (note: string) => void;
}

export function EnsembleStage({
  slots,
  onChangeSlots,
  style,
  bpm,
  onChangeBpm,
  activePaletteId,
}: EnsembleStageProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef({ w: 1200, h: 520, dpr: 2 });

  const masterPalette = PALETTES[activePaletteId];
  const isLight = masterPalette.mode === 'light';

  const prepared = useMemo(
    () =>
      slots.map((slot) => {
        const geometry = generateFlowerGeometry(slot.species, slot.seed);
        const palette = PALETTES[slot.palette];
        const cfg = SPECIES[slot.species];
        const notes = buildScaleNotes(palette.rootMidi, palette.scaleId, cfg.noteCount);
        const melody = composeSeedMelody(slot.seed, cfg.noteCount, 16);
        return { slot, geometry, palette, cfg, notes, melody };
      }),
    [slots]
  );

  const statesRef = useRef(prepared.map((p) => createFlowerLiveState(p.geometry)));
  const preparedRef = useRef(prepared);
  preparedRef.current = prepared;
  const styleRef = useRef(style);
  styleRef.current = style;

  useEffect(() => {
    statesRef.current = prepared.map((p, idx) => {
      const prev = statesRef.current[idx];
      if (prev && prev.petalEnergy.length >= p.geometry.petals.length) {
        return createFlowerLiveState(p.geometry);
      }
      return createFlowerLiveState(p.geometry);
    });
  }, [prepared.map((p) => `${p.slot.species}-${p.slot.seed}`).join('|')]);

  // Unified resize
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(340, Math.floor(rect.height));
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

  // Multi-flower animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let rafId = 0;
    let last = performance.now();
    let elapsed = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;

      const { w, h, dpr } = sizeRef.current;
      const items = preparedRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Shared garden stage backdrop
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, 20, w * 0.5, h * 0.46, Math.max(w, h) * 0.72);
      grad.addColorStop(0, masterPalette.bgInner);
      grad.addColorStop(1, masterPalette.bg);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Delicate horizontal garden groundline
      ctx.strokeStyle = isLight ? 'rgba(29,26,22,0.08)' : 'rgba(244,239,232,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w * 0.05, h * 0.84);
      ctx.lineTo(w * 0.95, h * 0.84);
      ctx.stroke();

      const count = items.length;
      const cellW = w / Math.max(1, count);
      const radius = Math.min(cellW * 0.34, h * 0.25, 138);

      items.forEach((item, idx) => {
        const st = statesRef.current[idx];
        if (!st) return;
        stepFlowerPhysics(st, dt);

        const cx = cellW * (idx + 0.5);
        const cy = h * (idx % 2 === 0 ? 0.48 : 0.44);

        ctx.save();
        if (item.slot.muted) {
          ctx.globalAlpha = 0.42;
        }
        renderFlower(ctx, item.geometry, st, {
          cx,
          cy,
          radius,
          time: elapsed + idx * 0.7,
          style: styleRef.current,
          palette: item.palette,
          reducedMotion,
          showHalo: true,
          showStem: true,
          showRipples: true,
          compact: w < 720,
        });
        ctx.restore();
      });

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [masterPalette, isLight]);

  // Synchronized multi-flower melody sequencer
  useEffect(() => {
    if (!isPlaying) return;
    audioEngine.unlock();
    const stepMs = (60 / bpm / 2) * 1000;
    const timer = window.setInterval(() => {
      setStepIdx((prev) => {
        const next = (prev + 1) % 16;
        const items = preparedRef.current;
        items.forEach((item, idx) => {
          if (item.slot.muted) return;
          const m = item.melody[next];
          if (!m || m.noteIndex === null) return;
          const note = item.notes[m.noteIndex % item.notes.length];
          if (!note) return;
          const pan = items.length === 1 ? 0 : (idx / (items.length - 1)) * 1.1 - 0.55;
          audioEngine.playNote(note.freq, item.cfg.voice, {
            velocity: m.velocity * 0.58,
            duration: (stepMs / 1000) * m.durationSteps,
            pan,
          });
          const st = statesRef.current[idx];
          if (st) {
            triggerPetalPluck(st, item.geometry, item.palette, m.noteIndex, note.name, undefined, m.velocity);
          }
        });
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, bpm]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const { w, h } = sizeRef.current;
    const items = preparedRef.current;
    const cellW = w / Math.max(1, items.length);
    const radius = Math.min(cellW * 0.34, h * 0.25, 138);

    const idx = Math.max(0, Math.min(items.length - 1, Math.floor(px / cellW)));
    const item = items[idx];
    const st = statesRef.current[idx];
    if (!item || !st) return;

    const cx = cellW * (idx + 0.5);
    const cy = h * (idx % 2 === 0 ? 0.48 : 0.44);
    const originY = cy + item.geometry.bloomOffsetY * radius;
    const lx = (px - cx) / radius;
    const ly = (py - originY) / radius;

    const hit = hitTestFlower(item.geometry, lx, ly);
    const noteIndex = hit ? hit.noteIndex : Math.floor(Math.random() * item.notes.length);
    const note = item.notes[noteIndex % item.notes.length];
    if (!note) return;

    audioEngine.unlock();
    const pan = items.length === 1 ? 0 : (idx / (items.length - 1)) * 1.1 - 0.55;
    audioEngine.playNote(note.freq, item.cfg.voice, { velocity: 0.78, pan });
    triggerPetalPluck(st, item.geometry, item.palette, noteIndex, note.name, hit?.id, 0.92);
  };

  const updateSlot = (id: string, patch: Partial<EnsembleSlot>) => {
    onChangeSlots(slots.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const borderClass = isLight ? 'border-[#1d1a16]/12' : 'border-[#f2ede4]/10';
  const mutedText = isLight ? 'text-[#665e54]' : 'text-[#a39b91]';
  const strongText = isLight ? 'text-[#1d1a16]' : 'text-[#f2ede4]';
  const hoverStrongText = isLight ? 'hover:text-[#1d1a16]' : 'hover:text-[#f2ede4]';

  return (
    <section className="max-w-[1380px] mx-auto px-6 lg:px-10 py-8 lg:py-12">
      {/* Header row */}
      <div className={`flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b ${borderClass}`}>
        <div className="max-w-2xl">
          <p className={`text-xs tracking-wide ${mutedText} mb-2`}>Layered Voices · Up to 4 Specimens</p>
          <h1 className={`font-serif text-4xl lg:text-5xl font-medium tracking-tight leading-[1.08] ${strongText}`} style={{ textWrap: 'balance' }}>
            Botanical Ensemble
          </h1>
          <p className={`mt-3 text-sm lg:text-[15px] leading-relaxed ${mutedText}`}>
            Layer multiple flowers together in one harmonic garden. Play the synchronized seed melodies or tap any flower directly to weave chords in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <span className={`text-xs ${mutedText} whitespace-nowrap`}>Tempo</span>
            <input
              type="range"
              min={56}
              max={136}
              value={bpm}
              onChange={(e) => onChangeBpm(Number(e.target.value))}
              className="w-24 glyph-slider"
              aria-label="Ensemble tempo"
            />
            <span className={`font-mono tabular-nums text-xs w-12 ${strongText}`}>{bpm} BPM</span>
          </div>

          <button
            onClick={() => {
              audioEngine.unlock();
              setIsPlaying((p) => !p);
            }}
            className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isLight
                ? 'bg-[#1d1a16] text-[#f4f0e7] hover:bg-[#332e27]'
                : 'bg-[#f2ede4] text-[#0c0b0e] hover:bg-[#ffffff]'
            }`}
          >
            {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isPlaying ? 'Stop Ensemble' : 'Play Ensemble'}</span>
          </button>
        </div>
      </div>

      {/* Shared Live Canvas */}
      <div
        ref={containerRef}
        className={`relative mt-8 w-full h-[460px] lg:h-[520px] rounded-xl overflow-hidden border ${borderClass}`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          className="block w-full h-full cursor-pointer"
          aria-label="Interactive multi-flower musical ensemble. Tap any flower to pluck its notes."
        />
        <div className="pointer-events-none absolute bottom-4 left-5 right-5 flex items-center justify-between text-xs font-mono tabular-nums">
          <span className={mutedText}>
            Step {String(stepIdx + 1).padStart(2, '0')} / 16 · {slots.filter((s) => !s.muted).length} active voices
          </span>
          <span className={mutedText}>Click any bloom to play</span>
        </div>
      </div>

      {/* Voice Controls Grid (clean hairline-separated columns, no nested boxes) */}
      <div className={`mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-6 border-t ${borderClass}`}>
        {slots.map((slot, idx) => {
          const sp = SPECIES[slot.species];
          const pal = PALETTES[slot.palette];
          return (
            <div key={slot.id} className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className={`text-xs font-mono tabular-nums ${mutedText}`}>
                    Voice 0{idx + 1} · {formatSeed(slot.seed)}
                  </p>
                  <h2 className={`font-serif text-xl font-medium truncate ${strongText}`}>
                    {sp.name}
                  </h2>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => updateSlot(slot.id, { seed: randomSeed() })}
                    title="Randomize seed"
                    aria-label={`Randomize seed for ${sp.name}`}
                    className={`p-2 rounded-md transition-colors cursor-pointer ${mutedText} ${hoverStrongText}`}
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => updateSlot(slot.id, { muted: !slot.muted })}
                    title={slot.muted ? 'Unmute voice' : 'Mute voice'}
                    aria-label={slot.muted ? `Unmute ${sp.name}` : `Mute ${sp.name}`}
                    className={`p-2 rounded-md transition-colors cursor-pointer ${
                      slot.muted ? 'opacity-45' : strongText
                    }`}
                  >
                    {slot.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className={`space-y-3 text-xs ${mutedText}`}>
                <label className="block">
                  <span className="block mb-1">Species</span>
                  <select
                    value={slot.species}
                    onChange={(e) => updateSlot(slot.id, { species: e.target.value as SpeciesId })}
                    className={`w-full bg-transparent border-b ${borderClass} py-1.5 text-sm ${strongText} focus:outline-none cursor-pointer`}
                  >
                    {SPECIES_LIST.map((s) => (
                      <option
                        key={s.id}
                        value={s.id}
                        className={isLight ? 'bg-[#f4f0e7] text-[#1d1a16]' : 'bg-[#141317] text-[#f2ede4]'}
                      >
                        {s.name} ({s.voiceLabel})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="block mb-1">Palette & Scale</span>
                  <select
                    value={slot.palette}
                    onChange={(e) => updateSlot(slot.id, { palette: e.target.value as PaletteId })}
                    className={`w-full bg-transparent border-b ${borderClass} py-1.5 text-sm ${strongText} focus:outline-none cursor-pointer`}
                  >
                    {PALETTE_LIST.map((p) => (
                      <option
                        key={p.id}
                        value={p.id}
                        className={isLight ? 'bg-[#f4f0e7] text-[#1d1a16]' : 'bg-[#141317] text-[#f2ede4]'}
                      >
                        {p.name} — {p.scaleLabel}
                      </option>
                    ))}
                  </select>
                </label>

                <p className="pt-1 text-xs">
                  {sp.voiceLabel} · {pal.scaleLabel}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
