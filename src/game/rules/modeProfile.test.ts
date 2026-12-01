import { describe, expect, it } from 'vitest';
import { applyCharacterXpGain } from '../characterXp';
import { createInitialState } from '../defaults';
import { sceneOptionCount } from '../finalOptions';
import { openingChoiceCountOf } from '../openingWriterNotes';
import { dndXpToNext, milestoneXp } from '../xpRules';
import { levelBar } from './xpPace';
import { modeProfile } from './modeProfile';
import type { EngineMode } from '../types';

describe('modeProfile — brief 41 one source (pure move)', () => {
  it('scene option counts match prior 4/4/3/4 and opening rails share them', () => {
    const modes: EngineMode[] = ['litrpg', 'rpg', 'dnd', 'pyoa'];
    for (const mode of modes) {
      expect(sceneOptionCount(mode)).toBe(modeProfile(mode).sceneOptionCount);
      expect(openingChoiceCountOf(mode)).toBe(modeProfile(mode).sceneOptionCount);
    }
    expect(sceneOptionCount('litrpg')).toBe(4);
    expect(sceneOptionCount('rpg')).toBe(4);
    expect(sceneOptionCount('dnd')).toBe(3);
    expect(sceneOptionCount('pyoa')).toBe(4);
  });

  it('starting xpToNext matches prior dnd 300 / pace 150', () => {
    expect(modeProfile('dnd').xpBar).toBe('srd');
    expect(dndXpToNext(1)).toBe(300);
    expect(levelBar('litrpg', 1)).toBe(150);
    expect(createInitialState('41-dnd', 'dnd').character.xpToNext).toBe(300);
    expect(createInitialState('41-lit', 'litrpg').character.xpToNext).toBe(150);
    expect(createInitialState('41-rpg', 'rpg').character.xpToNext).toBe(150);
  });

  it('same seed New Game sheet XP fields are stable across modes', () => {
    const seed = 'brief41-same-seed';
    for (const mode of ['litrpg', 'rpg', 'dnd', 'pyoa'] as EngineMode[]) {
      const a = createInitialState('41a', mode, undefined, seed);
      const b = createInitialState('41b', mode, undefined, seed);
      expect(a.character.xp).toBe(b.character.xp);
      expect(a.character.xpToNext).toBe(b.character.xpToNext);
      expect(a.character.level).toBe(b.character.level);
    }
  });

  it('milestone XP and applyCharacterXpGain honour profile switches (no behaviour change)', () => {
    expect(milestoneXp('pyoa', 'encounter').amount).toBe(0);
    expect(milestoneXp('dnd', 'encounter', { cr: '1/4' }).amount).toBe(50);
    const base = createInitialState('41-xp', 'litrpg').character;
    expect(applyCharacterXpGain(base, 50, 'pyoa').levelsGained).toBe(0);
    expect(applyCharacterXpGain(base, 50, 'pyoa').character.xp).toBe(0);
    const lit = applyCharacterXpGain(base, 50, 'litrpg');
    expect(lit.character.xp).toBe(50);
    expect(lit.levelsGained).toBe(0);
    // Omit mode: old isUnitXpMode(undefined) was false (no one-level cap). Keep that.
    const omitted = applyCharacterXpGain({ ...base, xp: 0, xpToNext: 150, level: 1 }, 400);
    expect(omitted.levelsGained).toBeGreaterThanOrEqual(2);
    const capped = applyCharacterXpGain({ ...base, xp: 0, xpToNext: 150, level: 1 }, 400, 'litrpg');
    expect(capped.levelsGained).toBe(1);
  });
});
