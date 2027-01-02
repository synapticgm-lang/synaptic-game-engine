/**
 * Shared rules engine — combat skill-tree unlocks. Nodes unlock from character level, check-skill ranks,
 * named-skill levels and recorded deeds. Unlocking never spends free stat points (those stay on
 * rules/abilityPoints). Using Second Wind spends Stamina and restores HP; Arcane Spark spends MP.
 * LitRPG and Story RPG. Tabletop keeps class features instead of this tree.
 */
import type { GameState } from '../types';
import { skillRanksOf } from '../skillRanks';

export interface SkillTreeNode {
  id: string;
  name: string;
  /** Plain requirement the player can read. */
  requires: string;
  unlocked: (state: GameState) => boolean;
}

function rank(state: GameState, skill: 'athletics' | 'arcana'): number {
  return skillRanksOf(state.character)[skill] ?? 0;
}

function namedLevel(state: GameState, id: string): number {
  return (state.character?.namedSkills ?? []).find((s) => s.id === id)?.level ?? 0;
}

export const SKILL_TREE: readonly SkillTreeNode[] = [
  {
    id: 'braced-guard',
    name: 'Braced Guard',
    requires: 'Level 2',
    unlocked: (s) => (s.character?.level ?? 1) >= 2,
  },
  {
    id: 'heavy-blow',
    name: 'Heavy Blow',
    requires: 'Athletics rank 1',
    unlocked: (s) => rank(s, 'athletics') >= 1 || namedLevel(s, 'athletics') >= 1,
  },
  {
    id: 'second-wind',
    name: 'Second Wind',
    requires: 'Level 3',
    unlocked: (s) => (s.character?.level ?? 1) >= 3,
  },
  {
    id: 'arcane-spark',
    name: 'Arcane Spark',
    requires: 'Arcana rank 1 and an MP bar',
    unlocked: (s) => (s.character?.maxMp ?? 0) > 0 && (rank(s, 'arcana') >= 1 || namedLevel(s, 'arcana') >= 1),
  },
  {
    id: 'boss-read',
    name: 'Boss Read',
    requires: 'Level 4, or a boss already felled',
    unlocked: (s) =>
      (s.character?.level ?? 1) >= 4
      || (s.sandboxAwardKeys ?? []).includes('achv:boss-felled')
      || (s.sandboxAwardKeys ?? []).includes('title:bossbreaker'),
  },
];

export function skillTreeAllowed(state: Pick<GameState, 'engineMode'>): boolean {
  return state.engineMode === 'litrpg' || state.engineMode === 'rpg';
}

export function unlockedSkillTree(state: GameState): SkillTreeNode[] {
  if (!skillTreeAllowed(state)) return [];
  return SKILL_TREE.filter((n) => n.unlocked(state));
}

export function skillTreeUnlockedIds(state: GameState): string[] {
  return unlockedSkillTree(state).map((n) => n.id);
}

export function hasSkillNode(state: GameState, id: string): boolean {
  if (!skillTreeAllowed(state)) return false;
  const stored = state.skillTreeUnlocks ?? [];
  if (stored.includes(id)) return true;
  return SKILL_TREE.some((n) => n.id === id && n.unlocked(state));
}

export interface SkillTreeBonus {
  guardedAc: number;
  aggressiveDamage: number;
  spellDamage: number;
}

export function skillTreeBonus(state: GameState): SkillTreeBonus {
  return {
    guardedAc: hasSkillNode(state, 'braced-guard') ? 1 : 0,
    aggressiveDamage: hasSkillNode(state, 'heavy-blow') ? 1 : 0,
    spellDamage: hasSkillNode(state, 'arcane-spark') ? 1 : 0,
  };
}

/** Record newly earned nodes. Never spends stat points. */
export function syncSkillTreeUnlocks(state: GameState): { state: GameState; gained: SkillTreeNode[] } {
  if (!skillTreeAllowed(state)) return { state, gained: [] };
  const before = new Set(state.skillTreeUnlocks ?? []);
  const open = unlockedSkillTree(state);
  const gained = open.filter((n) => !before.has(n.id));
  if (!gained.length && (state.skillTreeUnlocks ?? []).length === open.length) return { state, gained: [] };
  return { state: { ...state, skillTreeUnlocks: open.map((n) => n.id) }, gained };
}

export const SECOND_WIND_SP = 4;
export const SECOND_WIND_HP = 4;
export const ARCANE_SPARK_MP = 3;

const SECOND_WIND_LINE = /^(?:use\s+)?second wind[.!]?$/i;
const ARCANE_SPARK_LINE = /^(?:use\s+)?arcane spark[.!]?$/i;

export interface SkillTreeSettle {
  state: GameState;
  receipts: string[];
  fact?: string;
  settled: boolean;
}

export function settleSkillTreeUse(state: GameState, input: string): SkillTreeSettle {
  const none: SkillTreeSettle = { state, receipts: [], settled: false };
  if (!skillTreeAllowed(state) || !state.character) return none;
  const t = (input ?? '').trim();
  const synced = syncSkillTreeUnlocks(state).state;
  if (SECOND_WIND_LINE.test(t) || t === 'skill:second-wind') {
    if (!hasSkillNode(synced, 'second-wind')) {
      return { state: synced, receipts: ['Skill: Second Wind is not unlocked yet.'], settled: true };
    }
    const fighting = !!synced.activeEncounter || !!synced.roundCombat;
    if (fighting && (synced.secondWindUsed || synced.roundCombat?.secondWindUsed)) {
      return { state: synced, receipts: ['Skill: Second Wind is already used this fight.'], settled: true };
    }
    const sp = synced.character.sp ?? 0;
    if ((synced.character.maxSp ?? 0) > 0 && sp < SECOND_WIND_SP) {
      return { state: synced, receipts: [`Skill: Second Wind needs ${SECOND_WIND_SP} Stamina.`], settled: true };
    }
    const hp = Math.min(synced.character.maxHp, (synced.character.hp ?? 0) + SECOND_WIND_HP);
    const next: GameState = {
      ...synced,
      character: {
        ...synced.character,
        hp,
        sp: (synced.character.maxSp ?? 0) > 0 ? Math.max(0, sp - SECOND_WIND_SP) : sp,
      },
      ...(fighting ? { secondWindUsed: true } : {}),
      ...(synced.roundCombat ? { roundCombat: { ...synced.roundCombat, secondWindUsed: true } } : {}),
    };
    return {
      state: next,
      receipts: [`Skill: Second Wind — HP ${synced.character.hp} → ${hp}, ${SECOND_WIND_SP} SP.`],
      fact: 'The player uses Second Wind and recovers some health.',
      settled: true,
    };
  }
  if (ARCANE_SPARK_LINE.test(t) || t === 'skill:arcane-spark') {
    if (!hasSkillNode(synced, 'arcane-spark')) {
      return { state: synced, receipts: ['Skill: Arcane Spark is not unlocked yet.'], settled: true };
    }
    const mp = synced.character.mp ?? 0;
    if (mp < ARCANE_SPARK_MP) {
      return { state: synced, receipts: [`Skill: Arcane Spark needs ${ARCANE_SPARK_MP} MP.`], settled: true };
    }
    const next = {
      ...synced,
      character: { ...synced.character, mp: mp - ARCANE_SPARK_MP },
      arcaneSparkReady: true,
    };
    return {
      state: next,
      receipts: [`Skill: Arcane Spark — ${ARCANE_SPARK_MP} MP.`],
      fact: 'The player uses Arcane Spark.',
      settled: true,
    };
  }
  return none;
}

export function skillTreeChips(state: GameState): { label: string; actionId: string; kind: 'skill' }[] {
  if (!skillTreeAllowed(state)) return [];
  const fighting = !!state.activeEncounter || !!state.roundCombat;
  if (!fighting) return [];
  const out: { label: string; actionId: string; kind: 'skill' }[] = [];
  if (hasSkillNode(state, 'second-wind')) out.push({ label: 'Use Second Wind', actionId: 'skill:second-wind', kind: 'skill' });
  if (hasSkillNode(state, 'arcane-spark')) out.push({ label: 'Use Arcane Spark', actionId: 'skill:arcane-spark', kind: 'skill' });
  return out;
}

export function skillTreePanel(state: GameState): { id: string; name: string; requires: string; unlocked: boolean }[] {
  if (!skillTreeAllowed(state)) return [];
  return SKILL_TREE.map((n) => ({ id: n.id, name: n.name, requires: n.requires, unlocked: hasSkillNode(state, n.id) }));
}
