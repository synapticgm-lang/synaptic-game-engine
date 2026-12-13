/**
 * Brief 78 fault A — a dying PC on a journey leg is offered journey chips (Walk on / Keep lookout /
 * Turn back) and no death-save chip. The one 4/4/3 owner (finalSceneOptionChips) binds labels only
 * from affordance / journey / closed-universe sources, so the death-save label from the dying
 * builder had no source id and was dropped, then the count refill added journey chips.
 * Live path: commitOfferedTurn (what resolveTurn commits after the writer).
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import type { GameState } from './types';
import { commitOfferedTurn } from './playTranscript';

function dyingOnLeg(): GameState {
  const s = createInitialState(undefined, 'dnd') as GameState;
  return {
    ...s,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    turn: 10,
    seed: 'q78-dying-leg',
    currentLocation: 'On the road between places',
    character: {
      ...s.character,
      name: 'Jax',
      hp: 0,
      maxHp: 12,
      conditions: ['Unconscious'],
      srd: { ...(s.character.srd ?? {}), classId: 'fighter', skillProfs: s.character.srd?.skillProfs ?? [], expertise: s.character.srd?.expertise ?? [] } as GameState['character']['srd'],
    },
    deathSaves: { successes: 0, failures: 0 },
    journey: {
      from: 'the washed-out road into Greyhollow',
      to: 'Greyhollow Inn',
      legsDone: 1,
      legsTotal: 2,
      ground: 'Back streets',
    } as GameState['journey'],
    openingEstablishment: { ...(s.openingEstablishment ?? {}), complete: true } as GameState['openingEstablishment'],
    sceneFacts: { ...(s.sceneFacts ?? {}), present: [], props: [], crowd: 'none', noise: 'quiet', lastBeat: '', updatedTurn: 10 },
    offeredPad: null,
    choices: [],
  } as GameState;
}

describe('brief 78 fault A — dying pad on a journey leg', () => {
  it('must-fail-first: the committed pad is the death-save chips only, no journey chips', () => {
    const pad = commitOfferedTurn(dyingOnLeg()).offeredPad;
    const chips = pad?.chips ?? [];
    expect(chips.map((c) => c.actionId), JSON.stringify(chips)).toContain('dying:death-save');
    expect(chips.filter((c) => c.kind !== 'dying'), JSON.stringify(chips)).toEqual([]);
  });
});
