import { PALETTES, SPECIES_LIST, type PaletteId } from '../engine/species';

interface AboutViewProps {
  activePaletteId: PaletteId;
  onStartInstrument: () => void;
}

export function AboutView({ activePaletteId, onStartInstrument }: AboutViewProps) {
  const palette = PALETTES[activePaletteId];
  const isLight = palette.mode === 'light';
  const borderClass = isLight ? 'border-[#1d1a16]/12' : 'border-[#f2ede4]/10';
  const mutedText = isLight ? 'text-[#665e54]' : 'text-[#a39b91]';
  const strongText = isLight ? 'text-[#1d1a16]' : 'text-[#f2ede4]';

  return (
    <section className="max-w-3xl mx-auto px-6 lg:px-10 py-12 lg:py-16">
      <p className={`text-xs tracking-wide ${mutedText} mb-3`}>
        Archive Notes · Generative Botany & Sound
      </p>
      <h1
        className={`font-serif text-4xl lg:text-5xl font-medium tracking-tight leading-[1.1] ${strongText}`}
        style={{ textWrap: 'balance' }}
      >
        Flowers written in light, geometry, and sound.
      </h1>

      <div className={`mt-8 pt-8 border-t ${borderClass} space-y-6 text-[15px] leading-[1.78] ${mutedText}`}>
        <p className={`first-letter:text-5xl first-letter:font-serif first-letter:float-left first-letter:mr-3 first-letter:leading-[0.85] ${strongText}`}>
          Glyphora explores what happens when botanical morphology becomes a playable musical instrument. Every specimen is drawn entirely in code using deterministic random seeds—combining golden-angle phyllotaxis spirals, cupped petal contours, delicate typographic glyphs, and spring-animated stems.
        </p>

        <p>
          Each color palette is paired directly with a musical mode—D Lydian for velvet roses, A Hirajoshi for moonlight jade lotuses, C Dorian for twilight passion flowers, and G Mixolydian for sunlit ochre sunflowers. Switching palettes reshapes both the atmosphere and the harmonic vocabulary.
        </p>

        <p>
          No samples or pre-recorded loops are used. When you pluck a petal, drag across a crown of filaments, or start a flower&apos;s seed melody, notes are synthesized live through the Web Audio API with a procedurally generated hall reverb and subtle stereo delay.
        </p>
      </div>

      {/* Controls reference */}
      <div className={`mt-12 pt-8 border-t ${borderClass}`}>
        <h2 className={`font-serif text-2xl font-medium ${strongText} mb-4`}>Playing Controls</h2>
        <dl className={`divide-y ${borderClass} border-y text-sm`}>
          <div className="py-3 flex justify-between gap-6">
            <dt className={mutedText}>Pluck a petal</dt>
            <dd className={strongText}>Click or tap any bloom petal</dd>
          </div>
          <div className="py-3 flex justify-between gap-6">
            <dt className={mutedText}>Sustain a note</dt>
            <dd className={strongText}>Press and hold directly on a petal</dd>
          </div>
          <div className="py-3 flex justify-between gap-6">
            <dt className={mutedText}>Glide arpeggios</dt>
            <dd className={strongText}>Drag across petals or enable Hover Play</dd>
          </div>
          <div className="py-3 flex justify-between gap-6">
            <dt className={mutedText}>Keyboard play</dt>
            <dd className={`font-mono text-xs ${strongText}`}>A S D F G H J K · Space (Play) · R (Seed)</dd>
          </div>
        </dl>
      </div>

      {/* Species index table */}
      <div className={`mt-12 pt-8 border-t ${borderClass}`}>
        <h2 className={`font-serif text-2xl font-medium ${strongText} mb-4`}>Specimen Index</h2>
        <div className={`divide-y ${borderClass} border-y text-sm`}>
          {SPECIES_LIST.map((sp) => (
            <div key={sp.id} className="py-3 grid grid-cols-12 gap-3 items-baseline">
              <span className={`col-span-2 sm:col-span-1 font-mono tabular-nums text-xs ${mutedText}`}>
                {sp.index}
              </span>
              <span className={`col-span-6 sm:col-span-4 font-serif text-lg ${strongText}`}>
                {sp.name}
              </span>
              <span className={`hidden sm:block sm:col-span-4 font-serif italic text-xs ${mutedText}`}>
                {sp.latin}
              </span>
              <span className={`col-span-4 sm:col-span-3 text-right text-xs ${mutedText}`}>
                {sp.voiceLabel}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-10">
        <button
          onClick={onStartInstrument}
          className={`px-6 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            isLight
              ? 'bg-[#1d1a16] text-[#f4f0e7] hover:bg-[#332e27]'
              : 'bg-[#f2ede4] text-[#0c0b0e] hover:bg-white'
          }`}
        >
          Return to Instrument
        </button>
      </div>
    </section>
  );
}
