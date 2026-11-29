/**
 * One attribute selector for Status, Progress, Adventurer and Show stats.
 * Views must not list STR/DEX/… themselves — call this.
 */
import type { AttributeKey, GameState } from './types';

const ATTRIBUTE_KEYS: AttributeKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

export interface VisibleAttribute {
  key: AttributeKey;
  /** null when the sheet shows the key but hides the number (core reveal). */
  value: number | null;
}

function revealOf(state: GameState): 'minimal' | 'core' | 'full' {
  if (state.statusReveal) return state.statusReveal;
  return state.tutorialProgress?.fullStatusUnlocked ? 'full' : 'minimal';
}

/** Attributes every character view may paint. Empty when LitRPG/RPG status is still minimal. */
export function visibleAttributes(state: GameState): VisibleAttribute[] {
  const attrs = state.character?.attributes ?? ({} as Partial<Record<AttributeKey, number>>);
  // Tabletop scores are set in Character Setup before turn 1 — always show them.
  if (state.engineMode === 'dnd') {
    return ATTRIBUTE_KEYS.map((key) => ({
      key,
      value: typeof attrs[key] === 'number' ? attrs[key]! : 0,
    }));
  }
  const reveal = revealOf(state);
  if (reveal === 'minimal') return [];
  if (reveal === 'core') {
    return ATTRIBUTE_KEYS.map((key) => ({ key, value: null }));
  }
  return ATTRIBUTE_KEYS.map((key) => ({
    key,
    value: typeof attrs[key] === 'number' ? attrs[key]! : 0,
  }));
}
