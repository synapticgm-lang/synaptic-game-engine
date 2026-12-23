/**
 * Tiny Web Audio helpers shared by SFX and ambience.
 * No samples, no fetches — oscillators and noise buffers only.
 */

export function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

export function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

/** Exponential ramps cannot reach 0; keep a floor that is silent in practice. */
export const SILENCE = 0.0001;

export function safePeak(peak: number): number {
  return Math.max(SILENCE, peak);
}

export function makeNoiseBuffer(ctx: AudioContext, seconds = 1.6): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export function connect(from: AudioNode, to: AudioNode): void {
  from.connect(to);
}

export function makeGain(ctx: AudioContext, value: number): GainNode {
  const gain = ctx.createGain();
  gain.gain.value = value;
  return gain;
}

export function envelope(
  ctx: AudioContext,
  dest: AudioNode,
  now: number,
  peak: number,
  attack: number,
  hold: number,
  release: number,
): GainNode {
  const gain = ctx.createGain();
  const p = safePeak(peak);
  const a = Math.max(0.004, attack);
  const h = Math.max(0, hold);
  const r = Math.max(0.01, release);
  gain.gain.setValueAtTime(SILENCE, now);
  gain.gain.exponentialRampToValueAtTime(p, now + a);
  gain.gain.setValueAtTime(p, now + a + h);
  gain.gain.exponentialRampToValueAtTime(SILENCE, now + a + h + r);
  gain.connect(dest);
  return gain;
}

export interface ToneOpts {
  type?: OscillatorType;
  freq: number;
  freqEnd?: number;
  now: number;
  duration: number;
  peak: number;
  attack?: number;
  hold?: number;
  release?: number;
  detune?: number;
}

export function playTone(ctx: AudioContext, dest: AudioNode, opts: ToneOpts): OscillatorNode {
  const attack = opts.attack ?? 0.008;
  const release = opts.release ?? Math.max(0.04, opts.duration * 0.55);
  const hold = opts.hold ?? Math.max(0, opts.duration - attack - release);
  const osc = ctx.createOscillator();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.freq, opts.now);
  if (opts.freqEnd != null && opts.freqEnd !== opts.freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), opts.now + opts.duration);
  }
  if (opts.detune) osc.detune.setValueAtTime(opts.detune, opts.now);
  const gain = envelope(ctx, dest, opts.now, opts.peak, attack, hold, release);
  osc.connect(gain);
  osc.start(opts.now);
  osc.stop(opts.now + attack + hold + release + 0.02);
  return osc;
}

export interface NoiseBurstOpts {
  now: number;
  duration: number;
  peak: number;
  filterType?: BiquadFilterType;
  frequency?: number;
  q?: number;
  attack?: number;
}

export function playNoiseBurst(
  ctx: AudioContext,
  dest: AudioNode,
  noise: AudioBuffer,
  opts: NoiseBurstOpts,
): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType ?? 'bandpass';
  filter.frequency.setValueAtTime(opts.frequency ?? 1200, opts.now);
  filter.Q.value = opts.q ?? 0.8;
  const attack = opts.attack ?? 0.004;
  const release = Math.max(0.02, opts.duration - attack);
  const gain = envelope(ctx, dest, opts.now, opts.peak, attack, 0, release);
  src.connect(filter);
  filter.connect(gain);
  src.start(opts.now);
  src.stop(opts.now + opts.duration + 0.02);
  return src;
}

export function playChord(
  ctx: AudioContext,
  dest: AudioNode,
  now: number,
  freqs: number[],
  peak: number,
  duration: number,
  type: OscillatorType = 'sine',
): void {
  const step = duration / Math.max(1, freqs.length);
  freqs.forEach((freq, i) => {
    playTone(ctx, dest, {
      type,
      freq,
      now: now + i * step * 0.55,
      duration: duration - i * step * 0.2,
      peak: peak * (1 - i * 0.06),
    });
  });
}
