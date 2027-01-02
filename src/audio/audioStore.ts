/**
 * Mixer state: master / SFX / ambience volumes + mute.
 * Persisted to localStorage. Headless without AudioContext starts muted.
 */

import { isAudioAvailable } from './audioContext';
import { clamp01 } from './dsp';
import type { AudioMixerState } from './types';

export const AUDIO_STORAGE_KEY = 'sgm-audio-mixer';

export const DEFAULT_MASTER = 0.55;
export const DEFAULT_SFX = 0.65;
export const DEFAULT_AMBIENCE = 0.35;

type Listener = () => void;

const listeners = new Set<Listener>();

let state: AudioMixerState = defaultState();
let hydrated = false;

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function defaultState(available = isAudioAvailable()): AudioMixerState {
  return {
    master: DEFAULT_MASTER,
    sfx: DEFAULT_SFX,
    ambience: DEFAULT_AMBIENCE,
    muted: !available,
    available,
  };
}

function sanitise(raw: Partial<AudioMixerState> | null, available: boolean): AudioMixerState {
  const base = defaultState(available);
  if (!raw || typeof raw !== 'object') return base;
  return {
    master: clamp01(typeof raw.master === 'number' ? raw.master : base.master),
    sfx: clamp01(typeof raw.sfx === 'number' ? raw.sfx : base.sfx),
    ambience: clamp01(typeof raw.ambience === 'number' ? raw.ambience : base.ambience),
    muted: typeof raw.muted === 'boolean' ? raw.muted : base.muted,
    available,
  };
}

function persist(next: AudioMixerState): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(
      AUDIO_STORAGE_KEY,
      JSON.stringify({
        master: next.master,
        sfx: next.sfx,
        ambience: next.ambience,
        muted: next.muted,
      }),
    );
  } catch {
    /* quota / private mode */
  }
}

function emit(): void {
  for (const listener of listeners) listener();
}

export function hydrateAudioStore(): AudioMixerState {
  const available = isAudioAvailable();
  const store = storage();
  if (!store) {
    state = defaultState(available);
    hydrated = true;
    return state;
  }
  try {
    const raw = store.getItem(AUDIO_STORAGE_KEY);
    if (!raw) {
      state = defaultState(available);
    } else {
      state = sanitise(JSON.parse(raw) as Partial<AudioMixerState>, available);
    }
  } catch {
    state = defaultState(available);
  }
  hydrated = true;
  return state;
}

function ensureHydrated(): void {
  if (!hydrated) hydrateAudioStore();
}

export function getAudioMixer(): AudioMixerState {
  ensureHydrated();
  return state;
}

export function subscribeAudioStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function commit(patch: Partial<AudioMixerState>): AudioMixerState {
  ensureHydrated();
  const available = isAudioAvailable();
  state = sanitise({ ...state, ...patch, available }, available);
  persist(state);
  emit();
  return state;
}

export function setMasterVolume(value: number): AudioMixerState {
  return commit({ master: value });
}

export function setSfxVolume(value: number): AudioMixerState {
  return commit({ sfx: value });
}

export function setAmbienceVolume(value: number): AudioMixerState {
  return commit({ ambience: value });
}

export function setMuted(muted: boolean): AudioMixerState {
  return commit({ muted });
}

export function toggleMuted(): AudioMixerState {
  ensureHydrated();
  return commit({ muted: !state.muted });
}

/** Effective linear gains after mute. */
export function effectiveGains(mixer = getAudioMixer()): {
  master: number;
  sfx: number;
  ambience: number;
} {
  if (mixer.muted || !mixer.available) {
    return { master: 0, sfx: 0, ambience: 0 };
  }
  return {
    master: mixer.master,
    sfx: mixer.sfx,
    ambience: mixer.ambience,
  };
}

export function resetAudioStoreForTests(): void {
  hydrated = false;
  state = defaultState();
  listeners.clear();
}
