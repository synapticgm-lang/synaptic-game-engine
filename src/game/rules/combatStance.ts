/**
 * Shared rules engine — combat stances. Balanced is the default. Aggressive trades AC for damage;
 * Guarded trades to-hit for AC. A stance change in a fight spends Stamina when the character has an SP bar.
 * Skill-tree nodes (rules/skillTree) can add a point of AC or damage on top. Titles never change stance maths.
 */
import type { CombatStance, GameState } from '../types';
import { skillTreeBonus } from './skillTree';

export const STANCE_SP_COST = 2;

export interface StanceMods {
  toHit: number;
  damage: number;
  ac: number;
}

export const STANCE_MODS: Record<CombatStance, StanceMods> = {
  balanced: { toHit: 0, damage: 0, ac: 0 },
  aggressive: { toHit: 0, damage: 1, ac: -1 },
  guarded: { toHit: -1, damage: 0, ac: 1 },
};

const STANCE_LINE =
  /^(?:take|adopt|switch to|hold|enter|assume)?\s*(?:an?\s+)?(aggressive|guarded|balanced|defensive)(?:\s+stance)?[.!]?$/i;

export function stanceOf(state: Pick<GameState, 'combatStance' | 'roundCombat'>): CombatStance {
  return state.roundCombat?.stance ?? state.combatStance ?? 'balanced';
}

export function stanceMods(state: GameState): StanceMods {
  const stance = stanceOf(state);
  const base = STANCE_MODS[stance];
  const tree = skillTreeBonus(state);
  switch (stance) {
    case 'aggressive':
      return { toHit: base.toHit, damage: base.damage + tree.aggressiveDamage, ac: base.ac };
    case 'guarded':
      return { toHit: base.toHit, damage: base.damage, ac: base.ac + tree.guardedAc };
    case 'balanced':
      return { ...base };
    default: {
      const _never: never = stance;
      return _never;
    }
  }
}

export function stanceLabel(stance: CombatStance): string {
  switch (stance) {
    case 'aggressive':
      return 'Aggressive';
    case 'guarded':
      return 'Guarded';
    case 'balanced':
      return 'Balanced';
    default: {
      const _never: never = stance;
      return _never;
    }
  }
}

export function stanceReceipt(state: GameState): string | null {
  const stance = stanceOf(state);
  if (stance === 'balanced') return null;
  const m = stanceMods(state);
  const bits = [
    m.toHit ? `${m.toHit > 0 ? '+' : ''}${m.toHit} to hit` : '',
    m.damage ? `${m.damage > 0 ? '+' : ''}${m.damage} damage` : '',
    m.ac ? `${m.ac > 0 ? '+' : ''}${m.ac} AC` : '',
  ].filter(Boolean);
  return `Stance: ${stanceLabel(stance)}${bits.length ? ` (${bits.join(', ')})` : ''}`;
}

function wantStance(input: string): CombatStance | null {
  const t = (input ?? '').trim();
  if (t.startsWith('stance:')) {
    const id = t.slice('stance:'.length);
    if (id === 'aggressive' || id === 'guarded' || id === 'balanced') return id;
    return null;
  }
  const m = t.match(STANCE_LINE);
  if (!m) return null;
  const word = m[1]!.toLowerCase();
  if (word === 'defensive') return 'guarded';
  if (word === 'aggressive' || word === 'guarded' || word === 'balanced') return word;
  return null;
}

export function stanceChips(state: GameState): { label: string; actionId: string; kind: 'stance' }[] {
  if (state.engineMode === 'pyoa') return [];
  const fighting = !!state.activeEncounter || !!state.roundCombat;
  if (!fighting) return [];
  const now = stanceOf(state);
  return (['aggressive', 'guarded', 'balanced'] as const)
    .filter((s) => s !== now)
    .map((s) => ({
      label: `Take ${s === 'aggressive' ? 'an' : 'a'} ${s} stance`,
      actionId: `stance:${s}`,
      kind: 'stance' as const,
    }));
}

export interface StanceSettle {
  state: GameState;
  receipts: string[];
  fact?: string;
  settled: boolean;
}

/** Switch stance from a typed line or chip. A fight spend uses Stamina when the bar exists. */
export function settleStance(state: GameState, input: string): StanceSettle {
  const none: StanceSettle = { state, receipts: [], settled: false };
  if (state.engineMode === 'pyoa') return none;
  const want = wantStance(input);
  if (!want) return none;
  if (stanceOf(state) === want) {
    return { state, receipts: [`Stance: already ${stanceLabel(want).toLowerCase()}.`], settled: true };
  }
  const fighting = !!state.activeEncounter || !!state.roundCombat;
  const maxSp = state.character?.maxSp ?? 0;
  const sp = state.character?.sp ?? 0;
  if (fighting && maxSp > 0 && want !== 'balanced' && sp < STANCE_SP_COST) {
    return {
      state,
      receipts: [`Stance: not enough Stamina to take a ${want} stance (${STANCE_SP_COST} SP).`],
      settled: true,
    };
  }
  const spend = fighting && maxSp > 0 && want !== 'balanced' ? STANCE_SP_COST : 0;
  const character = spend
    ? { ...state.character, sp: Math.max(0, sp - spend) }
    : state.character;
  const next: GameState = {
    ...state,
    character,
    combatStance: want,
    ...(state.roundCombat ? { roundCombat: { ...state.roundCombat, stance: want } } : {}),
  };
  const cost = spend ? ` ${spend} SP.` : '';
  return {
    state: next,
    receipts: [`Stance: ${stanceLabel(want)}.${cost}`],
    fact: `The player takes a ${want} stance.`,
    settled: true,
  };
}

/** Apply stance mods onto auto-fight numbers. */
export function applyStanceToFight(
  state: GameState,
  nums: { playerAc: number; playerAttackMod: number; playerDamageBase: number },
): { playerAc: number; playerAttackMod: number; playerDamageBase: number } {
  const m = stanceMods(state);
  return {
    playerAc: Math.max(1, nums.playerAc + m.ac),
    playerAttackMod: nums.playerAttackMod + m.toHit,
    playerDamageBase: Math.max(1, nums.playerDamageBase + m.damage),
  };
}
