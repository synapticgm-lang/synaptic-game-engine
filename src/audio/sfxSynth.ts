/**
 * Procedural SFX — Web Audio oscillators and noise only.
 * No MP3/WAV, no network, no copyrighted samples.
 */

import { ensureAudioRuntime, unlockAudioRuntime } from './audioRuntime';
import { getAudioMixer } from './audioStore';
import { makeNoiseBuffer, playChord, playNoiseBurst, playTone } from './dsp';
import { SFX_IDS, type SfxId } from './types';

export { SFX_IDS, type SfxId };

export interface PlaySfxResult {
  played: boolean;
  id: SfxId;
  durationMs: number;
}

type Recipe = (ctx: AudioContext, dest: AudioNode, now: number, noise: AudioBuffer) => number;

const recipes: Record<SfxId, Recipe> = {
  'ui.tap': (ctx, dest, now) => {
    playTone(ctx, dest, { freq: 880, now, duration: 0.05, peak: 0.18, type: 'triangle' });
    return 0.06;
  },
  'ui.hover': (ctx, dest, now) => {
    playTone(ctx, dest, { freq: 1320, now, duration: 0.03, peak: 0.07, type: 'sine' });
    return 0.04;
  },
  'ui.confirm': (ctx, dest, now) => {
    playTone(ctx, dest, { freq: 523.25, now, duration: 0.09, peak: 0.16, type: 'triangle' });
    playTone(ctx, dest, { freq: 783.99, now: now + 0.07, duration: 0.12, peak: 0.18, type: 'triangle' });
    return 0.22;
  },
  'ui.cancel': (ctx, dest, now) => {
    playTone(ctx, dest, { freq: 392, now, duration: 0.08, peak: 0.14, type: 'triangle' });
    playTone(ctx, dest, { freq: 261.63, now: now + 0.06, duration: 0.12, peak: 0.12, type: 'triangle' });
    return 0.2;
  },
  'dice.rattle': (ctx, dest, now, noise) => {
    for (let i = 0; i < 7; i += 1) {
      const t = now + i * 0.045 + Math.random() * 0.02;
      playNoiseBurst(ctx, dest, noise, {
        now: t,
        duration: 0.04,
        peak: 0.16,
        filterType: 'bandpass',
        frequency: 1800 + Math.random() * 1400,
        q: 1.4,
      });
      playTone(ctx, dest, {
        freq: 220 + Math.random() * 180,
        now: t,
        duration: 0.035,
        peak: 0.06,
        type: 'square',
      });
    }
    return 0.42;
  },
  'dice.settle': (ctx, dest, now, noise) => {
    playNoiseBurst(ctx, dest, noise, {
      now,
      duration: 0.08,
      peak: 0.2,
      filterType: 'lowpass',
      frequency: 600,
    });
    playTone(ctx, dest, { freq: 140, now, duration: 0.12, peak: 0.18, type: 'sine', freqEnd: 90 });
    playTone(ctx, dest, { freq: 980, now: now + 0.03, duration: 0.05, peak: 0.08, type: 'triangle' });
    return 0.18;
  },
  'combat.hit': (ctx, dest, now, noise) => {
    playNoiseBurst(ctx, dest, noise, {
      now,
      duration: 0.09,
      peak: 0.28,
      filterType: 'lowpass',
      frequency: 900,
    });
    playTone(ctx, dest, { freq: 180, now, duration: 0.11, peak: 0.22, type: 'sine', freqEnd: 70 });
    return 0.14;
  },
  'combat.crit': (ctx, dest, now, noise) => {
    playNoiseBurst(ctx, dest, noise, {
      now,
      duration: 0.12,
      peak: 0.32,
      filterType: 'lowpass',
      frequency: 1400,
    });
    playTone(ctx, dest, { freq: 220, now, duration: 0.16, peak: 0.26, type: 'sawtooth', freqEnd: 80 });
    playTone(ctx, dest, { freq: 1240, now: now + 0.02, duration: 0.18, peak: 0.14, type: 'triangle' });
    playTone(ctx, dest, { freq: 1860, now: now + 0.05, duration: 0.16, peak: 0.1, type: 'sine' });
    return 0.28;
  },
  'combat.guard': (ctx, dest, now, noise) => {
    playNoiseBurst(ctx, dest, noise, {
      now,
      duration: 0.07,
      peak: 0.16,
      filterType: 'highpass',
      frequency: 1800,
    });
    playTone(ctx, dest, { freq: 640, now, duration: 0.18, peak: 0.14, type: 'square' });
    playTone(ctx, dest, { freq: 960, now, duration: 0.16, peak: 0.1, type: 'square', detune: 12 });
    playTone(ctx, dest, { freq: 1480, now: now + 0.01, duration: 0.12, peak: 0.07, type: 'triangle' });
    return 0.22;
  },
  'combat.spell': (ctx, dest, now) => {
    playTone(ctx, dest, {
      freq: 280,
      freqEnd: 920,
      now,
      duration: 0.28,
      peak: 0.16,
      type: 'sine',
    });
    playTone(ctx, dest, {
      freq: 560,
      freqEnd: 1400,
      now: now + 0.04,
      duration: 0.24,
      peak: 0.1,
      type: 'triangle',
    });
    return 0.34;
  },
  'combat.heal': (ctx, dest, now) => {
    playChord(ctx, dest, now, [523.25, 659.25, 783.99], 0.14, 0.42, 'sine');
    return 0.46;
  },
  'combat.defeat': (ctx, dest, now) => {
    playChord(ctx, dest, now, [392, 349.23, 293.66, 246.94], 0.16, 0.7, 'triangle');
    return 0.75;
  },
  'combat.victory': (ctx, dest, now) => {
    playChord(ctx, dest, now, [392, 493.88, 587.33, 783.99], 0.16, 0.72, 'triangle');
    return 0.78;
  },
  'loot.common': (ctx, dest, now) => {
    playTone(ctx, dest, { freq: 880, now, duration: 0.16, peak: 0.14, type: 'sine' });
    return 0.18;
  },
  'loot.uncommon': (ctx, dest, now) => {
    playChord(ctx, dest, now, [784, 988], 0.14, 0.28, 'sine');
    return 0.3;
  },
  'loot.rare': (ctx, dest, now) => {
    playChord(ctx, dest, now, [659.25, 830.61, 987.77], 0.15, 0.4, 'sine');
    return 0.44;
  },
  'loot.epic': (ctx, dest, now) => {
    playChord(ctx, dest, now, [587.33, 739.99, 880, 1174.66], 0.15, 0.55, 'triangle');
    playTone(ctx, dest, { freq: 1760, now: now + 0.2, duration: 0.28, peak: 0.08, type: 'sine' });
    return 0.6;
  },
  'loot.legendary': (ctx, dest, now) => {
    playChord(ctx, dest, now, [523.25, 659.25, 783.99, 1046.5, 1318.5], 0.16, 0.85, 'triangle');
    playTone(ctx, dest, { freq: 2093, now: now + 0.28, duration: 0.4, peak: 0.09, type: 'sine' });
    return 0.95;
  },
  'quest.accepted': (ctx, dest, now) => {
    playTone(ctx, dest, { freq: 440, now, duration: 0.12, peak: 0.14, type: 'triangle' });
    playTone(ctx, dest, { freq: 554.37, now: now + 0.1, duration: 0.16, peak: 0.15, type: 'triangle' });
    return 0.3;
  },
  'quest.ready': (ctx, dest, now) => {
    playTone(ctx, dest, { freq: 987.77, now, duration: 0.1, peak: 0.13, type: 'sine' });
    playTone(ctx, dest, { freq: 1318.5, now: now + 0.12, duration: 0.14, peak: 0.12, type: 'sine' });
    return 0.3;
  },
  'quest.completed': (ctx, dest, now) => {
    playChord(ctx, dest, now, [523.25, 659.25, 783.99, 1046.5], 0.15, 0.55, 'triangle');
    return 0.6;
  },
  'progress.levelUp': (ctx, dest, now) => {
    playChord(ctx, dest, now, [392, 523.25, 659.25, 783.99, 1046.5], 0.16, 0.95, 'triangle');
    playTone(ctx, dest, { freq: 1568, now: now + 0.4, duration: 0.35, peak: 0.1, type: 'sine' });
    return 1.05;
  },
  'system.notice': (ctx, dest, now) => {
    playTone(ctx, dest, { freq: 1046.5, now, duration: 0.07, peak: 0.12, type: 'square' });
    playTone(ctx, dest, { freq: 1568, now: now + 0.08, duration: 0.09, peak: 0.1, type: 'square' });
    return 0.2;
  },
};

let noiseCache: { ctx: AudioContext; buffer: AudioBuffer } | null = null;

function noiseFor(ctx: AudioContext): AudioBuffer {
  if (noiseCache && noiseCache.ctx === ctx) return noiseCache.buffer;
  const buffer = makeNoiseBuffer(ctx, 1.8);
  noiseCache = { ctx, buffer };
  return buffer;
}

export function sfxDurationMs(id: SfxId): number {
  const table: Record<SfxId, number> = {
    'ui.tap': 60,
    'ui.hover': 40,
    'ui.confirm': 220,
    'ui.cancel': 200,
    'dice.rattle': 420,
    'dice.settle': 180,
    'combat.hit': 140,
    'combat.crit': 280,
    'combat.guard': 220,
    'combat.spell': 340,
    'combat.heal': 460,
    'combat.defeat': 750,
    'combat.victory': 780,
    'loot.common': 180,
    'loot.uncommon': 300,
    'loot.rare': 440,
    'loot.epic': 600,
    'loot.legendary': 950,
    'quest.accepted': 300,
    'quest.ready': 300,
    'quest.completed': 600,
    'progress.levelUp': 1050,
    'system.notice': 200,
  };
  return table[id];
}

export function playSfx(id: SfxId): PlaySfxResult {
  const durationMs = sfxDurationMs(id);
  const mixer = getAudioMixer();
  if (mixer.muted || !mixer.available) {
    return { played: false, id, durationMs };
  }
  const rt = ensureAudioRuntime();
  if (!rt.ctx || !rt.sfxBus) {
    return { played: false, id, durationMs };
  }
  void unlockAudioRuntime();
  const recipe = recipes[id];
  recipe(rt.ctx, rt.sfxBus, rt.ctx.currentTime, noiseFor(rt.ctx));
  return { played: true, id, durationMs };
}

export function resetSfxSynthForTests(): void {
  noiseCache = null;
}
