import { SeededRNG } from './rng';
import type { ScaleId } from './species';

export const SCALES: Record<ScaleId, readonly number[]> = {
  lydian: [0, 2, 4, 6, 7, 9, 11, 12],
  hirajoshi: [0, 2, 3, 7, 8, 12, 14, 15],
  pentatonicMajor: [0, 2, 4, 7, 9, 12, 14, 16],
  dorian: [0, 2, 3, 5, 7, 9, 10, 12],
  mixolydian: [0, 2, 4, 5, 7, 9, 10, 12],
  pentatonicMinor: [0, 3, 5, 7, 10, 12, 15, 17],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11, 12],
  wholeTone: [0, 2, 4, 6, 8, 10, 12, 14],
};

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteName(midi: number): string {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

export interface ScaleNote {
  index: number;
  midi: number;
  freq: number;
  name: string;
}

export function buildScaleNotes(rootMidi: number, scaleId: ScaleId, count = 8): ScaleNote[] {
  const intervals = SCALES[scaleId];
  const notes: ScaleNote[] = [];
  for (let i = 0; i < count; i++) {
    const octaveOffset = Math.floor(i / intervals.length) * 12;
    const degree = intervals[i % intervals.length];
    const midi = rootMidi + degree + octaveOffset;
    notes.push({
      index: i,
      midi,
      freq: midiToFreq(midi),
      name: midiToNoteName(midi),
    });
  }
  return notes;
}

export interface MelodyStep {
  step: number;
  noteIndex: number | null; // null = rest
  durationSteps: number;
  velocity: number;
  petalSeedOffset: number;
}

/**
 * Generates a lyrical, deterministic 16-step repeating melody phrase
 * unique to the given flower species + seed.
 */
export function composeSeedMelody(seed: number, noteCount = 8, phraseLength = 16): MelodyStep[] {
  const rng = new SeededRNG(seed * 7919 + 131);
  const steps: MelodyStep[] = [];

  // Choose a melodic contour motif (4 notes)
  const rootChoices = [0, 0, 2, 4];
  let current = rng.pick(rootChoices);
  const motif: number[] = [current];
  for (let i = 1; i < 4; i++) {
    const jump = rng.pick([-2, -1, 1, 2, 3, -3]);
    current = Math.max(0, Math.min(noteCount - 1, current + jump));
    motif.push(current);
  }

  for (let s = 0; s < phraseLength; s++) {
    const isDownbeat = s % 4 === 0;
    const isOffbeat = s % 2 === 1;
    const playProb = isDownbeat ? 0.92 : isOffbeat ? 0.42 : 0.72;

    if (!rng.chance(playProb)) {
      steps.push({
        step: s,
        noteIndex: null,
        durationSteps: 1,
        velocity: 0,
        petalSeedOffset: s,
      });
      continue;
    }

    let noteIndex: number;
    if (s < 4) {
      noteIndex = motif[s % motif.length];
    } else if (s >= 8 && s < 12) {
      // Echo motif shifted by 1–2 scale degrees
      const shift = rng.pick([0, 1, 2, -1]);
      noteIndex = Math.max(0, Math.min(noteCount - 1, motif[(s - 8) % motif.length] + shift));
    } else if (isDownbeat) {
      noteIndex = rng.pick([0, 2, 4, 5]);
    } else {
      const lastNote = [...steps].reverse().find((st) => st.noteIndex !== null)?.noteIndex ?? 0;
      const move = rng.pick([-2, -1, 1, 2, 0]);
      noteIndex = Math.max(0, Math.min(noteCount - 1, lastNote + move));
    }

    const durationSteps = isDownbeat && rng.chance(0.55) ? 2.6 : rng.chance(0.35) ? 2 : 1.25;
    const velocity = isDownbeat ? rng.range(0.76, 0.92) : rng.range(0.45, 0.72);

    steps.push({
      step: s,
      noteIndex,
      durationSteps,
      velocity,
      petalSeedOffset: rng.int(0, 31),
    });
  }

  return steps;
}
