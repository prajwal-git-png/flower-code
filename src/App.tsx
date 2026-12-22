import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import { AboutView } from './components/AboutView';
import { CollectionView } from './components/CollectionView';
import { EnsembleStage } from './components/EnsembleStage';
import type { FlowerCanvasHandle } from './components/FlowerCanvas';
import { InstrumentView } from './components/InstrumentView';
import { audioEngine } from './engine/audio';
import { composeSeedMelody } from './engine/music';
import { formatSeed, randomSeed } from './engine/rng';
import {
  PALETTES,
  SPECIES,
  type PaletteId,
  type RenderStyle,
  type SpeciesId,
} from './engine/species';
import type { AppView, EnsembleSlot, SavedSpecimen } from './types/specimen';

const SAVED_STORAGE_KEY = 'glyphora_saved_specimens_v1';
const ENSEMBLE_STORAGE_KEY = 'glyphora_ensemble_v1';

const DEFAULT_ENSEMBLE: EnsembleSlot[] = [
  { id: 'slot-1', species: 'rose', palette: 'vermilion', seed: 4821, muted: false },
  { id: 'slot-2', species: 'lotus', palette: 'jade', seed: 1904, muted: false },
  { id: 'slot-3', species: 'orchid', palette: 'twilight', seed: 6273, muted: false },
  { id: 'slot-4', species: 'passion', palette: 'ochre', seed: 3512, muted: true },
];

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

function parseInitialHash(): {
  species: SpeciesId;
  palette: PaletteId;
  seed: number;
  style: RenderStyle;
} {
  const fallback = {
    species: 'rose' as SpeciesId,
    palette: 'vermilion' as PaletteId,
    seed: SPECIES.rose.defaultSeed,
    style: 'glyphs' as RenderStyle,
  };
  try {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return fallback;
    const params = new URLSearchParams(hash);
    const sp = params.get('s') as SpeciesId | null;
    const pal = params.get('p') as PaletteId | null;
    const sd = Number(params.get('seed'));
    const st = params.get('style') as RenderStyle | null;
    return {
      species: sp && sp in SPECIES ? sp : fallback.species,
      palette: pal && pal in PALETTES ? pal : fallback.palette,
      seed: Number.isFinite(sd) && sd > 0 && sd < 10000 ? Math.floor(sd) : fallback.seed,
      style: st === 'glyphs' || st === 'hybrid' || st === 'botanical' ? st : fallback.style,
    };
  } catch {
    return fallback;
  }
}

export default function App() {
  const initial = useMemo(() => parseInitialHash(), []);
  const [view, setView] = useState<AppView>('instrument');
  const [species, setSpecies] = useState<SpeciesId>(initial.species);
  const [paletteId, setPaletteId] = useState<PaletteId>(initial.palette);
  const [seed, setSeed] = useState<number>(initial.seed);
  const [style, setStyle] = useState<RenderStyle>(initial.style);
  const [bpm, setBpm] = useState<number>(SPECIES[initial.species].baseBpm);
  const [reverb, setReverb] = useState<number>(0.42);
  const [muted, setMuted] = useState<boolean>(false);
  const [hoverPlay, setHoverPlay] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [activeStep, setActiveStep] = useState<number>(0);
  const [lastNoteIdx, setLastNoteIdx] = useState<number | null>(null);

  const [savedSpecimens, setSavedSpecimens] = useState<SavedSpecimen[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [ensembleSlots, setEnsembleSlots] = useState<EnsembleSlot[]>(() => {
    try {
      const raw = localStorage.getItem(ENSEMBLE_STORAGE_KEY);
      if (!raw) return DEFAULT_ENSEMBLE;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_ENSEMBLE;
    } catch {
      return DEFAULT_ENSEMBLE;
    }
  });

  const canvasRef = useRef<FlowerCanvasHandle | null>(null);
  const melodyTimerRef = useRef<number | null>(null);
  const stepCounterRef = useRef<number>(0);

  const palette = PALETTES[paletteId];
  const isLight = palette.mode === 'light';
  const speciesCfg = SPECIES[species];

  const melody = useMemo(
    () => composeSeedMelody(seed, speciesCfg.noteCount, 16),
    [seed, speciesCfg.noteCount]
  );

  // Persist saved specimens & ensemble
  useEffect(() => {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedSpecimens));
    } catch {
      // ignore storage quota errors
    }
  }, [savedSpecimens]);

  useEffect(() => {
    try {
      localStorage.setItem(ENSEMBLE_STORAGE_KEY, JSON.stringify(ensembleSlots));
    } catch {
      // ignore storage quota errors
    }
  }, [ensembleSlots]);

  // Sync light/dark class on <html> cleanly with palette mode
  useEffect(() => {
    const root = document.documentElement;
    if (isLight) {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
  }, [isLight]);

  // Keep audio engine parameters synced
  useEffect(() => {
    audioEngine.setReverb(reverb);
  }, [reverb]);

  useEffect(() => {
    audioEngine.setMuted(muted);
  }, [muted]);

  // Sync URL hash for effortless sharing & reload persistence
  useEffect(() => {
    const params = new URLSearchParams({
      s: species,
      p: paletteId,
      seed: String(seed),
      style,
    });
    window.history.replaceState(null, '', `#${params.toString()}`);
  }, [species, paletteId, seed, style]);

  // Seed melody auto-player
  useEffect(() => {
    if (melodyTimerRef.current !== null) {
      window.clearInterval(melodyTimerRef.current);
      melodyTimerRef.current = null;
    }
    if (!isPlaying || view !== 'instrument') return;

    audioEngine.unlock();
    const stepMs = (60 / bpm / 2) * 1000;

    const tick = () => {
      const idx = stepCounterRef.current % melody.length;
      setActiveStep(idx);
      const step = melody[idx];
      if (step && step.noteIndex !== null) {
        canvasRef.current?.pluckNote(
          step.noteIndex,
          step.velocity,
          (stepMs / 1000) * step.durationSteps
        );
      }
      stepCounterRef.current = (idx + 1) % melody.length;
    };

    tick();
    melodyTimerRef.current = window.setInterval(tick, stepMs);
    return () => {
      if (melodyTimerRef.current !== null) {
        window.clearInterval(melodyTimerRef.current);
        melodyTimerRef.current = null;
      }
    };
  }, [isPlaying, bpm, melody, view]);

  const handleNotePlay = useCallback((idx: number) => {
    setLastNoteIdx(idx);
    window.setTimeout(() => {
      setLastNoteIdx((prev) => (prev === idx ? null : prev));
    }, 260);
  }, []);

  const handleManualKeyPluck = useCallback((idx: number) => {
    audioEngine.unlock();
    canvasRef.current?.pluckNote(idx, 0.82);
  }, []);

  // Keyboard play shortcuts (A-K / 1-8, Space toggle play, R new seed)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.repeat) return;

      const key = e.key.toLowerCase();
      if (key === ' ') {
        e.preventDefault();
        if (view === 'instrument') {
          audioEngine.unlock();
          setIsPlaying((p) => !p);
        }
        return;
      }
      if (key === 'r' && view === 'instrument') {
        setSeed(randomSeed());
        return;
      }
      if (view === 'instrument' && key in KEY_TO_NOTE) {
        handleManualKeyPluck(KEY_TO_NOTE[key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, handleManualKeyPluck]);

  const handleSelectSpecies = (nextId: SpeciesId) => {
    setSpecies(nextId);
    const sp = SPECIES[nextId];
    setPaletteId(sp.defaultPalette);
    setSeed(sp.defaultSeed);
    setBpm(sp.baseBpm);
    stepCounterRef.current = 0;
  };

  const handleOpenSpecimen = (
    sp: SpeciesId,
    pal: PaletteId,
    sd: number,
    st?: RenderStyle
  ) => {
    setSpecies(sp);
    setPaletteId(pal);
    setSeed(sd);
    if (st) setStyle(st);
    setBpm(SPECIES[sp].baseBpm);
    stepCounterRef.current = 0;
    setView('instrument');
  };

  const handleSaveSpecimen = () => {
    const id = `${species}-${paletteId}-${seed}`;
    setSavedSpecimens((prev) => {
      if (prev.some((item) => item.id === id)) return prev;
      return [
        {
          id,
          species,
          palette: paletteId,
          style,
          seed,
          label: `${SPECIES[species].name} ${formatSeed(seed)}`,
          createdAt: Date.now(),
        },
        ...prev,
      ];
    });
  };

  const handleAddToEnsemble = (sp: SpeciesId, pal: PaletteId, sd: number) => {
    setEnsembleSlots((prev) => {
      // Replace a muted slot first, else rotate the last slot
      const mutedIdx = prev.findIndex((s) => s.muted);
      const targetIdx = mutedIdx >= 0 ? mutedIdx : prev.length - 1;
      return prev.map((slot, i) =>
        i === targetIdx ? { ...slot, species: sp, palette: pal, seed: sd, muted: false } : slot
      );
    });
  };

  const handleShareLink = () => {
    const url = window.location.href;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url);
    }
  };

  const togglePlayHeader = () => {
    audioEngine.unlock();
    if (view !== 'instrument') {
      setView('instrument');
      setIsPlaying(true);
    } else {
      setIsPlaying((p) => !p);
    }
  };

  const borderClass = isLight ? 'border-[#1d1a16]/12' : 'border-[#f2ede4]/10';
  const mutedText = isLight ? 'text-[#665e54]' : 'text-[#a39b91]';
  const strongText = isLight ? 'text-[#1d1a16]' : 'text-[#f2ede4]';
  const hoverStrongText = isLight ? 'hover:text-[#1d1a16]' : 'hover:text-[#f2ede4]';

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'instrument', label: 'Instrument' },
    { id: 'collection', label: 'Collection' },
    { id: 'ensemble', label: 'Ensemble' },
    { id: 'about', label: 'About' },
  ];

  return (
    <div
      className="min-h-screen flex flex-col transition-colors duration-300"
      style={{
        backgroundColor: palette.bg,
        color: palette.ink,
      }}
    >
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header
        className={`sticky top-0 z-40 border-b ${borderClass} backdrop-blur-md transition-colors duration-300`}
        style={{
          backgroundColor: isLight ? 'rgba(244, 240, 231, 0.88)' : 'rgba(11, 10, 12, 0.84)',
        }}
      >
        <div className="max-w-[1420px] mx-auto px-5 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            onClick={() => setView('instrument')}
            className={`font-serif text-2xl font-semibold tracking-tight whitespace-nowrap shrink-0 cursor-pointer ${strongText}`}
          >
            Glyphora
          </button>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (item.id !== 'instrument') setIsPlaying(false);
                    setView(item.id);
                  }}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? strongText : `${mutedText} ${hoverStrongText}`
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      className="absolute left-0 right-0 -bottom-0.5 h-px"
                      style={{ backgroundColor: palette.accent }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            onClick={togglePlayHeader}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isLight
                ? 'bg-[#1d1a16] text-[#f4f0e7] hover:bg-[#332e27]'
                : 'bg-[#f2ede4] text-[#0c0b0e] hover:bg-white'
            }`}
          >
            {isPlaying && view === 'instrument' ? (
              <Square className="w-3 h-3 fill-current" />
            ) : (
              <Play className="w-3 h-3 fill-current" />
            )}
            <span>{isPlaying && view === 'instrument' ? 'Stop Melody' : 'Play Melody'}</span>
          </button>
        </div>

        {/* Compact mobile nav row */}
        <nav className={`flex md:hidden items-center justify-around border-t ${borderClass} h-10 text-xs`}>
          {navItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  if (item.id !== 'instrument') setIsPlaying(false);
                  setView(item.id);
                }}
                className={`px-2 py-1 whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? `${strongText} font-medium` : mutedText
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {view === 'instrument' && (
          <InstrumentView
            canvasRef={canvasRef}
            species={species}
            onSelectSpecies={handleSelectSpecies}
            paletteId={paletteId}
            onSelectPalette={setPaletteId}
            seed={seed}
            onChangeSeed={setSeed}
            onRandomizeSeed={() => setSeed(randomSeed())}
            style={style}
            onChangeStyle={setStyle}
            bpm={bpm}
            onChangeBpm={setBpm}
            reverb={reverb}
            onChangeReverb={setReverb}
            muted={muted}
            onToggleMute={() => setMuted((m) => !m)}
            hoverPlay={hoverPlay}
            onToggleHoverPlay={() => setHoverPlay((h) => !h)}
            isPlaying={isPlaying}
            activeStep={activeStep}
            melody={melody}
            lastNoteIdx={lastNoteIdx}
            onNotePlay={handleNotePlay}
            onManualKeyPluck={handleManualKeyPluck}
            onSaveSpecimen={handleSaveSpecimen}
            onAddToEnsemble={() => handleAddToEnsemble(species, paletteId, seed)}
            onShareLink={handleShareLink}
          />
        )}

        {view === 'collection' && (
          <CollectionView
            activePaletteId={paletteId}
            style={style}
            savedSpecimens={savedSpecimens}
            onOpenSpecimen={handleOpenSpecimen}
            onAddToEnsemble={handleAddToEnsemble}
            onDeleteSaved={(id) =>
              setSavedSpecimens((prev) => prev.filter((item) => item.id !== id))
            }
          />
        )}

        {view === 'ensemble' && (
          <EnsembleStage
            slots={ensembleSlots}
            onChangeSlots={setEnsembleSlots}
            style={style}
            bpm={bpm}
            onChangeBpm={setBpm}
            activePaletteId={paletteId}
          />
        )}

        {view === 'about' && (
          <AboutView
            activePaletteId={paletteId}
            onStartInstrument={() => setView('instrument')}
          />
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className={`border-t ${borderClass} mt-10`}>
        <div className={`max-w-[1420px] mx-auto px-5 sm:px-6 lg:px-10 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs ${mutedText}`}>
          <p className="font-serif text-sm">
            Glyphora · Generative Botanical Instruments
          </p>
          <p>
            8 procedural species · Real-time Web Audio synthesis · Saved locally in your browser
          </p>
        </div>
      </footer>
    </div>
  );
}
