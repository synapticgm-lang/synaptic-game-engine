/**
 * Brief 79 fault E — a Talk affordance for a person whose record carries a bare npcId
 * (`town-hobb-barrow`) stamps that bare id as the chip target; `storyChipTargetsAreReal`
 * reads a bare token as `place:…` and drops the chip (31w / 31x; summoned-pact 7301 / 7303 / 12).
 * The person chips must carry the typed `npc:<Name>` target so the bar offers Talk.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { commitOfferedTurn } from './playTranscript';
import { collectSceneAffordances } from './sceneAffordances';
import { storyChipTargetsAreReal } from './completedEventPacket';
import { rankChoices } from './choiceRanking';
import { ensureWildsReady } from './wilds';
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
  it('brief 90: the Talk affordance for a bare-npcId record carries npc:Hobb Barrow and passes the target check', () => {
    const s = hobbAtLowmarket();
    const talk = collectSceneAffordances(s).find((a) => a.label === 'Talk to Hobb Barrow');
    expect(talk?.entityId).toBe('npc:Hobb Barrow');
    expect(talk?.actionId).toBe('person:town-hobb-barrow:talk');
    expect(storyChipTargetsAreReal(s, talk?.actionId, talk?.entityId)).toBe(true);
  });

  it('must-fail-first: a bare-npcId person at Lowmarket gets Talk with target npc:Hobb Barrow', () => {
    const committed = commitOfferedTurn(hobbAtLowmarket());
    const talk = (committed.offeredPad?.chips ?? []).find((c) => c.label === 'Talk to Hobb Barrow');
    expect(talk?.entityId).toBe('npc:Hobb Barrow');
  });
});

describe('brief 97 (D-97) — a present person\'s Talk is not traded for wilds Hunt/Gather', () => {
  it('the committed LitRPG pad keeps 4 chips with Hunt and Gather beside Talk', () => {
    const chips = commitOfferedTurn(hobbAtLowmarket()).offeredPad?.chips ?? [];
    expect(chips).toHaveLength(4);
    const ids = chips.map((c) => c.actionId);
    expect(ids).toContain('wilds:hunt');
    expect(ids).toContain('wilds:gather');
    expect(ids).toContain('person:town-hobb-barrow:talk');
  });

  it('the committed pad still has a moving way-out', () => {
    const chips = commitOfferedTurn(hobbAtLowmarket()).offeredPad?.chips ?? [];
    expect(chips.some((c) => c.slotCategory === 'move' && c.actionId.startsWith('exit:'))).toBe(true);
  });

  it('wilds Hunt does not replace a writer-offered Talk to a present person', () => {
    const ranked = rankChoices(ensureWildsReady(hobbAtLowmarket()), [
      'Talk to Hobb Barrow',
      'Travel toward West Wall',
      'Travel toward The Weighing Cup',
    ]).choices;
    expect(ranked).toContain('Talk to Hobb Barrow');
    expect(ranked).toContain('Hunt the wildlife nearby');
  });

  it('a wilds pad with no present person still offers Hunt and Gather', () => {
    const base = hobbAtLowmarket();
    const alone: GameState = { ...base, npcMemories: [], sceneFacts: { ...base.sceneFacts!, present: [] } };
    const ids = (commitOfferedTurn(alone).offeredPad?.chips ?? []).map((c) => c.actionId);
    expect(ids).toContain('wilds:hunt');
    expect(ids).toContain('wilds:gather');
  });
});
