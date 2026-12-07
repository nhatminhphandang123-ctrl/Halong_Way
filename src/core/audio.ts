import type { SafeStorage } from './storage';
import type { SfxName } from './types';

type ZzfxParams = readonly (number | undefined)[];

// Procedural ZzFX presets (MIT License — adapted from Frank Force's ZzFX micro-synth).
const SFX_PRESETS: Record<SfxName, ZzfxParams> = {
  start: [0.9, , 523.25, 0.01, 0.08, 0.18, 1, 1.4, , , 160, 0.05],
  dice: [0.7, 0.05, 360, 0.01, 0.04, 0.09, 1, 1.3, 6, , 120, 0.03],
  move: [0.65, 0.05, 440, 0.01, 0.05, 0.12, 0, 1.1, 4],
  catch: [0.85, 0.03, 587, 0.01, 0.06, 0.16, 1, 1.4, , , 180, 0.05],
  rare: [0.95, 0.02, 659, 0.01, 0.08, 0.24, 1, 1.6, , , 320, 0.06, 0.08],
  trash: [0.85, 0.05, 190, 0.01, 0.08, 0.2, 4, 2.0, -7, , , , , 0.5],
  trade: [0.8, 0.02, 740, 0.01, 0.05, 0.14, 1, 1.5, , , 220, 0.04],
  cook: [0.95, 0.02, 523, 0.01, 0.08, 0.25, 1, 1.6, , , 260, 0.06, 0.07],
  gameover: [1.0, 0.01, 523, 0.02, 0.14, 0.4, 1, 1.5, , , 261, 0.09, 0.12],
  pause: [0.6, , 440, 0.01, 0.03, 0.08, 0, 1.0],
};

const MUTE_KEY = 'halong_cuisine_muted';

/**
 * Zero-asset procedural WebAudio sound synthesizer with iOS Safari unlock and visibility resume.
 */
export class AudioEngine {
  private readonly storage: SafeStorage;
  private ctx: AudioContext | null = null;
  private muted: boolean;
  private unlocked = false;

  private readonly handleUnlock = (): void => {
    this.unlock();
  };

  private readonly handleVisibility = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.resumeIfNeeded();
    }
  };

  constructor(storage: SafeStorage) {
    this.storage = storage;
    this.muted = storage.getItem(MUTE_KEY) === '1';

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      window.addEventListener('pointerdown', this.handleUnlock, { passive: true });
      window.addEventListener('touchend', this.handleUnlock, { passive: true });
      window.addEventListener('click', this.handleUnlock, { passive: true });
      window.addEventListener('keydown', this.handleUnlock, { passive: true });
      document.addEventListener('visibilitychange', this.handleVisibility);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    this.storage.setItem(MUTE_KEY, next ? '1' : '0');
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
  }

  private resumeIfNeeded(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  play(name: SfxName): void {
    if (this.muted) return;
    if (!this.unlocked) {
      this.unlock();
    }
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx
        .resume()
        .then(() => {
          if (this.ctx && this.ctx.state === 'running' && !this.muted) {
            this.playZzfx(SFX_PRESETS[name]);
          }
        })
        .catch(() => {});
      return;
    }
    if (this.ctx.state !== 'running') return;
    this.playZzfx(SFX_PRESETS[name]);
  }

  private playZzfx(params: ZzfxParams): void {
    if (!this.ctx) return;
    const [
      volume = 1,
      randomness = 0.05,
      frequency = 220,
      attack = 0,
      sustain = 0,
      release = 0.1,
      shape = 0,
      shapeCurve = 1,
      slide = 0,
      deltaSlide = 0,
      pitchJump = 0,
      pitchJumpTime = 0,
      repeatTime = 0,
      noise = 0,
    ] = params;

    const sampleRate = this.ctx.sampleRate || 44100;
    const pi2 = Math.PI * 2;
    let startSlide = (slide * 500 * pi2) / sampleRate / sampleRate;
    const startFrequency =
      (frequency * (1 + randomness * 2 * Math.random() - randomness) * pi2) / sampleRate;

    const attackSamples = Math.max(1, (attack * sampleRate) | 0);
    const sustainSamples = (sustain * sampleRate) | 0;
    const releaseSamples = Math.max(1, (release * sampleRate) | 0);
    const length = attackSamples + sustainSamples + releaseSamples;
    if (length <= 0) return;

    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    let tm = 0;
    let j = 1;
    let r = 0;
    let c = 0;
    let s = 0;
    let f = startFrequency;
    const slideAccel = (deltaSlide * 500 * pi2) / sampleRate ** 3;
    const jumpFreq = (pitchJump * pi2) / sampleRate;
    const jumpSamples = (pitchJumpTime * sampleRate) | 0;
    const repeatSamples = (repeatTime * sampleRate) | 0;

    for (let i = 0; i < length; i++) {
      if (repeatSamples && ++r >= repeatSamples) {
        r = 0;
        f = startFrequency;
        j = 1;
        tm = 0;
      }
      if (jumpSamples && ++tm > jumpSamples && j) {
        f += jumpFreq;
        j = 0;
      }
      f += startSlide;
      startSlide += slideAccel;
      c += f * (1 + noise * (Math.random() * 2 - 1));

      if (shape === 0) s = Math.sin(c);
      else if (shape === 1) s = Math.sin(c) > 0 ? 1 : -1;
      else if (shape === 2) s = 1 - ((2 * c) / pi2) % 2;
      else if (shape === 3) s = Math.sin(c * 0.5);
      else s = Math.abs(Math.sin(c)) * 2 - 1;

      s = Math.sign(s) * Math.abs(s) ** shapeCurve;

      let env = 1;
      if (i < attackSamples) env = i / attackSamples;
      else if (i >= attackSamples + sustainSamples) {
        env = 1 - (i - attackSamples - sustainSamples) / releaseSamples;
      }
      data[i] = s * env * volume * 0.22;
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.ctx.destination);
    source.start();
  }

  dispose(): void {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      window.removeEventListener('pointerdown', this.handleUnlock);
      window.removeEventListener('touchend', this.handleUnlock);
      window.removeEventListener('click', this.handleUnlock);
      window.removeEventListener('keydown', this.handleUnlock);
      document.removeEventListener('visibilitychange', this.handleVisibility);
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
