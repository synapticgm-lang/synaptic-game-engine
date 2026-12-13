/**
 * Brief 79 fault D3 — the 08c Tag & Trigger pad "Claim Lowmarket bounty" is label-only
 * (`tagTriggerPads`), so the typed owner (`finalSceneOptionChips`, via `commitOfferedTurn`)
 * drops it. Tagged at Lowmarket, the bar must carry it with a real action id, and that id
 * must consume the tag the way the label does.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { commitOfferedTurn } from './playTranscript';
import { CLAIM_BOUNTY_PAD, TAG_SKIRMISH_BOUNTY, consumeTagTriggerOnInput, hasWorldTag, withWorldTag } from './tagTrigger';
import type { GameState } from './types';

function taggedAtLowmarket(): GameState {
  const s = createInitialState();
  return withWorldTag(
    {
      ...s,
      campaignBibleId: 'summoned-pact',
      engineMode: 'litrpg',
      currentLocation: 'Lowmarket',
      turn: 12,
      openingEstablishment: { ...s.openingEstablishment!, complete: true, pending: [], sceneWritten: true },
      log: [
        { id: 'p1', role: 'player', content: 'Travel toward Lowmarket', timestamp: 1 },
        { id: 'g1', role: 'gm', content: 'You reach Lowmarket.', timestamp: 2 },
      ] as GameState['log'],
      offeredPad: null,
    },
    TAG_SKIRMISH_BOUNTY,
  );
}

describe('brief 79 fault D3 — the bounty pad is a typed chip', () => {
  it('must-fail-first: tagged at Lowmarket the bar carries Claim Lowmarket bounty with an action id that consumes the tag', () => {
    const state = taggedAtLowmarket();
    const committed = commitOfferedTurn(state);
    const chip = (committed.offeredPad?.chips ?? []).find((c) => c.label === CLAIM_BOUNTY_PAD);
    expect(chip?.actionId).toBe('bounty:lowmarket:claim');
    const claimed = consumeTagTriggerOnInput(state, chip!.actionId!);
    expect(claimed.receipt).toMatch(/BOUNTY/);
    expect(hasWorldTag(claimed.state, TAG_SKIRMISH_BOUNTY)).toBe(false);
  });
});
