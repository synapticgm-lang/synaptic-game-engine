import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setAudioBackendForTests } from '../../audio/audioContext';
import { resetAudioRuntimeForTests, getAudioRuntime } from '../../audio/audioRuntime';
import { hydrateAudioStore, resetAudioStoreForTests, setMuted } from '../../audio/audioStore';
import { playSfx, resetSfxSynthForTests, SFX_IDS, sfxDurationMs } from '../../audio/sfxSynth';
import { MockAudioContext, installMemoryStorage } from './webAudioMock';

describe('sfxSynth procedural playback', () => {
  beforeEach(() => {
    installMemoryStorage();
    setAudioBackendForTests({ AudioContext: MockAudioContext as unknown as typeof AudioContext });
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

  it('lists every requested cue id', () => {
    expect(SFX_IDS).toEqual(
      expect.arrayContaining([
        'ui.tap',
        'ui.hover',
        'ui.confirm',
        'ui.cancel',
        'dice.rattle',
        'dice.settle',
        'combat.hit',
        'combat.crit',
        'combat.guard',
        'combat.spell',
        'combat.heal',
        'combat.defeat',
        'combat.victory',
        'loot.common',
        'loot.uncommon',
        'loot.rare',
        'loot.epic',
        'loot.legendary',
        'quest.accepted',
        'quest.ready',
        'quest.completed',
        'progress.levelUp',
        'system.notice',
      ]),
    );
    expect(SFX_IDS).toHaveLength(23);
  });

  it('plays each cue through oscillators or noise without throwing', () => {
    for (const id of SFX_IDS) {
      const result = playSfx(id);
      expect(result.played).toBe(true);
      expect(result.durationMs).toBe(sfxDurationMs(id));
    }
    const ctx = getAudioRuntime().ctx as unknown as MockAudioContext;
    expect(ctx.stats.oscillators).toBeGreaterThan(10);
    expect(ctx.stats.starts).toBeGreaterThan(10);
  });

  it('does not play when muted', () => {
    setMuted(true);
    const before = getAudioRuntime().ctx;
    const result = playSfx('combat.crit');
    expect(result.played).toBe(false);
    expect(before).toBeNull();
  });

  it('tiered loot cues grow longer from Common to Legendary', () => {
    expect(sfxDurationMs('loot.common')).toBeLessThan(sfxDurationMs('loot.uncommon'));
    expect(sfxDurationMs('loot.uncommon')).toBeLessThan(sfxDurationMs('loot.rare'));
    expect(sfxDurationMs('loot.rare')).toBeLessThan(sfxDurationMs('loot.epic'));
    expect(sfxDurationMs('loot.epic')).toBeLessThan(sfxDurationMs('loot.legendary'));
  });
});
