import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setAudioBackendForTests } from '../../audio/audioContext';
import {
  AUDIO_STORAGE_KEY,
  defaultState,
  effectiveGains,
  getAudioMixer,
  hydrateAudioStore,
  resetAudioStoreForTests,
  setAmbienceVolume,
  setMasterVolume,
  setMuted,
  setSfxVolume,
  toggleMuted,
} from '../../audio/audioStore';
import { MockAudioContext, installMemoryStorage } from './webAudioMock';

describe('audioStore mixer persistence', () => {
  beforeEach(() => {
    installMemoryStorage();
    setAudioBackendForTests({ AudioContext: MockAudioContext as unknown as typeof AudioContext });
    resetAudioStoreForTests();
  });

  afterEach(() => {
    setAudioBackendForTests(null);
    resetAudioStoreForTests();
  });

  it('defaults to gentle unmuted volumes when AudioContext exists', () => {
    const mixer = hydrateAudioStore();
    expect(mixer.available).toBe(true);
    expect(mixer.muted).toBe(false);
    expect(mixer.master).toBeGreaterThan(0.3);
    expect(mixer.master).toBeLessThan(0.8);
    expect(mixer.sfx).toBeGreaterThan(mixer.ambience);
  });

  it('starts muted when AudioContext is unavailable', () => {
    setAudioBackendForTests({ AudioContext: null });
    resetAudioStoreForTests();
    const mixer = hydrateAudioStore();
    expect(mixer.available).toBe(false);
    expect(mixer.muted).toBe(true);
    expect(effectiveGains(mixer)).toEqual({ master: 0, sfx: 0, ambience: 0 });
  });

  it('persists master, sfx, ambience and mute to localStorage', () => {
    hydrateAudioStore();
    setMasterVolume(0.4);
    setSfxVolume(0.8);
    setAmbienceVolume(0.2);
    setMuted(true);
    const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw as string) as Record<string, unknown>;
    expect(parsed.master).toBe(0.4);
    expect(parsed.sfx).toBe(0.8);
    expect(parsed.ambience).toBe(0.2);
    expect(parsed.muted).toBe(true);
  });

  it('reloads persisted mixer values', () => {
    localStorage.setItem(
      AUDIO_STORAGE_KEY,
      JSON.stringify({ master: 0.3, sfx: 0.5, ambience: 0.1, muted: false }),
    );
    resetAudioStoreForTests();
    const mixer = hydrateAudioStore();
    expect(mixer.master).toBe(0.3);
    expect(mixer.sfx).toBe(0.5);
    expect(mixer.ambience).toBe(0.1);
    expect(mixer.muted).toBe(false);
  });

  it('clamps volumes to 0..1 and ignores corrupt JSON', () => {
    hydrateAudioStore();
    setMasterVolume(4);
    setSfxVolume(-2);
    expect(getAudioMixer().master).toBe(1);
    expect(getAudioMixer().sfx).toBe(0);
    localStorage.setItem(AUDIO_STORAGE_KEY, '{not json');
    resetAudioStoreForTests();
    const mixer = hydrateAudioStore();
    expect(mixer.master).toBe(defaultState(true).master);
  });

  it('toggleMuted flips mute and zeros effective gains', () => {
    hydrateAudioStore();
    expect(getAudioMixer().muted).toBe(false);
    toggleMuted();
    expect(getAudioMixer().muted).toBe(true);
    expect(effectiveGains().master).toBe(0);
    toggleMuted();
    expect(getAudioMixer().muted).toBe(false);
    expect(effectiveGains().sfx).toBeGreaterThan(0);
  });
});
