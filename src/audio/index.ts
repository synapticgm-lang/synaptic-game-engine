/**
 * Public drop-in API for the procedural audio engine.
 * Gameplay files are not wired yet — see README.md.
 */

import { getAmbienceEngine } from './ambienceEngine';
import { mapGameEventToCues, type AudioCuePlan, type GameAudioEvent } from './gameEventAudio';
import { playSfx } from './sfxSynth';

export type { AmbienceId, AmbiencePhase, AmbienceSnapshot, AudioMixerState, LootRarity, SfxId } from './types';
export { AMBIENCE_IDS, SFX_IDS, LOOT_RARITIES } from './types';
export {
  createAudioContext,
  isAudioAvailable,
  resumeAudioContext,
  unlockAudioOnFirstGesture,
} from './audioContext';
export {
  AUDIO_STORAGE_KEY,
  effectiveGains,
  getAudioMixer,
  hydrateAudioStore,
  setAmbienceVolume,
  setMasterVolume,
  setMuted,
  setSfxVolume,
  subscribeAudioStore,
  toggleMuted,
} from './audioStore';
export { playSfx, sfxDurationMs } from './sfxSynth';
export { AmbienceEngine, getAmbienceEngine, DEFAULT_CROSSFADE_MS } from './ambienceEngine';
export { mapGameEventToCues, moodToAmbience, rarityToSfx } from './gameEventAudio';
export type { AudioCuePlan, GameAudioEvent } from './gameEventAudio';
export { AudioControls } from './AudioControls';
export { ensureAudioRuntime, teardownAudioRuntime, unlockAudioRuntime } from './audioRuntime';

/** Play mapped SFX and crossfade ambience when the plan names a bed. */
export function dispatchGameAudio(event: GameAudioEvent): AudioCuePlan {
  const plan = mapGameEventToCues(event);
  for (const id of plan.sfx) playSfx(id);
  if (plan.ambience) getAmbienceEngine().crossfadeTo(plan.ambience);
  return plan;
}
