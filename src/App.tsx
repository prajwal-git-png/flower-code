import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Play, RotateCcw, Shuffle, SlidersHorizontal, Square, X } from 'lucide-react';
import { AsciiFlowerStage, type AsciiFlowerStageHandle } from './components/AsciiFlowerStage';
import type { SymbolSetId } from './engine/asciiFont';
import { audioEngine } from './engine/audio';
import { composeSeedMelody } from './engine/music';
import { formatSeed, randomSeed } from './engine/rng';
import {
  PALETTES,
  PALETTE_LIST,
  SPECIES,
  SPECIES_LIST,
  type PaletteId,
  type SpeciesId,
} from './engine/species';
import type { DensityPreset } from './engine/webglAsciiRenderer';

const KEY_TO_NOTE: Record<string, number> = {
  a: 0,
  s: 1,
  d: 2,
  f: 3,
  g: 4,
  h: 5,
  j: 6,
  k: 7,
  '1': 0,
  '2': 1,
  '3': 2,
  '4': 3,
  '5': 4,
  '6': 5,
  '7': 6,
  '8': 7,
};

const SHORT_NAMES: Record<SpeciesId, string> = {
  rose: 'Rose',
  lotus: 'Lotus',
  orchid: 'Orchid',
  passion: 'Passion',
  sunflower: 'Sunflower',
  iris: 'Iris',
  dahlia: 'Dahlia',
  lily: 'Lily',
};

function parseInitialHash(): {
  species: SpeciesId;
  palette: PaletteId;
  seed: number;
} {
  const fallback = {
    species: 'rose' as SpeciesId,
    palette: 'vermilion' as PaletteId,
    seed: SPECIES.rose.defaultSeed,
  };
  try {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return fallback;
    const params = new URLSearchParams(hash);
    const sp = params.get('s') as SpeciesId | null;
    const pal = params.get('p') as PaletteId | null;
    const sd = Number(params.get('seed'));
    return {
      species: sp && sp in SPECIES ? sp : fallback.species,
      palette: pal && pal in PALETTES ? pal : fallback.palette,
      seed: Number.isFinite(sd) && sd > 0 && sd < 10000 ? Math.floor(sd) : fallback.seed,
    };
  } catch {
    return fallback;
  }
}

export default function App() {
  const initial = useMemo(() => parseInitialHash(), []);
  const [species, setSpecies] = useState<SpeciesId>(initial.species);
  const [paletteId, setPaletteId] = useState<PaletteId>(initial.palette);
  const [seed, setSeed] = useState<number>(initial.seed);
  const [symbolSet, setSymbolSet] = useState<SymbolSetId>('symbols');
  const [density, setDensity] = useState<DensityPreset>('medium');
  const [bpm, setBpm] = useState<number>(SPECIES[initial.species].baseBpm);
  const [reverb, setReverb] = useState<number>(0.42);
  const [muted, setMuted] = useState<boolean>(false);
  const [hoverPlay, setHoverPlay] = useState<boolean>(true);
  const [showReticle, setShowReticle] = useState<boolean>(true);
  const [autoOrbit, setAutoOrbit] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [notePulse, setNotePulse] = useState<number>(0);

  const stageRef = useRef<AsciiFlowerStageHandle | null>(null);
  const timerRef = useRef<number | null>(null);
  const stepRef = useRef<number>(0);

  const palette = PALETTES[paletteId];
  const isLight = palette.mode === 'light';
  const speciesCfg = SPECIES[species];

  const melody = useMemo(
    () => composeSeedMelody(seed, speciesCfg.noteCount, 16),
    [seed, speciesCfg.noteCount]
  );

  useEffect(() => {
    const root = document.documentElement;
    if (isLight) {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
  }, [isLight]);

  useEffect(() => {
    audioEngine.setReverb(reverb);
  }, [reverb]);

  useEffect(() => {
    audioEngine.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    const params = new URLSearchParams({
      s: species,
      p: paletteId,
      seed: String(seed),
    });
    window.history.replaceState(null, '', `#${params.toString()}`);
  }, [species, paletteId, seed]);

  // Seed melody sequencer
  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (!isPlaying) return;

    audioEngine.unlock();
    const stepMs = (60 / bpm / 2) * 1000;

    const tick = () => {
      const idx = stepRef.current % melody.length;
      const step = melody[idx];
      if (step && step.noteIndex !== null) {
        stageRef.current?.pluckNote(
          step.noteIndex,
          step.velocity,
          (stepMs / 1000) * step.durationSteps
        );
      }
      stepRef.current = (idx + 1) % melody.length;
    };

    tick();
    timerRef.current = window.setInterval(tick, stepMs);
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isPlaying, bpm, melody]);

  const handleNotePlay = useCallback(() => {
    setNotePulse((n) => (n + 1) % 1000);
  }, []);

  // Keyboard shortcuts: Space (play/stop), R (new seed), A-K / 1-8 (notes), Esc (close popover)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.repeat) return;

      const key = e.key.toLowerCase();
      if (key === 'escape') {
        setMenuOpen(false);
        return;
      }
      if (key === ' ') {
        e.preventDefault();
        audioEngine.unlock();
        setIsPlaying((p) => !p);
        return;
      }
      if (key === 'r') {
        setSeed(randomSeed());
        return;
      }
      if (key in KEY_TO_NOTE) {
        audioEngine.unlock();
        stageRef.current?.pluckNote(KEY_TO_NOTE[key], 0.8);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSelectSpecies = (nextId: SpeciesId) => {
    setSpecies(nextId);
    const sp = SPECIES[nextId];
    setPaletteId(sp.defaultPalette);
    setSeed(sp.defaultSeed);
    setBpm(sp.baseBpm);
    stepRef.current = 0;
  };

  const fg = isLight ? 'text-[#1c1816]' : 'text-[#f2eee7]';
  const fgMuted = isLight ? 'text-[#1c1816]/45' : 'text-[#f2eee7]/42';
  const fgHover = isLight ? 'hover:text-[#1c1816]' : 'hover:text-[#f2eee7]';
  const panelBg = isLight
    ? 'bg-[#f4f0e7]/85 border-[#1c1816]/12'
    : 'bg-[#08090d]/82 border-[#f2eee7]/12';
  const chipOff = isLight
    ? 'text-[#1c1816]/60 hover:text-[#1c1816] border-[#1c1816]/12'
    : 'text-[#f2eee7]/55 hover:text-[#f2eee7] border-[#f2eee7]/12';
  const chipOn = isLight
    ? 'bg-[#1c1816] text-[#f4f0e7] border-[#1c1816]'
    : 'bg-[#f2eee7] text-[#08090d] border-[#f2eee7]';

  return (
    <div
      className="fixed inset-0 w-screen h-[100dvh] overflow-hidden overscroll-none"
      style={{ backgroundColor: isLight ? '#ece7da' : '#020205' }}
    >
      {/* Full-bleed WebGL2 ASCII symbol stage */}
      <AsciiFlowerStage
        ref={stageRef}
        species={species}
        paletteId={paletteId}
        seed={seed}
        symbolSet={symbolSet}
        density={density}
        hoverPlay={hoverPlay}
        showReticle={showReticle}
        autoOrbit={autoOrbit}
        onNotePlay={handleNotePlay}
      />

      {/* Top-left: whisper-quiet single-line scrollable species selector */}
      <nav
        aria-label="Flowers"
        className="fixed z-20 flex items-center gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar font-mono text-[11px] tracking-wider uppercase pr-6"
        style={{
          top: 'max(0.75rem, env(safe-area-inset-top))',
          left: 'max(1rem, env(safe-area-inset-left))',
          right: 'calc(max(1rem, env(safe-area-inset-right)) + 6.25rem)',
          WebkitMaskImage: 'linear-gradient(to right, #000 84%, transparent 100%)',
          maskImage: 'linear-gradient(to right, #000 84%, transparent 100%)',
        }}
      >
        {SPECIES_LIST.map((sp) => {
          const active = sp.id === species;
          return (
            <button
              key={sp.id}
              onClick={() => handleSelectSpecies(sp.id)}
              className={`relative min-h-[40px] sm:min-h-[30px] flex items-center py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active ? fg : `${fgMuted} ${fgHover}`
              }`}
            >
              {SHORT_NAMES[sp.id]}
              {active && (
                <span
                  className="absolute left-0 right-0 bottom-1.5 sm:bottom-0 h-px"
                  style={{ backgroundColor: palette.accent }}
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Top-right: thumb-friendly Play + Controls icons */}
      <div
        className="fixed z-30 flex items-center gap-2 sm:gap-1.5"
        style={{
          top: 'max(0.75rem, env(safe-area-inset-top))',
          right: 'max(1rem, env(safe-area-inset-right))',
        }}
      >
        <button
          onClick={() => {
            audioEngine.unlock();
            setIsPlaying((p) => !p);
          }}
          aria-label={isPlaying ? 'Stop melody' : 'Play melody'}
          title={isPlaying ? 'Stop (Space)' : 'Play (Space)'}
          className={`w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg sm:rounded-md border backdrop-blur-md transition-colors cursor-pointer ${
            isPlaying ? chipOn : `${panelBg} ${fgMuted} ${fgHover}`
          }`}
        >
          {isPlaying ? (
            <Square className="w-3.5 h-3.5 sm:w-3 sm:h-3 fill-current" />
          ) : (
            <Play className="w-3.5 h-3.5 sm:w-3 sm:h-3 fill-current translate-x-[0.5px]" />
          )}
        </button>

        <button
          onClick={() => setMenuOpen((o) => !o)}
          aria-label="Toggle controls"
          title="Controls"
          className={`w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg sm:rounded-md border backdrop-blur-md transition-colors cursor-pointer ${
            menuOpen ? chipOn : `${panelBg} ${fgMuted} ${fgHover}`
          }`}
        >
          {menuOpen ? (
            <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          ) : (
            <SlidersHorizontal className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          )}
        </button>
      </div>

      {/* Tap-outside backdrop on mobile when controls sheet is open */}
      {menuOpen && (
        <button
          aria-label="Close controls"
          onClick={() => setMenuOpen(false)}
          className="fixed inset-0 z-20 sm:hidden bg-black/35 backdrop-blur-[1px] cursor-default"
        />
      )}

      {/* Collapsible compact control drawer (bottom sheet on mobile, popover on desktop) */}
      {menuOpen && (
        <aside
          className={`fixed z-30 inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] sm:bottom-auto sm:inset-x-auto sm:top-14 sm:right-4 sm:w-64 p-5 sm:p-4 rounded-xl sm:rounded-lg border backdrop-blur-xl font-mono text-xs sm:text-[11px] space-y-4 max-h-[75dvh] overflow-y-auto ${panelBg} ${fg}`}
          style={{
            ['--slider-thumb' as string]: isLight ? '#1c1816' : '#f2eee7',
            ['--slider-ring' as string]: isLight ? '#f4f0e7' : '#08090d',
          }}
        >
          {/* Palette */}
          <div className="space-y-2 sm:space-y-1.5">
            <div className={`uppercase tracking-widest text-[10px] sm:text-[9px] ${fgMuted}`}>Palette</div>
            <div className="flex items-center gap-3 sm:gap-2 flex-wrap">
              {PALETTE_LIST.map((p) => {
                const active = p.id === paletteId;
                return (
                  <button
                    key={p.id}
                    onClick={() => setPaletteId(p.id)}
                    title={p.name}
                    aria-label={p.name}
                    className={`w-8 h-8 sm:w-6 sm:h-6 rounded-full border transition-transform cursor-pointer ${
                      active ? 'scale-110 ring-1 ring-offset-1' : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{
                      background: `radial-gradient(circle at 35% 35%, ${p.swatch[2]}, ${p.swatch[0]})`,
                      borderColor: isLight ? 'rgba(28,24,22,0.22)' : 'rgba(255,255,255,0.24)',
                    }}
                  />
                );
              })}
            </div>
          </div>

          {/* Charset */}
          <div className="space-y-2 sm:space-y-1.5">
            <div className={`uppercase tracking-widest text-[10px] sm:text-[9px] ${fgMuted}`}>Symbols</div>
            <div className="grid grid-cols-2 gap-2 sm:gap-1.5">
              {(
                [
                  { id: 'symbols', label: '~!@#$%' },
                  { id: 'classic', label: 'ASCII' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setSymbolSet(opt.id)}
                  className={`py-2.5 sm:py-1 rounded-md sm:rounded border transition-colors cursor-pointer ${
                    symbolSet === opt.id ? chipOn : chipOff
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Density */}
          <div className="space-y-2 sm:space-y-1.5">
            <div className={`uppercase tracking-widest text-[10px] sm:text-[9px] ${fgMuted}`}>Grid</div>
            <div className="grid grid-cols-3 gap-2 sm:gap-1.5">
              {(['low', 'medium', 'high'] as const).map((lvl) => (
                <button
                  key={lvl}
                  onClick={() => setDensity(lvl)}
                  className={`py-2.5 sm:py-1 rounded-md sm:rounded border capitalize transition-colors cursor-pointer ${
                    density === lvl ? chipOn : chipOff
                  }`}
                >
                  {lvl === 'medium' ? 'Med' : lvl}
                </button>
              ))}
            </div>
          </div>

          {/* Sliders */}
          <div className="space-y-4 sm:space-y-2.5">
            <label className="block space-y-2.5 sm:space-y-1.5">
              <div className="flex justify-between">
                <span className={`uppercase tracking-widest text-[10px] sm:text-[9px] ${fgMuted}`}>Tempo</span>
                <span className="tabular-nums opacity-75">{bpm}</span>
              </div>
              <input
                type="range"
                min={52}
                max={148}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="glyph-slider"
              />
            </label>

            <label className="block space-y-2.5 sm:space-y-1.5">
              <div className="flex justify-between">
                <span className={`uppercase tracking-widest text-[10px] sm:text-[9px] ${fgMuted}`}>Reverb</span>
                <span className="tabular-nums opacity-75">{Math.round(reverb * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={reverb}
                onChange={(e) => setReverb(Number(e.target.value))}
                className="glyph-slider"
              />
            </label>
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-3 gap-2 sm:gap-1.5">
            <button
              onClick={() => setHoverPlay((h) => !h)}
              className={`py-2.5 sm:py-1 rounded-md sm:rounded border transition-colors cursor-pointer ${
                hoverPlay ? chipOn : chipOff
              }`}
            >
              Hover
            </button>
            <button
              onClick={() => setShowReticle((r) => !r)}
              className={`py-2.5 sm:py-1 rounded-md sm:rounded border transition-colors cursor-pointer ${
                showReticle ? chipOn : chipOff
              }`}
            >
              Marks
            </button>
            <button
              onClick={() => setAutoOrbit((o) => !o)}
              className={`py-2.5 sm:py-1 rounded-md sm:rounded border transition-colors cursor-pointer ${
                autoOrbit ? chipOn : chipOff
              }`}
            >
              Drift
            </button>
          </div>

          {/* Quick actions */}
          <div className="grid grid-cols-3 gap-2 sm:gap-1.5 pt-2 sm:pt-1 border-t border-current/10">
            <button
              onClick={() => setSeed(randomSeed())}
              className={`py-2.5 sm:py-1.5 flex items-center justify-center gap-1 rounded-md sm:rounded border transition-colors cursor-pointer ${chipOff}`}
              title="New seed (R)"
            >
              <Shuffle className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
              <span>Seed</span>
            </button>
            <button
              onClick={() => stageRef.current?.replayGrowth()}
              className={`py-2.5 sm:py-1.5 flex items-center justify-center gap-1 rounded-md sm:rounded border transition-colors cursor-pointer ${chipOff}`}
              title="Replay growth"
            >
              <RotateCcw className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
              <span>Grow</span>
            </button>
            <button
              onClick={() => stageRef.current?.exportPNG()}
              className={`py-2.5 sm:py-1.5 flex items-center justify-center gap-1 rounded-md sm:rounded border transition-colors cursor-pointer ${chipOff}`}
              title="Save PNG"
            >
              <Download className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
              <span>PNG</span>
            </button>
          </div>
        </aside>
      )}

      {/* Bottom-left: whisper-quiet specimen tag */}
      <div
        className={`fixed z-20 pointer-events-none font-mono text-[10px] tracking-widest uppercase flex items-center gap-2 ${fgMuted}`}
        style={{
          bottom: 'max(1rem, env(safe-area-inset-bottom))',
          left: 'max(1rem, env(safe-area-inset-left))',
        }}
      >
        <span>{speciesCfg.latin}</span>
        <span>·</span>
        <span className="tabular-nums">{formatSeed(seed)}</span>
      </div>

      {/* Bottom-right: thumb-friendly 4-bar audio toggle */}
      <button
        onClick={() => {
          audioEngine.unlock();
          setMuted((m) => !m);
        }}
        aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        title={muted ? 'Unmute' : 'Mute'}
        className={`fixed z-20 h-10 w-10 sm:h-7 sm:w-auto sm:px-2 flex items-end justify-center gap-[2.5px] pb-3 sm:pb-1.5 rounded-md transition-opacity cursor-pointer ${
          muted ? 'opacity-30 hover:opacity-65' : 'opacity-65 hover:opacity-100'
        }`}
        style={{
          bottom: 'max(0.5rem, env(safe-area-inset-bottom))',
          right: 'max(0.75rem, env(safe-area-inset-right))',
        }}
      >
        {[0, 1, 2, 3].map((idx) => {
          const baseH = muted ? 3 : isPlaying ? 5 + ((idx * 5 + notePulse) % 10) : 5 + ((idx * 3) % 7);
          return (
            <span
              key={idx}
              className={`w-[2px] rounded-full transition-all duration-150 ${
                isLight ? 'bg-[#1c1816]' : 'bg-[#f2eee7]'
              }`}
              style={{ height: `${baseH}px` }}
            />
          );
        })}
      </button>
    </div>
  );
}
