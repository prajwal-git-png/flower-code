import { useEffect, useState } from 'react';
import { Layers, Play, Trash2, X } from 'lucide-react';
import { FlowerThumbnail } from './FlowerThumbnail';
import { audioEngine } from '../engine/audio';
import { buildScaleNotes } from '../engine/music';
import { formatSeed } from '../engine/rng';
import {
  PALETTES,
  SPECIES,
  SPECIES_LIST,
  type PaletteId,
  type RenderStyle,
  type SpeciesId,
} from '../engine/species';
import type { SavedSpecimen } from '../types/specimen';

interface CollectionViewProps {
  activePaletteId: PaletteId;
  style: RenderStyle;
  savedSpecimens: SavedSpecimen[];
  onOpenSpecimen: (species: SpeciesId, palette: PaletteId, seed: number, style?: RenderStyle) => void;
  onAddToEnsemble: (species: SpeciesId, palette: PaletteId, seed: number) => void;
  onDeleteSaved: (id: string) => void;
}

interface InspectTarget {
  species: SpeciesId;
  palette: PaletteId;
  seed: number;
  style: RenderStyle;
  savedId?: string;
  label?: string;
}

export function CollectionView({
  activePaletteId,
  style,
  savedSpecimens,
  onOpenSpecimen,
  onAddToEnsemble,
  onDeleteSaved,
}: CollectionViewProps) {
  const [filter, setFilter] = useState<'all' | 'saved'>('all');
  const [inspecting, setInspecting] = useState<InspectTarget | null>(null);

  const palette = PALETTES[activePaletteId];
  const isLight = palette.mode === 'light';
  const borderClass = isLight ? 'border-[#1d1a16]/12' : 'border-[#f2ede4]/10';
  const mutedText = isLight ? 'text-[#665e54]' : 'text-[#a39b91]';
  const strongText = isLight ? 'text-[#1d1a16]' : 'text-[#f2ede4]';
  const hoverStrongText = isLight ? 'hover:text-[#1d1a16]' : 'hover:text-[#f2ede4]';
  const subtleBg = isLight ? 'bg-[#1d1a16]/[0.04]' : 'bg-[#f2ede4]/[0.04]';

  useEffect(() => {
    if (!inspecting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspecting(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspecting]);

  const previewChord = (spId: SpeciesId, palId: PaletteId) => {
    audioEngine.unlock();
    const sp = SPECIES[spId];
    const pal = PALETTES[palId];
    const notes = buildScaleNotes(pal.rootMidi, pal.scaleId, sp.noteCount);
    [0, 2, 4].forEach((idx, i) => {
      const n = notes[idx];
      if (!n) return;
      window.setTimeout(() => {
        audioEngine.playNote(n.freq, sp.voice, { velocity: 0.36 });
      }, i * 85);
    });
  };

  return (
    <section className="max-w-[1380px] mx-auto px-6 lg:px-10 py-8 lg:py-12">
      {/* Header & Filter */}
      <div className={`flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b ${borderClass}`}>
        <div className="max-w-2xl">
          <p className={`text-xs tracking-wide ${mutedText} mb-2`}>
            Curated Archive · 8 Species · {savedSpecimens.length} Saved
          </p>
          <h1
            className={`font-serif text-4xl lg:text-5xl font-medium tracking-tight leading-[1.08] ${strongText}`}
            style={{ textWrap: 'balance' }}
          >
            Botanical Collection
          </h1>
          <p className={`mt-3 text-sm lg:text-[15px] leading-relaxed ${mutedText}`}>
            Each species pairs a distinct mathematical morphology with its own musical voice. Inspect any specimen to hear its scale, open it on the main stage, or layer it into an ensemble.
          </p>
        </div>

        <div className={`flex items-center p-1 rounded-lg ${subtleBg} shrink-0 self-start md:self-auto`}>
          <button
            onClick={() => setFilter('all')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === 'all'
                ? isLight
                  ? 'bg-[#1d1a16] text-[#f4f0e7]'
                  : 'bg-[#f2ede4] text-[#0c0b0e]'
                : `${mutedText} ${hoverStrongText}`
            }`}
          >
            Species Catalog ({SPECIES_LIST.length})
          </button>
          <button
            onClick={() => setFilter('saved')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === 'saved'
                ? isLight
                  ? 'bg-[#1d1a16] text-[#f4f0e7]'
                  : 'bg-[#f2ede4] text-[#0c0b0e]'
                : `${mutedText} ${hoverStrongText}`
            }`}
          >
            Saved Garden ({savedSpecimens.length})
          </button>
        </div>
      </div>

      {/* Catalog Grid */}
      {filter === 'all' ? (
        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-7 gap-y-11">
          {SPECIES_LIST.map((sp) => {
            const pal = PALETTES[sp.defaultPalette];
            return (
              <article key={sp.id} className="group flex flex-col">
                <button
                  onClick={() => {
                    previewChord(sp.id, sp.defaultPalette);
                    setInspecting({
                      species: sp.id,
                      palette: sp.defaultPalette,
                      seed: sp.defaultSeed,
                      style,
                    });
                  }}
                  className={`relative aspect-square w-full overflow-hidden rounded-xl border ${borderClass} transition-transform duration-200 group-hover:-translate-y-1 cursor-pointer`}
                >
                  <FlowerThumbnail
                    species={sp.id}
                    paletteId={sp.defaultPalette}
                    seed={sp.defaultSeed}
                    style={style}
                  />
                </button>

                <div className="mt-3.5 flex items-baseline justify-between gap-2">
                  <button
                    onClick={() =>
                      onOpenSpecimen(sp.id, sp.defaultPalette, sp.defaultSeed, style)
                    }
                    className={`font-serif text-2xl font-medium text-left hover:underline underline-offset-4 cursor-pointer truncate ${strongText}`}
                  >
                    {sp.name}
                  </button>
                  <span className={`font-mono tabular-nums text-xs ${mutedText} shrink-0`}>
                    {sp.index}
                  </span>
                </div>

                <p className={`mt-1 text-xs ${mutedText}`}>
                  <span className="italic font-serif text-[13px]">{sp.latin}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{sp.voiceLabel}</span>
                </p>

                <p className={`mt-0.5 text-xs font-mono tabular-nums ${mutedText} opacity-75`}>
                  {pal.scaleLabel} · {formatSeed(sp.defaultSeed)}
                </p>
              </article>
            );
          })}
        </div>
      ) : savedSpecimens.length === 0 ? (
        <div className={`mt-14 py-16 text-center border-y ${borderClass}`}>
          <p className={`font-serif text-2xl ${strongText}`}>Your saved garden is empty</p>
          <p className={`mt-2 text-sm ${mutedText}`}>
            Open the Instrument stage, discover a seed and palette you love, and click Save Specimen.
          </p>
          <button
            onClick={() => setFilter('all')}
            className={`mt-6 px-5 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
              isLight
                ? 'bg-[#1d1a16] text-[#f4f0e7] hover:bg-[#332e27]'
                : 'bg-[#f2ede4] text-[#0c0b0e] hover:bg-white'
            }`}
          >
            Browse Species Catalog
          </button>
        </div>
      ) : (
        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-7 gap-y-11">
          {savedSpecimens.map((item) => {
            const sp = SPECIES[item.species];
            const pal = PALETTES[item.palette];
            return (
              <article key={item.id} className="group flex flex-col">
                <button
                  onClick={() => {
                    previewChord(item.species, item.palette);
                    setInspecting({
                      species: item.species,
                      palette: item.palette,
                      seed: item.seed,
                      style: item.style,
                      savedId: item.id,
                      label: item.label,
                    });
                  }}
                  className={`relative aspect-square w-full overflow-hidden rounded-xl border ${borderClass} transition-transform duration-200 group-hover:-translate-y-1 cursor-pointer`}
                >
                  <FlowerThumbnail
                    species={item.species}
                    paletteId={item.palette}
                    seed={item.seed}
                    style={item.style}
                  />
                </button>
                <div className="mt-3.5 flex items-baseline justify-between gap-2">
                  <button
                    onClick={() => onOpenSpecimen(item.species, item.palette, item.seed, item.style)}
                    className={`font-serif text-xl font-medium text-left hover:underline underline-offset-4 cursor-pointer truncate ${strongText}`}
                  >
                    {item.label || sp.name}
                  </button>
                  <button
                    onClick={() => onDeleteSaved(item.id)}
                    aria-label={`Remove saved ${sp.name}`}
                    className={`p-1 ${mutedText} ${hoverStrongText} transition-colors cursor-pointer shrink-0`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className={`mt-1 text-xs ${mutedText}`}>
                  {pal.name} · {pal.scaleLabel} · <span className="font-mono tabular-nums">{formatSeed(item.seed)}</span>
                </p>
              </article>
            );
          })}
        </div>
      )}

      {/* Museum Accession Lightbox Modal */}
      {inspecting && (() => {
        const sp = SPECIES[inspecting.species];
        const pal = PALETTES[inspecting.palette];
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8 bg-black/75 backdrop-blur-sm"
            onClick={() => setInspecting(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`${sp.name} specimen details`}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`relative w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 rounded-2xl overflow-hidden border ${
                isLight
                  ? 'bg-[#f4f0e7] border-[#1d1a16]/15 text-[#1d1a16]'
                  : 'bg-[#100f13] border-[#f2ede4]/15 text-[#f2ede4]'
              }`}
            >
              <button
                onClick={() => setInspecting(null)}
                aria-label="Close specimen view"
                className={`absolute top-4 right-4 z-10 p-2 rounded-full transition-colors cursor-pointer ${mutedText} ${hoverStrongText}`}
              >
                <X className="w-5 h-5" />
              </button>

              <div className="aspect-square w-full overflow-hidden">
                <FlowerThumbnail
                  species={inspecting.species}
                  paletteId={inspecting.palette}
                  seed={inspecting.seed}
                  style={inspecting.style}
                />
              </div>

              <div className="p-7 sm:p-9 flex flex-col justify-between gap-6">
                <div>
                  <p className={`font-mono tabular-nums text-xs ${mutedText}`}>
                    ACC. {sp.index} · {formatSeed(inspecting.seed)}
                  </p>
                  <h2 className="mt-1 font-serif text-3xl sm:text-4xl font-medium">
                    {inspecting.label || sp.name}
                  </h2>
                  <p className={`font-serif italic text-base ${mutedText}`}>{sp.latin}</p>
                  <p className={`mt-4 text-sm leading-relaxed ${mutedText}`}>{sp.description}</p>

                  <dl className={`mt-6 divide-y ${borderClass} border-y text-xs`}>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className={mutedText}>Botanical Family</dt>
                      <dd className="font-medium text-right">{sp.family}</dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className={mutedText}>Instrument Voice</dt>
                      <dd className="font-medium text-right">{sp.voiceLabel}</dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className={mutedText}>Palette & Scale</dt>
                      <dd className="font-medium text-right">
                        {pal.name} · {pal.scaleLabel}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className={mutedText}>Structure</dt>
                      <dd className="font-medium text-right max-w-[200px]">{sp.geometryNote}</dd>
                    </div>
                  </dl>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => {
                      onOpenSpecimen(inspecting.species, inspecting.palette, inspecting.seed, inspecting.style);
                      setInspecting(null);
                    }}
                    className={`inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      isLight
                        ? 'bg-[#1d1a16] text-[#f4f0e7] hover:bg-[#332e27]'
                        : 'bg-[#f2ede4] text-[#0c0b0e] hover:bg-white'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Open in Instrument</span>
                  </button>

                  <button
                    onClick={() => {
                      onAddToEnsemble(inspecting.species, inspecting.palette, inspecting.seed);
                      setInspecting(null);
                    }}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border ${borderClass} ${mutedText} ${hoverStrongText} transition-colors cursor-pointer`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Add to Ensemble</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
}
