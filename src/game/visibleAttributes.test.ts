import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { visibleAttributes } from './visibleAttributes';
import type { GameState } from './types';

function withReveal(mode: GameState['engineMode'], reveal: GameState['statusReveal']): GameState {
  const s = createInitialState(undefined, mode) as GameState;
  return { ...s, engineMode: mode, statusReveal: reveal };
}

describe('visibleAttributes — one selector for every character view', () => {
  it('hides all keys while LitRPG status is minimal', () => {
    expect(visibleAttributes(withReveal('litrpg', 'minimal'))).toEqual([]);
  });

  it('lists every key with null values on core reveal', () => {
    const rows = visibleAttributes(withReveal('rpg', 'core'));
    expect(rows.map((r) => r.key)).toEqual(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']);
    expect(rows.every((r) => r.value === null)).toBe(true);
  });

  it('lists sheet numbers on full reveal', () => {
    const rows = visibleAttributes(withReveal('litrpg', 'full'));
    expect(rows.find((r) => r.key === 'STR')?.value).toBe(14);
    expect(rows.find((r) => r.key === 'DEX')?.value).toBe(12);
  });

  it('always shows tabletop scores (setup is before play)', () => {
    const rows = visibleAttributes(withReveal('dnd', 'minimal'));
    expect(rows.length).toBe(6);
    expect(rows.every((r) => typeof r.value === 'number')).toBe(true);
  });
});
