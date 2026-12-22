import { useEffect, useState, type RefObject } from 'react';
import {
  BookmarkPlus,
  Check,
  Download,
  Layers,
  Link2,
  Shuffle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { FlowerCanvas, type FlowerCanvasHandle } from './FlowerCanvas';
import { buildScaleNotes, type MelodyStep } from '../engine/music';
import { formatSeed } from '../engine/rng';
import {
  PALETTES,
  PALETTE_LIST,
  SPECIES,
  SPECIES_LIST,
  type PaletteId,
  type RenderStyle,
  type SpeciesId,
} from '../engine/species';

interface InstrumentViewProps {
  canvasRef: RefObject<FlowerCanvasHandle | null>;
  species: SpeciesId;
  onSelectSpecies: (id: SpeciesId) => void;
  paletteId: PaletteId;
  onSelectPalette: (id: PaletteId) => void;
  seed: number;
  onChangeSeed: (seed: number) => void;
  onRandomizeSeed: () => void;
  style: RenderStyle;
  onChangeStyle: (style: RenderStyle) => void;
  bpm: number;
  onChangeBpm: (bpm: number) => void;
  reverb: number;
  onChangeReverb: (reverb: number) => void;
  muted: boolean;
  onToggleMute: () => void;
  hoverPlay: boolean;
  onToggleHoverPlay: () => void;
  isPlaying: boolean;
  activeStep: number;
  melody: MelodyStep[];
  lastNoteIdx: number | null;
  onNotePlay: (noteIndex: number, noteName: string) => void;
  onManualKeyPluck: (noteIndex: number) => void;
  onSaveSpecimen: () => void;
  onAddToEnsemble: () => void;
  onShareLink: () => void;
}

const KEY_LABELS = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K'];

export function InstrumentView({
  canvasRef,
  species,
  onSelectSpecies,
  paletteId,
  onSelectPalette,
  seed,
  onChangeSeed,
  onRandomizeSeed,
  style,
  onChangeStyle,
  bpm,
  onChangeBpm,
  reverb,
  onChangeReverb,
  muted,
  onToggleMute,
  hoverPlay,
  onToggleHoverPlay,
  isPlaying,
  activeStep,
  melody,
  lastNoteIdx,
  onNotePlay,
  onManualKeyPluck,
  onSaveSpecimen,
  onAddToEnsemble,
  onShareLink,
}: InstrumentViewProps) {
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [ensembleFeedback, setEnsembleFeedback] = useState(false);
  const [shareFeedback, setShareFeedback] = useState(false);
  const [seedInput, setSeedInput] = useState(String(seed));

  useEffect(() => {
    setSeedInput(String(seed));
  }, [seed]);

  const speciesCfg = SPECIES[species];
  const palette = PALETTES[paletteId];
  const isLight = palette.mode === 'light';
  const scaleNotes = buildScaleNotes(palette.rootMidi, palette.scaleId, speciesCfg.noteCount);

  const borderClass = isLight ? 'border-[#1d1a16]/12' : 'border-[#f2ede4]/10';
  const subtleBg = isLight ? 'bg-[#1d1a16]/[0.04]' : 'bg-[#f2ede4]/[0.05]';
  const mutedText = isLight ? 'text-[#665e54]' : 'text-[#a39b91]';
  const strongText = isLight ? 'text-[#1d1a16]' : 'text-[#f2ede4]';
  const hoverStrongText = isLight ? 'hover:text-[#1d1a16]' : 'hover:text-[#f2ede4]';

  const commitSeedInput = () => {
    const parsed = parseInt(seedInput.replace(/\D/g, ''), 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      onChangeSeed(Math.min(9999, Math.max(1, parsed)));
    } else {
      setSeedInput(String(seed));
    }
  };

  const handleSave = () => {
    onSaveSpecimen();
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 1800);
  };

  const handleEnsemble = () => {
    onAddToEnsemble();
    setEnsembleFeedback(true);
    window.setTimeout(() => setEnsembleFeedback(false), 1800);
  };

  const handleShare = () => {
    onShareLink();
    setShareFeedback(true);
    window.setTimeout(() => setShareFeedback(false), 1800);
  };

  const handleExport = () => {
    canvasRef.current?.exportPng(`glyphora-${species}-${seed}.png`);
  };

  return (
    <section className="max-w-[1420px] mx-auto px-5 sm:px-6 lg:px-10 py-6 lg:py-8">
      {/* Main Interactive Split: Dominant Canvas (left) + Hairline Control Rail (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        {/* Left Dominant Interactive Stage */}
        <div className="lg:col-span-8 flex flex-col min-w-0">
          <div
            className={`relative w-full h-[460px] sm:h-[560px] lg:h-[640px] rounded-xl overflow-hidden border ${borderClass}`}
          >
            <FlowerCanvas
              ref={canvasRef}
              species={species}
              paletteId={paletteId}
              seed={seed}
              style={style}
              hoverPlay={hoverPlay}
              onNotePlay={onNotePlay}
            />

            {/* Minimal unboxed specimen overlay caption */}
            <div className="pointer-events-none absolute top-5 left-6 right-6 flex items-start justify-between gap-4">
              <div>
                <p className={`text-xs font-mono tabular-nums ${mutedText}`}>
                  No. {speciesCfg.index} · {speciesCfg.family} · {formatSeed(seed)}
                </p>
                <h1 className={`font-serif text-3xl sm:text-4xl font-medium tracking-tight leading-tight mt-0.5 ${strongText}`}>
                  {speciesCfg.name}
                </h1>
                <p className={`font-serif italic text-sm ${mutedText}`}>{speciesCfg.latin}</p>
              </div>

              <div className={`text-right text-xs font-mono tabular-nums ${mutedText} shrink-0 hidden sm:block`}>
                <p className={strongText}>{speciesCfg.voiceLabel}</p>
                <p>{palette.scaleLabel}</p>
              </div>
            </div>

            {/* Quiet bottom interaction caption + live melody step strip */}
            <div className="pointer-events-none absolute bottom-4 left-6 right-6 flex items-center justify-between gap-4">
              <p className={`text-xs ${mutedText}`}>
                {hoverPlay
                  ? 'Sweep cursor across petals to play'
                  : 'Click, hold, or drag across petals to play'}
              </p>

              {/* Subtle 16-step melody pulse indicator */}
              <div className="flex items-center gap-1" aria-hidden="true">
                {melody.map((st, idx) => {
                  const isCurrent = isPlaying && activeStep === idx;
                  const hasNote = st.noteIndex !== null;
                  return (
                    <span
                      key={st.step}
                      className="block w-1 rounded-full transition-all duration-150"
                      style={{
                        height: isCurrent ? '14px' : hasNote ? '8px' : '3px',
                        backgroundColor: isCurrent
                          ? palette.accent
                          : hasNote
                            ? isLight
                              ? 'rgba(29,26,22,0.3)'
                              : 'rgba(242,237,228,0.28)'
                            : isLight
                              ? 'rgba(29,26,22,0.12)'
                              : 'rgba(242,237,228,0.1)',
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* Playable Scale Keyboard Strip */}
          <div className="mt-5">
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {scaleNotes.map((note, idx) => {
                const isActive = lastNoteIdx === idx;
                return (
                  <button
                    key={note.midi}
                    onClick={() => onManualKeyPluck(idx)}
                    className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-lg border transition-all duration-150 cursor-pointer ${borderClass} ${
                      isActive ? 'scale-[0.97]' : subtleBg
                    }`}
                    style={
                      isActive
                        ? {
                            borderColor: palette.accent,
                            backgroundColor: isLight ? 'rgba(143,48,58,0.12)' : 'rgba(242,237,228,0.14)',
                          }
                        : undefined
                    }
                    aria-label={`Play note ${note.name} (key ${KEY_LABELS[idx]})`}
                  >
                    <span className={`font-mono tabular-nums text-xs font-medium ${strongText}`}>
                      {note.name}
                    </span>
                    <span className={`font-mono text-[10px] mt-0.5 ${mutedText}`}>
                      {KEY_LABELS[idx]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Editorial Control Rail (clean whitespace & hairline dividers, zero card nesting) */}
        <aside className="lg:col-span-4 flex flex-col justify-between gap-7 min-w-0">
          <div className="space-y-6">
            {/* Species Selector */}
            <div className={`pb-6 border-b ${borderClass}`}>
              <div className="flex items-baseline justify-between mb-3">
                <h2 className={`text-xs font-medium tracking-wide ${strongText}`}>Species</h2>
                <span className={`text-xs font-mono tabular-nums ${mutedText}`}>8 specimens</span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                {SPECIES_LIST.map((sp) => {
                  const selected = sp.id === species;
                  return (
                    <button
                      key={sp.id}
                      onClick={() => onSelectSpecies(sp.id)}
                      className={`group flex items-baseline justify-between gap-2 py-1.5 text-left border-b transition-colors cursor-pointer whitespace-nowrap truncate ${
                        selected
                          ? isLight
                            ? 'border-[#1d1a16] text-[#1d1a16]'
                            : 'border-[#f2ede4] text-[#f2ede4]'
                          : `border-transparent ${mutedText} ${hoverStrongText}`
                      }`}
                    >
                      <span className="font-serif text-[17px] leading-none truncate">
                        {sp.name}
                      </span>
                      <span className="font-mono tabular-nums text-[10px] opacity-60 shrink-0">
                        {sp.index}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className={`mt-4 text-xs leading-relaxed ${mutedText}`}>{speciesCfg.description}</p>
            </div>

            {/* Palette & Linked Musical Scale */}
            <div className={`pb-6 border-b ${borderClass}`}>
              <div className="flex items-baseline justify-between mb-3">
                <h2 className={`text-xs font-medium tracking-wide ${strongText}`}>Palette & Scale</h2>
                <span className={`text-xs font-mono ${mutedText}`}>{palette.scaleLabel}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
                {PALETTE_LIST.map((pal) => {
                  const active = pal.id === paletteId;
                  return (
                    <button
                      key={pal.id}
                      onClick={() => onSelectPalette(pal.id)}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer min-w-0 ${
                        active
                          ? isLight
                            ? 'border-[#1d1a16] bg-[#1d1a16]/[0.06]'
                            : 'border-[#f2ede4]/60 bg-[#f2ede4]/[0.08]'
                          : `${borderClass} hover:opacity-100 opacity-85`
                      }`}
                    >
                      <span className="flex items-center shrink-0 overflow-hidden rounded-sm">
                        {pal.swatch.slice(0, 3).map((hex, i) => (
                          <span
                            key={i}
                            className="block w-2 h-4"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                      <span className={`text-xs truncate ${active ? strongText : mutedText}`}>
                        {pal.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Rendering Style + Interaction Controls */}
            <div className={`pb-6 border-b ${borderClass} space-y-5`}>
              <div className="flex items-center justify-between gap-4">
                <span className={`text-xs font-medium ${strongText}`}>Render Style</span>
                <div className={`flex items-center p-0.5 rounded-lg ${subtleBg}`}>
                  {(['glyphs', 'hybrid', 'botanical'] as const).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => onChangeStyle(mode)}
                      className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        style === mode
                          ? isLight
                            ? 'bg-[#1d1a16] text-[#f4f0e7]'
                            : 'bg-[#f2ede4] text-[#0c0b0e]'
                          : `${mutedText} ${hoverStrongText}`
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tempo slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className={mutedText}>Melody Tempo</span>
                  <span className={`font-mono tabular-nums ${strongText}`}>{bpm} BPM</span>
                </div>
                <input
                  type="range"
                  min={56}
                  max={144}
                  value={bpm}
                  onChange={(e) => onChangeBpm(Number(e.target.value))}
                  className="glyph-slider"
                  style={
                    {
                      color: isLight ? 'rgba(29,26,22,0.28)' : 'rgba(242,237,228,0.28)',
                      '--slider-thumb': isLight ? '#1d1a16' : '#f2ede4',
                      '--slider-ring': palette.bg,
                    } as React.CSSProperties
                  }
                  aria-label="Melody tempo"
                />
              </div>

              {/* Reverb slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className={mutedText}>Hall Reverb</span>
                  <span className={`font-mono tabular-nums ${strongText}`}>
                    {Math.round(reverb * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(reverb * 100)}
                  onChange={(e) => onChangeReverb(Number(e.target.value) / 100)}
                  className="glyph-slider"
                  style={
                    {
                      color: isLight ? 'rgba(29,26,22,0.28)' : 'rgba(242,237,228,0.28)',
                      '--slider-thumb': isLight ? '#1d1a16' : '#f2ede4',
                      '--slider-ring': palette.bg,
                    } as React.CSSProperties
                  }
                  aria-label="Hall reverb depth"
                />
              </div>

              {/* Seed & quick audio toggles */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`text-xs ${mutedText}`}>Seed</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value)}
                    onBlur={commitSeedInput}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitSeedInput();
                    }}
                    className={`w-16 bg-transparent border-b ${borderClass} font-mono tabular-nums text-xs py-1 ${strongText} focus:outline-none`}
                    aria-label="Flower seed number"
                  />
                  <button
                    onClick={() => {
                      onRandomizeSeed();
                    }}
                    className={`inline-flex items-center gap-1.5 text-xs ${mutedText} ${hoverStrongText} transition-colors cursor-pointer whitespace-nowrap`}
                    title="Generate new flower seed (R)"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>New Seed</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={onToggleHoverPlay}
                    className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      hoverPlay
                        ? isLight
                          ? 'border-[#1d1a16] bg-[#1d1a16] text-[#f4f0e7]'
                          : 'border-[#f2ede4] bg-[#f2ede4] text-[#0c0b0e]'
                        : `${borderClass} ${mutedText} ${hoverStrongText}`
                    }`}
                  >
                    Hover Play
                  </button>
                  <button
                    onClick={onToggleMute}
                    aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                    title={muted ? 'Unmute sound' : 'Mute sound'}
                    className={`p-1.5 rounded-md border ${borderClass} ${mutedText} ${hoverStrongText} transition-colors cursor-pointer`}
                  >
                    {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Specimen Actions Row */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={handleSave}
              className={`inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${borderClass} ${subtleBg} ${strongText}`}
            >
              {savedFeedback ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
              <span>{savedFeedback ? 'Saved' : 'Save Specimen'}</span>
            </button>

            <button
              onClick={handleEnsemble}
              className={`inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${borderClass} ${subtleBg} ${strongText}`}
            >
              {ensembleFeedback ? <Check className="w-3.5 h-3.5" /> : <Layers className="w-3.5 h-3.5" />}
              <span>{ensembleFeedback ? 'Added' : 'Add to Ensemble'}</span>
            </button>

            <button
              onClick={handleExport}
              className={`inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${borderClass} ${mutedText} ${hoverStrongText}`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export PNG</span>
            </button>

            <button
              onClick={handleShare}
              className={`inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${borderClass} ${mutedText} ${hoverStrongText}`}
            >
              {shareFeedback ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
              <span>{shareFeedback ? 'Link Copied' : 'Share Link'}</span>
            </button>
          </div>
        </aside>
      </div>
    </section>
  );
}
