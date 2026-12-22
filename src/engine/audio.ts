import type { VoiceType } from './species';

interface HeldVoice {
  stop: () => void;
}

/**
 * Polyphonic Web Audio botanical synthesizer with procedurally generated
 * convolution hall reverb, gentle stereo delay, and 8 distinct flower voices.
 */
class BotanicalAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private delayL: DelayNode | null = null;
  private delayR: DelayNode | null = null;
  private volume = 0.72;
  private reverbMix = 0.42;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.22;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.muted ? 0 : this.volume;

      const dryGain = ctx.createGain();
      dryGain.gain.value = 1 - this.reverbMix * 0.45;

      const wetGain = ctx.createGain();
      wetGain.gain.value = this.reverbMix;

      const reverbNode = ctx.createConvolver();
      reverbNode.buffer = this.createHallImpulse(ctx, 2.8, 2.4);

      // Subtle stereo echo for crystalline depth
      const delayL = ctx.createDelay(1.0);
      const delayR = ctx.createDelay(1.0);
      delayL.delayTime.value = 0.26;
      delayR.delayTime.value = 0.39;

      const delayFilter = ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 2600;

      const fbL = ctx.createGain();
      const fbR = ctx.createGain();
      fbL.gain.value = 0.22;
      fbR.gain.value = 0.19;

      const panL = ctx.createStereoPanner();
      const panR = ctx.createStereoPanner();
      panL.pan.value = -0.45;
      panR.pan.value = 0.45;

      const delayWet = ctx.createGain();
      delayWet.gain.value = 0.18;

      dryGain.connect(compressor);
      wetGain.connect(reverbNode);
      reverbNode.connect(compressor);

      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(delayFilter);
      delayFilter.connect(delayL);

      delayL.connect(panL);
      delayR.connect(panR);
      panL.connect(delayWet);
      panR.connect(delayWet);
      delayWet.connect(compressor);

      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.compressor = compressor;
      this.masterGain = masterGain;
      this.dryGain = dryGain;
      this.wetGain = wetGain;
      this.reverbNode = reverbNode;
      this.delayL = delayL;
      this.delayR = delayR;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createHallImpulse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const n = i / length;
        const envelope = Math.pow(1 - n, decay) * (1 - Math.exp(-i / (sampleRate * 0.015)));
        data[i] = (Math.random() * 2 - 1) * envelope;
      }
    }
    return impulse;
  }

  unlock(): void {
    this.ensureContext();
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setReverb(mix: number): void {
    this.reverbMix = Math.max(0, Math.min(1, mix));
    if (this.wetGain && this.dryGain && this.ctx) {
      this.wetGain.gain.setTargetAtTime(this.reverbMix, this.ctx.currentTime, 0.03);
      this.dryGain.gain.setTargetAtTime(1 - this.reverbMix * 0.45, this.ctx.currentTime, 0.03);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  /**
   * Triggers a single musical pluck on a flower petal.
   * Returns a handle to gently stop early if holding a note.
   */
  playNote(
    freq: number,
    voice: VoiceType,
    options?: {
      velocity?: number;
      duration?: number;
      pan?: number;
      hold?: boolean;
    }
  ): HeldVoice | null {
    if (this.muted) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.dryGain || !this.wetGain || !this.delayL) return null;

    const now = ctx.currentTime;
    const velocity = Math.max(0.08, Math.min(1, options?.velocity ?? 0.72));
    const hold = options?.hold ?? false;
    const duration = options?.duration ?? this.defaultDuration(voice);
    const pan = Math.max(-0.8, Math.min(0.8, options?.pan ?? 0));

    const out = ctx.createGain();
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;

    out.connect(panner);
    panner.connect(this.dryGain);
    panner.connect(this.wetGain);
    if (this.reverbMix > 0.15) {
      panner.connect(this.delayL);
    }

    const cleanupNodes: AudioNode[] = [out, panner];
    const oscs: OscillatorNode[] = [];
    const peak = velocity * 0.24;

    const registerOsc = (osc: OscillatorNode) => {
      oscs.push(osc);
      osc.start(now);
      if (!hold) {
        osc.stop(now + duration + 0.15);
      }
    };

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    cleanupNodes.push(filter);

    if (voice === 'harp') {
      filter.frequency.setValueAtTime(Math.min(5200, freq * 7.5), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.9), now + duration * 0.85);
      filter.connect(out);

      const o1 = ctx.createOscillator();
      o1.type = 'triangle';
      o1.frequency.setValueAtTime(freq, now);

      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 2, now);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.32, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.5);

      o1.connect(filter);
      o2.connect(g2);
      g2.connect(filter);

      registerOsc(o1);
      registerOsc(o2);
      this.shapeEnvelope(out.gain, now, 0.008, peak, duration, hold);
    } else if (voice === 'celesta') {
      filter.frequency.setValueAtTime(6400, now);
      filter.connect(out);

      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, now);

      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 3, now);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.18, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      const o3 = ctx.createOscillator();
      o3.type = 'sine';
      o3.frequency.setValueAtTime(freq * 4.02, now);
      const g3 = ctx.createGain();
      g3.gain.setValueAtTime(0.09, now);
      g3.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      o1.connect(filter);
      o2.connect(g2);
      g2.connect(filter);
      o3.connect(g3);
      g3.connect(filter);

      registerOsc(o1);
      registerOsc(o2);
      registerOsc(o3);
      this.shapeEnvelope(out.gain, now, 0.006, peak * 0.9, duration, hold);
    } else if (voice === 'chime') {
      filter.frequency.setValueAtTime(7200, now);
      filter.connect(out);

      const carrier = ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(freq, now);

      const mod = ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(freq * 2.756, now);

      const modGain = ctx.createGain();
      modGain.gain.setValueAtTime(freq * 0.48, now);
      modGain.gain.exponentialRampToValueAtTime(1.5, now + duration * 0.45);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(filter);

      registerOsc(carrier);
      registerOsc(mod);
      this.shapeEnvelope(out.gain, now, 0.005, peak * 0.72, duration, hold);
    } else if (voice === 'kalimba') {
      filter.frequency.setValueAtTime(Math.min(4000, freq * 6), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(380, freq * 2), now + 0.4);
      filter.connect(out);

      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq * 1.015, now);
      o1.frequency.exponentialRampToValueAtTime(freq, now + 0.025);

      const o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq * 2.98, now);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.22, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

      o1.connect(filter);
      o2.connect(g2);
      g2.connect(filter);

      registerOsc(o1);
      registerOsc(o2);
      this.shapeEnvelope(out.gain, now, 0.004, peak * 1.05, duration, hold);
    } else if (voice === 'marimba') {
      filter.frequency.setValueAtTime(Math.min(3400, freq * 5.2), now);
      filter.connect(out);

      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, now);

      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 4, now);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.16, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      o1.connect(filter);
      o2.connect(g2);
      g2.connect(filter);

      registerOsc(o1);
      registerOsc(o2);
      this.shapeEnvelope(out.gain, now, 0.005, peak * 1.1, duration, hold);
    } else if (voice === 'flute') {
      filter.frequency.setValueAtTime(Math.min(2800, freq * 3.8), now);
      filter.connect(out);

      const o1 = ctx.createOscillator();
      o1.type = 'triangle';
      o1.frequency.setValueAtTime(freq, now);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 4.9;
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(0, now);
      lfoGain.gain.linearRampToValueAtTime(freq * 0.006, now + 0.28);

      lfo.connect(lfoGain);
      lfoGain.connect(o1.frequency);
      o1.connect(filter);

      registerOsc(o1);
      registerOsc(lfo);
      this.shapeEnvelope(out.gain, now, 0.09, peak * 0.78, duration, hold);
    } else if (voice === 'bell') {
      filter.frequency.setValueAtTime(5600, now);
      filter.connect(out);

      const partials = [1, 2.0, 2.41, 3.0];
      const amps = [0.65, 0.24, 0.16, 0.09];
      partials.forEach((ratio, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * ratio, now);
        const g = ctx.createGain();
        g.gain.setValueAtTime(amps[idx], now);
        g.gain.exponentialRampToValueAtTime(0.001, now + duration / (1 + idx * 0.45));
        osc.connect(g);
        g.connect(filter);
        registerOsc(osc);
      });
      this.shapeEnvelope(out.gain, now, 0.006, peak * 0.8, duration, hold);
    } else {
      // pure glass sine harmonic
      filter.frequency.setValueAtTime(5200, now);
      filter.connect(out);

      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, now);

      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 2.003, now);
      const g2 = ctx.createGain();
      g2.gain.value = 0.14;

      o1.connect(filter);
      o2.connect(g2);
      g2.connect(filter);

      registerOsc(o1);
      registerOsc(o2);
      this.shapeEnvelope(out.gain, now, 0.025, peak * 0.85, duration, hold);
    }

    if (!hold) {
      window.setTimeout(() => {
        cleanupNodes.forEach((node) => {
          try {
            node.disconnect();
          } catch {
            // ignore already disconnected nodes
          }
        });
      }, (duration + 0.45) * 1000);
      return null;
    }

    let stopped = false;
    return {
      stop: () => {
        if (stopped) return;
        stopped = true;
        const t = ctx.currentTime;
        out.gain.cancelScheduledValues(t);
        out.gain.setTargetAtTime(0.0001, t, 0.14);
        oscs.forEach((o) => {
          try {
            o.stop(t + 0.6);
          } catch {
            // ignore
          }
        });
        window.setTimeout(() => {
          cleanupNodes.forEach((node) => {
            try {
              node.disconnect();
            } catch {
              // ignore
            }
          });
        }, 700);
      },
    };
  }

  private shapeEnvelope(
    param: AudioParam,
    now: number,
    attack: number,
    peak: number,
    duration: number,
    hold: boolean
  ): void {
    param.setValueAtTime(0.0001, now);
    param.linearRampToValueAtTime(peak, now + attack);
    if (hold) {
      param.exponentialRampToValueAtTime(Math.max(0.001, peak * 0.58), now + 0.35);
    } else {
      param.exponentialRampToValueAtTime(0.0001, now + duration);
    }
  }

  private defaultDuration(voice: VoiceType): number {
    switch (voice) {
      case 'harp':
        return 2.4;
      case 'celesta':
        return 2.6;
      case 'chime':
        return 3.1;
      case 'kalimba':
        return 1.3;
      case 'marimba':
        return 0.95;
      case 'flute':
        return 2.2;
      case 'bell':
        return 2.9;
      case 'sine':
        return 2.8;
    }
  }
}

export const audioEngine = new BotanicalAudioEngine();
