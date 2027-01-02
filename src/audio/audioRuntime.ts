/**
 * One AudioContext and three bus gains (master → destination, sfx + ambience into master).
 * SFX and ambience share this graph so mute and sliders apply in one place.
 */

import {
  closeAudioContext,
  createAudioContext,
  isAudioAvailable,
  resumeAudioContext,
  suspendAudioContext,
  unlockAudioOnFirstGesture,
} from './audioContext';
import { effectiveGains, getAudioMixer, subscribeAudioStore } from './audioStore';
import { makeGain } from './dsp';

export interface AudioRuntime {
  ctx: AudioContext | null;
  master: GainNode | null;
  sfxBus: GainNode | null;
  ambienceBus: GainNode | null;
  unlocked: boolean;
}

let runtime: AudioRuntime = emptyRuntime();
let storeUnsub: (() => void) | null = null;
let gestureDisposer: (() => void) | null = null;
let visibilityBound = false;

function emptyRuntime(): AudioRuntime {
  return { ctx: null, master: null, sfxBus: null, ambienceBus: null, unlocked: false };
}

function applyMixerToGraph(): void {
  const { master, sfxBus, ambienceBus, ctx } = runtime;
  if (!master || !sfxBus || !ambienceBus || !ctx) return;
  const gains = effectiveGains(getAudioMixer());
  const now = ctx.currentTime;
  master.gain.setTargetAtTime(gains.master, now, 0.03);
  sfxBus.gain.setTargetAtTime(gains.sfx, now, 0.03);
  ambienceBus.gain.setTargetAtTime(gains.ambience, now, 0.03);
}

export function getAudioRuntime(): AudioRuntime {
  return runtime;
}

export function ensureAudioRuntime(): AudioRuntime {
  if (runtime.ctx) {
    applyMixerToGraph();
    return runtime;
  }
  if (!isAudioAvailable()) return runtime;

  const ctx = createAudioContext();
  if (!ctx) return runtime;

  const master = makeGain(ctx, 0);
  const sfxBus = makeGain(ctx, 0);
  const ambienceBus = makeGain(ctx, 0);
  sfxBus.connect(master);
  ambienceBus.connect(master);
  master.connect(ctx.destination);

  runtime = { ctx, master, sfxBus, ambienceBus, unlocked: ctx.state === 'running' };
  applyMixerToGraph();

  if (!storeUnsub) storeUnsub = subscribeAudioStore(() => applyMixerToGraph());
  bindVisibilityPause();
  if (!gestureDisposer) {
    gestureDisposer = unlockAudioOnFirstGesture(() => {
      void unlockAudioRuntime();
    });
  }
  return runtime;
}

export async function unlockAudioRuntime(): Promise<boolean> {
  const rt = ensureAudioRuntime();
  if (!rt.ctx) return false;
  const ok = await resumeAudioContext(rt.ctx);
  runtime = { ...runtime, unlocked: ok };
  applyMixerToGraph();
  return ok;
}

export async function suspendAudioRuntime(): Promise<void> {
  await suspendAudioContext(runtime.ctx);
}

function onVisibility(): void {
  if (typeof document === 'undefined') return;
  if (document.visibilityState === 'hidden') {
    void suspendAudioRuntime();
  } else if (runtime.unlocked) {
    void unlockAudioRuntime();
  }
}

function bindVisibilityPause(): void {
  if (visibilityBound || typeof document === 'undefined') return;
  document.addEventListener('visibilitychange', onVisibility);
  visibilityBound = true;
}

export async function teardownAudioRuntime(): Promise<void> {
  gestureDisposer?.();
  gestureDisposer = null;
  storeUnsub?.();
  storeUnsub = null;
  if (visibilityBound && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibility);
    visibilityBound = false;
  }
  const ctx = runtime.ctx;
  runtime = emptyRuntime();
  await closeAudioContext(ctx);
}

export function resetAudioRuntimeForTests(): void {
  gestureDisposer?.();
  gestureDisposer = null;
  storeUnsub?.();
  storeUnsub = null;
  visibilityBound = false;
  runtime = emptyRuntime();
}
