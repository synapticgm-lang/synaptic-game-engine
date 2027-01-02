import { describe, expect, it } from 'vitest';
import { mapGameEventToCues, moodToAmbience, rarityToSfx } from '../../audio/gameEventAudio';

describe('gameEventAudio cue mapping', () => {
  it('maps UI, dice, combat, loot, quest, level-up and System notice', () => {
    expect(mapGameEventToCues({ type: 'ui', action: 'tap' }).sfx).toEqual(['ui.tap']);
    expect(mapGameEventToCues({ type: 'ui', action: 'confirm' }).sfx).toEqual(['ui.confirm']);
    expect(mapGameEventToCues({ type: 'dice', phase: 'rattle' }).sfx).toEqual(['dice.rattle']);
    expect(mapGameEventToCues({ type: 'dice', phase: 'settle' }).sfx).toEqual(['dice.settle']);
    expect(mapGameEventToCues({ type: 'combat', outcome: 'hit' })).toEqual({
      sfx: ['combat.hit'],
      ambience: 'combat',
    });
    expect(mapGameEventToCues({ type: 'combat', outcome: 'crit' }).sfx).toEqual(['combat.crit']);
    expect(mapGameEventToCues({ type: 'combat', outcome: 'guard' }).sfx).toEqual(['combat.guard']);
    expect(mapGameEventToCues({ type: 'combat', outcome: 'spell' }).sfx).toEqual(['combat.spell']);
    expect(mapGameEventToCues({ type: 'combat', outcome: 'heal' }).sfx).toEqual(['combat.heal']);
    expect(mapGameEventToCues({ type: 'combat', outcome: 'victory' })).toEqual({
      sfx: ['combat.victory'],
      ambience: null,
    });
    expect(mapGameEventToCues({ type: 'loot', rarity: 'Legendary' }).sfx).toEqual(['loot.legendary']);
    expect(mapGameEventToCues({ type: 'quest', status: 'accepted' }).sfx).toEqual(['quest.accepted']);
    expect(mapGameEventToCues({ type: 'quest', status: 'ready' }).sfx).toEqual(['quest.ready']);
    expect(mapGameEventToCues({ type: 'quest', status: 'completed' }).sfx).toEqual(['quest.completed']);
    expect(mapGameEventToCues({ type: 'levelUp' }).sfx).toEqual(['progress.levelUp']);
    expect(mapGameEventToCues({ type: 'systemNotice' }).sfx).toEqual(['system.notice']);
  });

  it('maps scene moods and aliases onto ambience beds', () => {
    expect(moodToAmbience('hearth')).toBe('tavern');
    expect(moodToAmbience('quiet')).toBe('town');
    expect(moodToAmbience('road')).toBe('forest');
    expect(moodToAmbience('cavern')).toBe('dungeon');
    expect(moodToAmbience('storm')).toBe('rain');
    expect(moodToAmbience('tension')).toBe('combat');
    expect(mapGameEventToCues({ type: 'scene', mood: 'dungeon' }).ambience).toBe('dungeon');
    expect(moodToAmbience('unknown-place')).toBeNull();
  });

  it('maps a turn outcome bundle onto several cues', () => {
    const plan = mapGameEventToCues({
      type: 'turn',
      dice: true,
      damage: 8,
      crit: true,
      heal: 0,
      lootRarity: 'Epic',
      quest: 'completed',
      levelUp: true,
      systemNotice: true,
      mood: 'cavern',
    });
    expect(plan.sfx).toEqual([
      'dice.rattle',
      'dice.settle',
      'combat.crit',
      'loot.epic',
      'quest.completed',
      'progress.levelUp',
      'system.notice',
    ]);
    expect(plan.ambience).toBe('dungeon');
  });

  it('accepts rarity labels regardless of case and drops unknown loot', () => {
    expect(rarityToSfx('rare')).toBe('loot.rare');
    expect(rarityToSfx('UNCOMMON')).toBe('loot.uncommon');
    expect(rarityToSfx('mythic')).toBeNull();
    expect(mapGameEventToCues({ type: 'loot', rarity: 'nope' }).sfx).toEqual([]);
  });

  it('uses combat tension when a turn deals damage and names no mood', () => {
    const plan = mapGameEventToCues({ type: 'turn', damage: 3 });
    expect(plan.sfx).toEqual(['combat.hit']);
    expect(plan.ambience).toBe('combat');
  });
});
