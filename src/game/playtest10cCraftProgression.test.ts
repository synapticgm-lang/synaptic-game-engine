/**
 * Craft book → pad progression (Manus P0, no new GM prompt).
 * H3/brief 19: craft-starve inspect/wait pins removed (brief 87); siblings keep non-starve checks.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { compileChoices } from './choiceCompiler';
import { craftProgressionPolicy } from './craftBookCompiler';
import { STAGNATION_MID_WRITER_ENABLED } from './writerPolicy';
import type { EngineMode, GameState, LogEntry } from './types';

function playing(mode: EngineMode): GameState {
  const state = createInitialState('CraftPad', mode);
  state.turn = 8;
  state.openingEstablishment = { ...state.openingEstablishment!, complete: true };
  return state;
}

function withLog(state: GameState, lines: Array<[LogEntry['role'], string]>): GameState {
  const log: LogEntry[] = lines.map((row, i) => ({
    id: `e-${i}`,
    turn: i,
    role: row[0],
    content: row[1],
    timestamp: i,
  }));
  return { ...state, log };
}

describe('playtest10c — craft progression pads', () => {
  it('Mid writer stays OFF', () => {
    expect(STAGNATION_MID_WRITER_ENABLED).toBe(false);
  });

  it('first look does not starve inspect', () => {
    const state = withLog(playing('litrpg'), [['player', 'Look around']]);
    const policy = craftProgressionPolicy(state, 'Look around');
    expect(policy.starveInspect).toBe(false);
    const compiled = compileChoices(state, ['Look around', 'Wait', 'Ask a direct question'], undefined, 'Look around');
    expect(compiled.choices.some((c) => /look around/i.test(c))).toBe(true);
  });

  it('live encounter does not craft-starve combat pads', () => {
    const state = playing('litrpg');
    state.activeEncounter = {
      name: 'Pact-Hunter Skirmisher',
      level: 1,
      hp: 8,
      maxHp: 8,
      armorClass: 12,
      strength: 12,
      dexterity: 12,
      constitution: 12,
      xpReward: 25,
      goldReward: 0,
      phase: 'engaged',
    };
    const policy = craftProgressionPolicy(state, 'Look around');
    expect(policy.starveInspect).toBe(false);
    const compiled = compileChoices(
      state,
      ['Press the attack', 'Try to flee'],
      undefined,
      'Look around'
    );
    expect(compiled.choices.some((c) => /press the attack/i.test(c))).toBe(true);
  });
});
