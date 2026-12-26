/**
 * Wave F g5 — combat stances, skill-tree unlocks, multi-phase bosses.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { simulateCombat, type EnemyStats } from './combat';
import { settleStance, stanceChips, stanceMods, stanceOf } from './rules/combatStance';
import { bossPhaseOf, isPhasedBoss, tickBossPhase } from './rules/bossEncounter';
import { hasSkillNode, settleSkillTreeUse, skillTreeChips, skillTreePanel, syncSkillTreeUnlocks } from './rules/skillTree';
import { titleChips } from './rules/achievements';
import { commitOfferedPad } from './playTranscript';
import { systemPromptChips, unspentStatPoints } from './rules/abilityPoints';
import type { GameState } from './types';

function lit(over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Wave F combat', 'litrpg', undefined, 'wave-f-g5');
  return {
    ...base,
    engineMode: 'litrpg',
    character: {
      ...base.character,
      level: 4,
      hp: 12,
      maxHp: 20,
      mp: 10,
      maxMp: 10,
      sp: 10,
      maxSp: 10,
      skills: { athletics: 1, arcana: 1 },
    },
    ...over,
  };
}

const foe: EnemyStats = {
  name: 'Road thug',
  level: 2,
  hp: 8,
  maxHp: 8,
  attack: 2,
  defense: 0,
  armorClass: 10,
  xpReward: 10,
  goldReward: 0,
};

describe('Wave F g5 combat, skill trees, bosses', () => {
  it('switches stance and applies honest to-hit / AC / damage trades', () => {
    const start = lit({ activeEncounter: { name: 'Road thug', hp: 8, maxHp: 8, level: 2, strength: 10, dexterity: 10, constitution: 10, armorClass: 10, xpReward: 10, goldReward: 0 } });
    const aggressive = settleStance(start, 'Take a aggressive stance');
    expect(stanceOf(aggressive.state)).toBe('aggressive');
    expect(stanceMods(aggressive.state).damage).toBeGreaterThanOrEqual(1);
    expect(stanceMods(aggressive.state).ac).toBe(-1);
    const guarded = settleStance(aggressive.state, 'stance:guarded');
    expect(stanceOf(guarded.state)).toBe('guarded');
    expect(stanceMods(guarded.state).toHit).toBe(-1);
    expect(stanceMods(guarded.state).ac).toBeGreaterThanOrEqual(1);
  });

  it('unlocks skill-tree nodes from level and ranks without spending stat points', () => {
    const start = lit();
    const before = unspentStatPoints(start);
    const synced = syncSkillTreeUnlocks(start);
    expect(unspentStatPoints(synced.state)).toBe(before);
    expect(hasSkillNode(synced.state, 'braced-guard')).toBe(true);
    expect(hasSkillNode(synced.state, 'second-wind')).toBe(true);
    expect(hasSkillNode(synced.state, 'heavy-blow')).toBe(true);
    expect(skillTreePanel(synced.state).some((n) => n.id === 'boss-read' && n.unlocked)).toBe(true);
    const tabletop = syncSkillTreeUnlocks({ ...start, engineMode: 'dnd' });
    expect(tabletop.state.skillTreeUnlocks ?? []).toEqual(start.skillTreeUnlocks ?? []);
  });

  it('Second Wind spends Stamina and restores HP; Arcane Spark spends MP', () => {
    const start = syncSkillTreeUnlocks(lit()).state;
    const wind = settleSkillTreeUse(start, 'Use Second Wind');
    expect(wind.settled).toBe(true);
    expect(wind.state.character.hp).toBeGreaterThan(start.character.hp);
    expect(wind.state.character.sp).toBe((start.character.sp ?? 0) - 4);
    const spark = settleSkillTreeUse(start, 'skill:arcane-spark');
    expect(spark.state.character.mp).toBe((start.character.mp ?? 0) - 3);
    expect(spark.state.arcaneSparkReady).toBe(true);
  });

  it('telegraphs boss phase 2 at half HP and leaves trash fights one phase', () => {
    expect(isPhasedBoss({ name: 'Road thug' })).toBe(false);
    expect(isPhasedBoss({ name: 'Cave boss', threatTier: 'boss' })).toBe(true);
    expect(bossPhaseOf(6, 10)).toBe(1);
    expect(bossPhaseOf(5, 10)).toBe(2);
    const tick = tickBossPhase('Cave boss', 4, 10, 1, false);
    expect(tick.phase).toBe(2);
    expect(tick.telegraph).toMatch(/bloodied/);
    const again = tickBossPhase('Cave boss', 3, 10, 2, true);
    expect(again.telegraph).toBeNull();
  });

  it('applies stance numbers inside auto-fight', () => {
    const balanced = lit();
    const aggressive = settleStance({ ...balanced, activeEncounter: { name: foe.name, hp: foe.hp, maxHp: foe.maxHp, level: foe.level, strength: 10, dexterity: 10, constitution: 10, armorClass: 10, xpReward: 0, goldReward: 0 } }, 'Take a aggressive stance').state;
    const rng = () => 0.99;
    const a = simulateCombat(aggressive, { ...foe, hp: 1, maxHp: 1 }, { rng });
    const b = simulateCombat(balanced, { ...foe, hp: 1, maxHp: 1 }, { rng });
    expect(a.attackMath!.playerAc).toBe(b.attackMath!.playerAc - 1);
  });

  it('keeps stance, skill-tree, and title chips off the committed scene pad', () => {
    const start = syncSkillTreeUnlocks(lit({
      sandboxAwardKeys: ['title:blooded'],
      character: {
        ...lit().character,
        activeTitle: 'Blooded',
      },
    })).state;
    expect(skillTreeChips(start)).toEqual([]);
    expect(stanceChips(start)).toEqual([]);
    const fighting = {
      ...start,
      activeEncounter: { name: foe.name, hp: foe.hp, maxHp: foe.maxHp, level: foe.level, strength: 10, dexterity: 10, constitution: 10, armorClass: 10, xpReward: 0, goldReward: 0 },
    };
    expect(skillTreeChips(fighting).some((c) => c.actionId === 'skill:second-wind')).toBe(true);
    expect(stanceChips(fighting).length).toBeGreaterThan(0);
    const pad = commitOfferedPad({ ...fighting, offeredPad: null });
    const ids = (pad.offeredPad?.chips ?? []).map((c) => c.actionId);
    expect(ids.some((id) => id.startsWith('skill:') || id.startsWith('stance:') || id.startsWith('title:'))).toBe(false);
    expect(systemPromptChips(fighting).some((c) => c.kind === 'skill' || c.kind === 'stance' || c.kind === 'title')).toBe(false);
    expect(titleChips({
      ...start,
      engineMode: 'litrpg',
      systemHousing: undefined,
      sandboxAwardKeys: ['title:blooded', 'title:sworn'],
    }).length).toBeGreaterThan(0);
  });
});
