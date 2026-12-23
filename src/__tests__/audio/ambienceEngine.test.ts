import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AmbienceEngine, resetAmbienceEngineForTests } from '../../audio/ambienceEngine';
import { setAudioBackendForTests } from '../../audio/audioContext';
import { getAudioRuntime, resetAudioRuntimeForTests } from '../../audio/audioRuntime';
import { hydrateAudioStore, resetAudioStoreForTests, setMuted } from '../../audio/audioStore';
import { AMBIENCE_IDS } from '../../audio/types';
import { MockAudioContext, installMemoryStorage, installMockDocument } from './webAudioMock';

describe('ambienceEngine crossfade and visibility', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installMemoryStorage();
    installMockDocument();
    setAudioBackendForTests({ AudioContext: MockAudioContext as unknown as typeof AudioContext });
    resetAudioStoreForTests();
    resetAudioRuntimeForTests();
    resetAmbienceEngineForTests();
    hydrateAudioStore();
  });

  afterEach(() => {
    resetAmbienceEngineForTests();
    resetAudioRuntimeForTests();
    resetAudioStoreForTests();
    setAudioBackendForTests(null);
    vi.useRealTimers();
  });

  it('starts a bed and reports playing', () => {
    const engine = new AmbienceEngine();
    const snap = engine.start('tavern', 200);
    expect(snap.phase).toBe('playing');
    expect(snap.current).toBe('tavern');
    const ctx = getAudioRuntime().ctx as unknown as MockAudioContext;
    expect(ctx.stats.sources + ctx.stats.oscillators).toBeGreaterThan(0);
    engine.teardown();
  });

  it('crossfades from one bed to another', () => {
    const engine = new AmbienceEngine();
    engine.start('town', 100);
    const mid = engine.crossfadeTo('dungeon', 300);
    expect(mid.phase).toBe('crossfading');
    expect(mid.current).toBe('town');
    expect(mid.incoming).toBe('dungeon');
    vi.advanceTimersByTime(300);
    const done = engine.snapshot();
    expect(done.phase).toBe('playing');
    expect(done.current).toBe('dungeon');
    expect(done.incoming).toBeNull();
    engine.teardown();
  });

  it('covers every named atmosphere', () => {
    const engine = new AmbienceEngine();
    for (const id of AMBIENCE_IDS) {
      engine.crossfadeTo(id, 50);
      vi.advanceTimersByTime(50);
      expect(engine.snapshot().current).toBe(id);
    }
    engine.teardown();
  });

  it('pauses and ducks when the tab is hidden, then resumes', () => {
    const engine = new AmbienceEngine();
    engine.start('forest', 80);
    const hidden = engine.handleVisibility(true);
    expect(hidden.phase).toBe('paused');
    expect(hidden.ducked).toBe(true);
    const shown = engine.handleVisibility(false);
    expect(shown.ducked).toBe(false);
    expect(shown.phase === 'playing' || shown.phase === 'crossfading').toBe(true);
    engine.teardown();
  });

  it('does not start beds while muted', () => {
    setMuted(true);
    const engine = new AmbienceEngine();
    const snap = engine.start('rain');
    expect(snap.phase).toBe('paused');
    expect(getAudioRuntime().ctx).toBeNull();
    engine.teardown();
  });

  it('teardown stops nodes and ignores later starts', () => {
    const engine = new AmbienceEngine();
    engine.start('combat', 40);
    const torn = engine.teardown();
    expect(torn.phase).toBe('torn');
    expect(torn.current).toBeNull();
    const after = engine.start('tavern');
    expect(after.phase).toBe('torn');
  });
});
