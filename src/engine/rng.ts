/**
 * Deterministic PRNG and hashing utilities so each flower seed reproduces
 * the exact same botanical morphology, glyph field, and composed melody.
 */

export function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class SeededRNG {
  private state: number;

  constructor(seed: number | string) {
    this.state = typeof seed === 'string' ? hashString(seed) : (seed >>> 0) || 1;
  }

  /** Returns a float in [0, 1) */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Float in [min, max) */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Integer in [min, max] inclusive */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  /** Choose random element from array */
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }

  /** Returns true with given probability */
  chance(probability: number): boolean {
    return this.next() < probability;
  }

  /** Slight symmetric jitter around 0 */
  jitter(amount: number): number {
    return (this.next() * 2 - 1) * amount;
  }
}

export function randomSeed(): number {
  return Math.floor(1000 + Math.random() * 8999);
}

export function formatSeed(seed: number): string {
  return `#${String(Math.abs(Math.floor(seed)) % 10000).padStart(4, '0')}`;
}
