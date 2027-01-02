import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { commitGeneratedQuest } from './questGenerator';
import { currentVisitKey } from './npcMemory';
import { applyQuestOfferTurn } from './questOffers';
import { applySaveRepair } from './saveMigration';
import {
  MAX_ACTIVE_SIDE_QUESTS,
  SIDE_QUEST_CAP_MESSAGE,
  activeSideQuestCount,
  admitNewlyActiveSideQuests,
  applyDroppedQuestTurn,
  atSideQuestCap,
  dropAiSideQuest,
  droppedQuestReclaimChips,
  hydrateDroppedQuests,
  reclaimDroppedSideQuest,
} from './sideQuestCap';
import type { GameState, Quest } from './types';

function side(id: string, over: Partial<Quest> = {}): Quest {
  return {
    id,
    name: over.name ?? id,
    description: over.description ?? `Do ${id}`,
    status: 'active',
    type: 'side',
    revealed: true,
    giver: over.giver ?? 'Mara',
    location: over.location ?? 'Ashline Yard',
    objectives: over.objectives ?? [{ id: `${id}-1`, description: 'Finish the job', completed: false }],
    rewards: over.rewards ?? { xp: 10, gold: 2 },
    ...over,
  };
}

function mainQuest(): Quest {
  return {
    id: 'sp-quest-1',
    name: 'The Circle’s Price',
    description: 'Get your bearings.',
    status: 'active',
    type: 'main',
    revealed: true,
    objectives: [{ id: 'm1', description: 'Look around', completed: false }],
  };
}

function withSides(n: number, extra: Partial<GameState> = {}): GameState {
  const base = createInitialState('cap-test', 'litrpg');
  return {
    ...base,
    openingEstablishment: { complete: true } as GameState['openingEstablishment'],
    quests: [mainQuest(), ...Array.from({ length: n }, (_, i) => side(`gen-side-${i + 1}`))],
    droppedQuests: [],
    ...extra,
  };
}

describe('active side-quest cap and drop/reclaim', () => {
  it('accepts side quests up to the cap and counts only active side quests', () => {
    let state = withSides(0);
    for (let i = 1; i <= MAX_ACTIVE_SIDE_QUESTS; i++) {
      state = commitGeneratedQuest(state, side(`gen-new-${i}`));
    }
    expect(activeSideQuestCount(state)).toBe(MAX_ACTIVE_SIDE_QUESTS);
    expect(atSideQuestCap(state)).toBe(true);
    expect(state.quests.some((q) => q.id === 'sp-quest-1')).toBe(true);
  });

  it('blocks a new side quest at the cap and keeps a pending offer', () => {
    const offered = side('gen-lib-offer', { name: 'Find the ledger', blueprintId: 'INV-01' });
    const drafted = withSides(MAX_ACTIVE_SIDE_QUESTS, { currentLocation: 'Cathedral Close' });
    const visit = currentVisitKey(drafted);
    const state: GameState = {
      ...drafted,
      npcMemories: [
        {
          npcId: 'npc-mara',
          npcName: 'Mara',
          disposition: 'neutral',
          facts: [],
          lastSeenTurn: 1,
          present: true,
          cue: {
            source: 'talk',
            blueprintId: 'INV-01',
            turn: 1,
            visit,
            state: 'offered',
            quest: offered,
          },
        },
      ],
      offeredPad: {
        turn: 1,
        choices: ['Offer to help Mara'],
        chips: [
          {
            label: 'Offer to help Mara',
            actionId: 'quest-offer:npc-mara:INV-01',
            kind: 'quest-offer',
            slotCategory: 'act',
            entityId: 'npc:Mara',
          },
        ],
      },
    };
    const blocked = commitGeneratedQuest(state, side('gen-overflow'));
    expect(blocked.quests.some((q) => q.id === 'gen-overflow')).toBe(false);
    expect(activeSideQuestCount(blocked)).toBe(MAX_ACTIVE_SIDE_QUESTS);

    const turn = applyQuestOfferTurn(state, 'Offer to help Mara');
    expect(turn.receipts).toContain(SIDE_QUEST_CAP_MESSAGE);
    expect(turn.state.quests.some((q) => q.id === offered.id)).toBe(false);
    expect(turn.state.npcMemories?.[0]?.cue?.state).toBe('offered');
    expect(turn.state.npcMemories?.[0]?.cue?.quest?.id).toBe(offered.id);
  });

  it('does not block a main quest when the side-quest cap is full', () => {
    const state = withSides(MAX_ACTIVE_SIDE_QUESTS);
    const nextMain: Quest = { ...mainQuest(), id: 'sp-spine-2', name: 'Next spine beat' };
    const next = commitGeneratedQuest(state, nextMain);
    expect(next.quests.some((q) => q.id === 'sp-spine-2')).toBe(true);
    const admitted = admitNewlyActiveSideQuests(state.quests, [...state.quests, nextMain]);
    expect(admitted.quests.some((q) => q.id === 'sp-spine-2')).toBe(true);
    expect(admitted.blocked).toEqual([]);
  });

  it('dropping an AI side quest frees a slot and keeps the full record', () => {
    const state = withSides(MAX_ACTIVE_SIDE_QUESTS);
    const target = state.quests.find((q) => q.id === 'gen-side-1')!;
    const dropped = dropAiSideQuest(state, target.id);
    expect(dropped.ok).toBe(true);
    expect(activeSideQuestCount(dropped.state)).toBe(MAX_ACTIVE_SIDE_QUESTS - 1);
    expect(dropped.state.quests.some((q) => q.id === target.id)).toBe(false);
    const kept = dropped.state.droppedQuests?.find((q) => q.id === target.id);
    expect(kept?.name).toBe(target.name);
    expect(kept?.description).toBe(target.description);
    expect(kept?.giver).toBe(target.giver);
    expect(kept?.location).toBe(target.location);
    expect(kept?.rewards).toEqual(target.rewards);
    expect(kept?.objectives).toEqual(target.objectives);
  });

  it('reclaims a dropped AI side quest with its metadata when a slot is free', () => {
    const state = withSides(MAX_ACTIVE_SIDE_QUESTS);
    const dropped = dropAiSideQuest(state, 'gen-side-2');
    const reclaimed = reclaimDroppedSideQuest(dropped.state, 'gen-side-2');
    expect(reclaimed.ok).toBe(true);
    const quest = reclaimed.state.quests.find((q) => q.id === 'gen-side-2');
    expect(quest?.status).toBe('active');
    expect(quest?.name).toBe('gen-side-2');
    expect(quest?.objectives?.[0]?.description).toBe('Finish the job');
    expect(reclaimed.state.droppedQuests).toEqual([]);
    expect(activeSideQuestCount(reclaimed.state)).toBe(MAX_ACTIVE_SIDE_QUESTS);
  });

  it('blocks reclaim at the cap and leaves the dropped record in place', () => {
    let state = withSides(MAX_ACTIVE_SIDE_QUESTS);
    state = dropAiSideQuest(state, 'gen-side-1').state;
    state = commitGeneratedQuest(state, side('gen-replacement'));
    expect(atSideQuestCap(state)).toBe(true);
    const blocked = reclaimDroppedSideQuest(state, 'gen-side-1');
    expect(blocked.ok).toBe(false);
    expect(blocked.note).toBe(SIDE_QUEST_CAP_MESSAGE);
    expect(blocked.state.droppedQuests?.some((q) => q.id === 'gen-side-1')).toBe(true);
    expect(blocked.state.quests.some((q) => q.id === 'gen-side-1')).toBe(false);
  });

  it('loads older saves without droppedQuests as an empty list', () => {
    const fresh = createInitialState('old-save', 'litrpg');
    const { droppedQuests: _ignored, ...legacy } = fresh;
    const hydrated = hydrateDroppedQuests(legacy as GameState);
    expect(hydrated.droppedQuests).toEqual([]);
    const repaired = applySaveRepair(legacy as GameState);
    expect(repaired.state.droppedQuests).toEqual([]);
    const roundTrip = JSON.parse(JSON.stringify(dropAiSideQuest(withSides(1), 'gen-side-1').state)) as GameState;
    expect(roundTrip.droppedQuests?.[0]?.id).toBe('gen-side-1');
    expect(roundTrip.droppedQuests?.[0]?.objectives?.[0]?.description).toBe('Finish the job');
  });

  it('offers a reclaim chip when the dropped quest giver or place is here', () => {
    const dropped = dropAiSideQuest(
      withSides(1, { currentLocation: 'Ashline Yard', sceneFacts: { present: ['Mara'] } as GameState['sceneFacts'] }),
      'gen-side-1',
    ).state;
    const chips = droppedQuestReclaimChips(dropped);
    expect(chips[0]?.label).toBe('Reclaim gen-side-1');
    const withPad = {
      ...dropped,
      offeredPad: { turn: 1, choices: [chips[0]!.label], chips },
    };
    const turn = applyDroppedQuestTurn(withPad, chips[0]!.label);
    expect(turn.state.quests.some((q) => q.id === 'gen-side-1')).toBe(true);
    expect(turn.state.droppedQuests).toEqual([]);
  });
});
