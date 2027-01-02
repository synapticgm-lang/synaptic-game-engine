import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AudioControls } from '../../audio/AudioControls';
import {
  createAudioContext,
  isAudioAvailable,
  setAudioBackendForTests,
  unlockAudioOnFirstGesture,
} from '../../audio/audioContext';
import { AmbienceEngine } from '../../audio/ambienceEngine';
import { resetAudioRuntimeForTests } from '../../audio/audioRuntime';
import { hydrateAudioStore, resetAudioStoreForTests } from '../../audio/audioStore';
import { dispatchGameAudio } from '../../audio/index';
import { playSfx, resetSfxSynthForTests } from '../../audio/sfxSynth';
import { installMemoryStorage } from './webAudioMock';

describe('headless / missing AudioContext safety', () => {
  beforeEach(() => {
    installMemoryStorage();
    setAudioBackendForTests({ AudioContext: null });
    resetAudioStoreForTests();
    resetAudioRuntimeForTests();
    resetSfxSynthForTests();
    hydrateAudioStore();
  });

  afterEach(() => {
    resetSfxSynthForTests();
    resetAudioRuntimeForTests();
    resetAudioStoreForTests();
    setAudioBackendForTests(null);
  });

  it('reports audio unavailable and createAudioContext returns null', () => {
    expect(isAudioAvailable()).toBe(false);
    expect(createAudioContext()).toBeNull();
  });

  it('playSfx and ambience never throw without AudioContext', () => {
    expect(() => playSfx('ui.tap')).not.toThrow();
    expect(playSfx('loot.legendary').played).toBe(false);
    const engine = new AmbienceEngine();
    expect(() => engine.start('tavern')).not.toThrow();
    expect(engine.snapshot().phase).toBe('paused');
    engine.teardown();
  });

  it('dispatchGameAudio is a no-op plan player in headless mode', () => {
    const plan = dispatchGameAudio({ type: 'combat', outcome: 'hit' });
    expect(plan.sfx).toEqual(['combat.hit']);
    expect(plan.ambience).toBe('combat');
  });

  it('unlock helper is safe with no window', () => {
    const dispose = unlockAudioOnFirstGesture(() => undefined, null);
    expect(() => dispose()).not.toThrow();
  });

  it('AudioControls renders UK labels and a mute toggle', () => {
    const html = renderToStaticMarkup(createElement(AudioControls));
    expect(html).toContain('Sound');
    expect(html).toContain('Master');
    expect(html).toContain('Sound effects');
    expect(html).toContain('Ambience');
    expect(html).toMatch(/Unmute|Mute/);
    expect(html).toContain('Sound is unavailable in this browser.');
    expect(html).not.toMatch(/Ambiance/);
  });
});
