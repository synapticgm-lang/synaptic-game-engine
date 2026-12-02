/**
 * Brief 79 fault E — a Talk affordance for a person whose record carries a bare npcId
 * (`town-hobb-barrow`) stamps that bare id as the chip target; `storyChipTargetsAreReal`
 * reads a bare token as `place:…` and drops the chip (31w / 31x; summoned-pact 7301 / 7303 / 12).
 * The person chips must carry the typed `npc:<Name>` target so the bar offers Talk.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { commitOfferedTurn } from './playTranscript';
import type { GameState, NpcMemory } from './types';

function hobbAtLowmarket(): GameState {
  const s = createInitialState(undefined, 'litrpg');
  const hobb = { npcId: 'town-hobb-barrow', npcName: 'Hobb Barrow', location: 'Lowmarket', introSpoken: true } as NpcMemory;
  return {
    ...s,
    campaignBibleId: 'summoned-pact',
    engineMode: 'litrpg',
    currentLocation: 'Lowmarket',
    turn: 12,
    openingEstablishment: { ...s.openingEstablishment!, complete: true, pending: [], sceneWritten: true },
    npcMemories: [hobb],
    sceneFacts: { ...s.sceneFacts!, present: ['Hobb Barrow'], updatedTurn: 12 },
    log: [
      { id: 'p1', role: 'player', content: 'Look around', timestamp: 1 },
      { id: 'g1', role: 'gm', content: 'Hobb Barrow minds his stall in Lowmarket.', timestamp: 2 },
    ] as GameState['log'],
    offeredPad: null,
  };
}

describe('brief 79 fault E — person chips carry the npc: target', () => {
  it('must-fail-first: a bare-npcId person at Lowmarket gets Talk with target npc:Hobb Barrow', () => {
    const committed = commitOfferedTurn(hobbAtLowmarket());
    const talk = (committed.offeredPad?.chips ?? []).find((c) => c.label === 'Talk to Hobb Barrow');
    expect(talk?.entityId).toBe('npc:Hobb Barrow');
  });
});
