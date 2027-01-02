/**
 * Generative looping atmospheres with gain crossfades.
 * Pause / duck on visibilitychange; clean teardown of nodes and timers.
 */

import { ensureAudioRuntime, unlockAudioRuntime } from './audioRuntime';
import { getAudioMixer } from './audioStore';
import { makeGain, makeNoiseBuffer, playTone, SILENCE } from './dsp';
import type { AmbienceId, AmbiencePhase, AmbienceSnapshot } from './types';

export const DEFAULT_CROSSFADE_MS = 1200;
export const VISIBILITY_DUCK = 0.08;

interface Bed {
  id: AmbienceId;
  gain: GainNode;
  nodes: AudioScheduledSourceNode[];
  extras: AudioNode[];
  timers: ReturnType<typeof setTimeout>[];
  stopped: boolean;
}

type BedFactory = (ctx: AudioContext, dest: AudioNode, noise: AudioBuffer) => Bed;

function startLoopNoise(
  ctx: AudioContext,
  dest: AudioNode,
  noise: AudioBuffer,
  filterType: BiquadFilterType,
  frequency: number,
  q: number,
  peak: number,
): { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const gain = makeGain(ctx, peak);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start();
  return { src, filter, gain };
}

function startDrone(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  peak: number,
  type: OscillatorType = 'sine',
): OscillatorNode {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const gain = makeGain(ctx, peak);
  osc.connect(gain);
  gain.connect(dest);
  osc.start();
  return osc;
}

function scheduleSparse(
  bed: Bed,
  fire: () => void,
  minMs: number,
  maxMs: number,
): void {
  const tick = () => {
    if (bed.stopped) return;
    fire();
    const wait = minMs + Math.random() * (maxMs - minMs);
    bed.timers.push(setTimeout(tick, wait));
  };
  bed.timers.push(setTimeout(tick, minMs + Math.random() * (maxMs - minMs)));
}

function emptyBed(id: AmbienceId, gain: GainNode): Bed {
  return { id, gain, nodes: [], extras: [gain], timers: [], stopped: false };
}

const factories: Record<AmbienceId, BedFactory> = {
  tavern: (ctx, dest, noise) => {
    const gain = makeGain(ctx, 1);
    gain.connect(dest);
    const bed = emptyBed('tavern', gain);
    const rumble = startLoopNoise(ctx, gain, noise, 'lowpass', 280, 0.6, 0.07);
    const crackle = startLoopNoise(ctx, gain, noise, 'bandpass', 2400, 1.2, 0.025);
    const drone = startDrone(ctx, gain, 98, 0.035, 'triangle');
    bed.nodes.push(rumble.src, crackle.src, drone);
    bed.extras.push(rumble.filter, rumble.gain, crackle.filter, crackle.gain);
    scheduleSparse(
      bed,
      () => {
        if (!bed.stopped) {
          playTone(ctx, gain, {
            freq: 180 + Math.random() * 40,
            now: ctx.currentTime,
            duration: 0.08,
            peak: 0.04,
            type: 'triangle',
          });
        }
      },
      700,
      1800,
    );
    return bed;
  },
  town: (ctx, dest, noise) => {
    const gain = makeGain(ctx, 1);
    gain.connect(dest);
    const bed = emptyBed('town', gain);
    const murmur = startLoopNoise(ctx, gain, noise, 'bandpass', 700, 0.5, 0.04);
    const air = startLoopNoise(ctx, gain, noise, 'highpass', 1800, 0.4, 0.012);
    bed.nodes.push(murmur.src, air.src);
    bed.extras.push(murmur.filter, murmur.gain, air.filter, air.gain);
    scheduleSparse(
      bed,
      () => {
        if (!bed.stopped) {
          playTone(ctx, gain, {
            freq: 1800 + Math.random() * 900,
            freqEnd: 1400,
            now: ctx.currentTime,
            duration: 0.09,
            peak: 0.03,
            type: 'sine',
          });
        }
      },
      1600,
      4200,
    );
    return bed;
  },
  forest: (ctx, dest, noise) => {
    const gain = makeGain(ctx, 1);
    gain.connect(dest);
    const bed = emptyBed('forest', gain);
    const wind = startLoopNoise(ctx, gain, noise, 'bandpass', 420, 0.45, 0.055);
    const leaves = startLoopNoise(ctx, gain, noise, 'highpass', 2200, 0.5, 0.018);
    bed.nodes.push(wind.src, leaves.src);
    bed.extras.push(wind.filter, wind.gain, leaves.filter, leaves.gain);
    scheduleSparse(
      bed,
      () => {
        if (!bed.stopped) {
          playTone(ctx, gain, {
            freq: 2100 + Math.random() * 700,
            now: ctx.currentTime,
            duration: 0.07,
            peak: 0.025,
            type: 'sine',
          });
        }
      },
      1400,
      3600,
    );
    return bed;
  },
  dungeon: (ctx, dest, noise) => {
    const gain = makeGain(ctx, 1);
    gain.connect(dest);
    const bed = emptyBed('dungeon', gain);
    const cave = startLoopNoise(ctx, gain, noise, 'lowpass', 180, 0.7, 0.06);
    const drone = startDrone(ctx, gain, 55, 0.05, 'sine');
    const fifth = startDrone(ctx, gain, 82.5, 0.02, 'triangle');
    bed.nodes.push(cave.src, drone, fifth);
    bed.extras.push(cave.filter, cave.gain);
    scheduleSparse(
      bed,
      () => {
        if (!bed.stopped) {
          playTone(ctx, gain, {
            freq: 1400 + Math.random() * 400,
            freqEnd: 900,
            now: ctx.currentTime,
            duration: 0.12,
            peak: 0.035,
            type: 'sine',
          });
        }
      },
      1800,
      4800,
    );
    return bed;
  },
  combat: (ctx, dest, noise) => {
    const gain = makeGain(ctx, 1);
    gain.connect(dest);
    const bed = emptyBed('combat', gain);
    const pulse = startDrone(ctx, gain, 62, 0.06, 'sawtooth');
    const tension = startLoopNoise(ctx, gain, noise, 'bandpass', 240, 0.8, 0.04);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 1.15;
    const lfoGain = makeGain(ctx, 0.03);
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    lfo.start();
    bed.nodes.push(pulse, tension.src, lfo);
    bed.extras.push(tension.filter, tension.gain, lfoGain);
    return bed;
  },
  rain: (ctx, dest, noise) => {
    const gain = makeGain(ctx, 1);
    gain.connect(dest);
    const bed = emptyBed('rain', gain);
    const shower = startLoopNoise(ctx, gain, noise, 'highpass', 900, 0.4, 0.07);
    const body = startLoopNoise(ctx, gain, noise, 'lowpass', 500, 0.5, 0.035);
    bed.nodes.push(shower.src, body.src);
    bed.extras.push(shower.filter, shower.gain, body.filter, body.gain);
    scheduleSparse(
      bed,
      () => {
        if (!bed.stopped) {
          playTone(ctx, gain, {
            freq: 70 + Math.random() * 30,
            freqEnd: 40,
            now: ctx.currentTime,
            duration: 0.55,
            peak: 0.08,
            type: 'sine',
          });
        }
      },
      4000,
      9000,
    );
    return bed;
  },
};

function stopBed(bed: Bed | null): void {
  if (!bed) return;
  bed.stopped = true;
  for (const timer of bed.timers) clearTimeout(timer);
  bed.timers = [];
  for (const node of bed.nodes) {
    try {
      node.stop();
    } catch {
      /* already stopped */
    }
    try {
      node.disconnect();
    } catch {
      /* already disconnected */
    }
  }
  for (const extra of bed.extras) {
    try {
      extra.disconnect();
    } catch {
      /* already disconnected */
    }
  }
}

export class AmbienceEngine {
  private current: Bed | null = null;
  private incoming: Bed | null = null;
  private phase: AmbiencePhase = 'idle';
  private ducked = false;
  private pausedFrom: AmbienceId | null = null;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;
  private noise: AudioBuffer | null = null;
  private noiseCtx: AudioContext | null = null;
  private visibilityHandler: (() => void) | null = null;

  constructor() {
    this.bindVisibility();
  }

  snapshot(): AmbienceSnapshot {
    return {
      phase: this.phase,
      current: this.current?.id ?? this.pausedFrom,
      incoming: this.incoming?.id ?? null,
      ducked: this.ducked,
    };
  }

  start(id: AmbienceId, fadeMs = DEFAULT_CROSSFADE_MS): AmbienceSnapshot {
    return this.crossfadeTo(id, fadeMs);
  }

  crossfadeTo(id: AmbienceId, fadeMs = DEFAULT_CROSSFADE_MS): AmbienceSnapshot {
    if (this.phase === 'torn') return this.snapshot();
    const mixer = getAudioMixer();
    if (mixer.muted || !mixer.available) {
      this.pausedFrom = id;
      this.phase = 'paused';
      return this.snapshot();
    }
    if (this.phase === 'paused') {
      this.pausedFrom = id;
      return this.snapshot();
    }
    if (this.current?.id === id && this.phase === 'playing') return this.snapshot();

    const rt = ensureAudioRuntime();
    if (!rt.ctx || !rt.ambienceBus) {
      this.pausedFrom = id;
      this.phase = 'paused';
      return this.snapshot();
    }
    void unlockAudioRuntime();

    const noise = this.noiseFor(rt.ctx);
    const next = factories[id](rt.ctx, rt.ambienceBus, noise);
    const now = rt.ctx.currentTime;
    const fadeSec = Math.max(0.05, fadeMs / 1000);

    if (!this.current) {
      next.gain.gain.setValueAtTime(SILENCE, now);
      next.gain.gain.linearRampToValueAtTime(1, now + fadeSec);
      this.current = next;
      this.phase = 'playing';
      this.incoming = null;
      return this.snapshot();
    }

    stopBed(this.incoming);
    this.incoming = next;
    this.phase = 'crossfading';
    next.gain.gain.setValueAtTime(SILENCE, now);
    next.gain.gain.linearRampToValueAtTime(1, now + fadeSec);
    this.current.gain.gain.cancelScheduledValues(now);
    this.current.gain.gain.setValueAtTime(this.current.gain.gain.value || 1, now);
    this.current.gain.gain.linearRampToValueAtTime(SILENCE, now + fadeSec);

    if (this.fadeTimer) clearTimeout(this.fadeTimer);
    const outgoing = this.current;
    this.fadeTimer = setTimeout(() => {
      stopBed(outgoing);
      this.current = this.incoming;
      this.incoming = null;
      this.phase = this.current ? 'playing' : 'idle';
      this.fadeTimer = null;
    }, fadeMs);

    return this.snapshot();
  }

  pause(): AmbienceSnapshot {
    if (this.phase === 'torn' || this.phase === 'idle') return this.snapshot();
    this.pausedFrom = this.incoming?.id ?? this.current?.id ?? this.pausedFrom;
    this.duck(true);
    this.phase = 'paused';
    return this.snapshot();
  }

  resume(): AmbienceSnapshot {
    if (this.phase === 'torn') return this.snapshot();
    this.duck(false);
    const id = this.pausedFrom ?? this.current?.id ?? null;
    this.phase = this.current ? 'playing' : 'idle';
    if (id && !this.current) return this.crossfadeTo(id, 400);
    return this.snapshot();
  }

  duck(on: boolean): AmbienceSnapshot {
    this.ducked = on;
    const rt = ensureAudioRuntime();
    if (!rt.ctx || !rt.ambienceBus) return this.snapshot();
    const mixer = getAudioMixer();
    const target = on ? mixer.ambience * VISIBILITY_DUCK : mixer.ambience;
    const now = rt.ctx.currentTime;
    rt.ambienceBus.gain.cancelScheduledValues(now);
    rt.ambienceBus.gain.setTargetAtTime(mixer.muted ? 0 : target, now, 0.05);
    return this.snapshot();
  }

  handleVisibility(hidden: boolean): AmbienceSnapshot {
    if (hidden) return this.pause();
    return this.resume();
  }

  teardown(): AmbienceSnapshot {
    if (this.fadeTimer) clearTimeout(this.fadeTimer);
    this.fadeTimer = null;
    stopBed(this.incoming);
    stopBed(this.current);
    this.incoming = null;
    this.current = null;
    this.pausedFrom = null;
    this.phase = 'torn';
    this.ducked = false;
    this.unbindVisibility();
    this.noise = null;
    this.noiseCtx = null;
    return this.snapshot();
  }

  private noiseFor(ctx: AudioContext): AudioBuffer {
    if (this.noise && this.noiseCtx === ctx) return this.noise;
    this.noise = makeNoiseBuffer(ctx, 2.2);
    this.noiseCtx = ctx;
    return this.noise;
  }

  private bindVisibility(): void {
    if (typeof document === 'undefined') return;
    this.visibilityHandler = () => {
      this.handleVisibility(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  private unbindVisibility(): void {
    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    this.visibilityHandler = null;
  }
}

let singleton: AmbienceEngine | null = null;

export function getAmbienceEngine(): AmbienceEngine {
  if (!singleton) singleton = new AmbienceEngine();
  return singleton;
}

export function resetAmbienceEngineForTests(): void {
  singleton?.teardown();
  singleton = null;
}
