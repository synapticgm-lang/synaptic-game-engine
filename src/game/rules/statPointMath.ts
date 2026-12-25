/**
 * One source for LitRPG free stat-point counts. Ability spend and the writer packet both read these.
 */
import type { Character, GameState } from '../types';

/** Free stat points a LitRPG character with no sheet earns per level-up. */
export const LITRPG_STAT_POINTS_PER_LEVEL = 1;

export function statPointsEarned(state: Pick<GameState, 'engineMode' | 'character'>): number {
  const c = state.character;
  if (state.engineMode !== 'litrpg' || !c || c.srd) return 0;
  return Math.max(0, (c.level ?? 1) - 1) * LITRPG_STAT_POINTS_PER_LEVEL;
}

export function spentStatPoints(state: Pick<GameState, 'character'>): number {
  return (state.character?.statAllocations ?? []).reduce(
    (n, row) => n + Object.values(row.bonus ?? {}).reduce((m, v) => m + (v ?? 0), 0),
    0,
  );
}

export function unspentStatPoints(state: Pick<GameState, 'engineMode' | 'character'>): number {
  return Math.max(0, statPointsEarned(state) - spentStatPoints(state));
}

export function unspentPointsWaiting(state: Pick<GameState, 'engineMode' | 'character'>): number {
  return unspentStatPoints(state);
}

/** Kept so older imports that counted allocations through Character still type-check. */
export function pointsSpentOn(character: Character | undefined): number {
  return spentStatPoints({ character: character as Character });
}
