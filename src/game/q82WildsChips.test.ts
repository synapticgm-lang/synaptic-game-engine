/**
 * Brief 82 D — Seek Fight / Hunt / Gather were decided inline in rankChoices as bare labels, so the
 * typed owner (finalSceneOptionChips, via commitOfferedTurn) dropped them: no source id. Each verb
 * must reach the committed bar from its own typed builder with a real action id.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { SEEK_FIGHT_CHIP, recordCirclingTurn } from './choiceRanking';
import { commitOfferedTurn } from './playTranscript';
import { hubsForBibleId } from './outdoorHubs';
import type { GameState } from './types';

function bar(s: GameState) {
  return commitOfferedTurn({ ...s, offeredPad: null }).offeredPad?.chips ?? [];
}

/** 28x: every Cursed Keep hub visited, nothing new to walk to, combat allowed. */
function everyHubVisited(): GameState {
  const hubs = hubsForBibleId('cursed-keep');
  let s = {
    ...createInitialState('Ria', 'dnd'),
    campaignBibleId: 'cursed-keep',
    currentLocation: hubs[0]!.name,
    turn: 4,
    openingEstablishment: { complete: true },
  } as unknown as GameState;
  hubs.forEach((h, i) => {
    s = recordCirclingTurn({ ...s, turn: 4 + i, currentLocation: h.name }, `Travel toward ${h.name}`, []);
  });
  return { ...s, turn: 4 + hubs.length, currentLocation: hubs[hubs.length - 1]!.name };
}

describe('82 D — wilds verbs reach the bar typed', () => {
  it('Seek Fight: every hub visited, the committed bar carries Look for a fight as wilds:seek-fight', () => {
    const chip = bar(everyHubVisited()).find((c) => c.label === SEEK_FIGHT_CHIP);
    expect(chip?.actionId).toBe('wilds:seek-fight');
  });
});
