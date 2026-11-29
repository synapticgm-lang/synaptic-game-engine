/**
 * Batch 91 live tabletop: click action ids must resolve travel/walk like their labels.
 * exit:Dest:travel is not leave-scene; label:walk on is onward.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { commitTravel } from './travelJourney';
import type { GameState } from './types';

function ckAt(here: string, turn = 4): GameState {
  const s = createInitialState(undefined, 'dnd', undefined, `batch91-${turn}`) as GameState;
  return {
    ...s,
    campaignBibleId: 'cursed-keep',
    engineMode: 'dnd',
    currentLocation: here,
    turn,
    activeEncounter: null,
    journey: null,
    worldAtlas: null,
    openingEstablishment: { complete: true, pending: [], answers: {}, sceneWritten: true },
  };
}

function underwayQuiet(from: string, to: string): GameState {
  const start = commitTravel(ckAt(from), `Travel toward ${to}`);
  expect(start.state.journey).toBeTruthy();
  return {
    ...start.state,
    turn: (start.state.turn ?? 0) + 1,
    journey: { ...start.state.journey!, encounter: null },
  };
}

describe('batch91 travel/walk action-id resolution', () => {
  it('exit:Dest:travel while underway toward Dest advances (does not turn back to origin)', () => {
    const quiet = underwayQuiet('Eskholt Room', 'Greyhollow Inn');
    const out = commitTravel(quiet, 'exit:Greyhollow Inn:travel');
    expect(out.handled).toBe(true);
    expect(out.state.currentLocation).not.toBe('Eskholt Room');
    if (out.arrived) {
      expect(out.state.currentLocation).toBe('Greyhollow Inn');
    } else {
      expect(out.state.journey?.to).toBe('Greyhollow Inn');
      expect((out.state.journey?.legsDone ?? 0) > (quiet.journey?.legsDone ?? 0)).toBe(true);
    }
  });

  it('label:walk on advances the same as Walk on', () => {
    const quiet = underwayQuiet('Eskholt Room', 'Greyhollow Inn');
    const byLabel = commitTravel(quiet, 'Walk on');
    const byId = commitTravel(quiet, 'label:walk on');
    expect(byLabel.arrived).toBe(true);
    expect(byLabel.state.currentLocation).toBe('Greyhollow Inn');
    expect(byId.arrived).toBe(true);
    expect(byId.state.currentLocation).toBe('Greyhollow Inn');
  });

  it('exit:origin:travel still turns back', () => {
    const quiet = underwayQuiet('Eskholt Room', 'Greyhollow Inn');
    const back = commitTravel(quiet, 'exit:Eskholt Room:travel');
    expect(back.arrived).toBe(true);
    expect(back.state.currentLocation).toBe('Eskholt Room');
  });
});
