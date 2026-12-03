/**
 * Brief 76 — fact-gate repair reply lands whole or not at all.
 * Inputs are the two repair replies recorded by the 76 real-writer walk (LitRPG seed 56000 T5 / T1).
 */
import { describe, expect, it } from 'vitest';
import { applyFactGate } from './factGate';
import type { FactSheet } from './factSheet';
import type { LedgerRef, TokenUseRef } from './completedEventPacket';

function sheet(): FactSheet {
  return {
    turn: 5,
    place: { name: 'Cathedral Close', exits: ['Contract Hall'], features: [] },
    present: [],
    openLedger: [],
    gear: { worn: ['clothes'], carrying: [], inHand: 'nothing' },
    beat: {
      verb: 'inspect',
      outcome: 'looked',
      engineResult: 'Jax looked around Cathedral Close.',
      steps: [{ outcome: 'moved', detail: 'No move this turn: at Cathedral Close. Do not narrate leaving.' }],
    },
    player: { typed: 'Look around', claimsNotTrue: [] },
    quests: [],
    recent: [],
    settingsSlot: null,
  };
}

const refEnum: LedgerRef[] = [
  { tok: 't1', id: 'place:contract-hall', display: 'Contract Hall', klass: 'place' },
  { tok: 't2', id: 'place:cathedral-close', display: 'Cathedral Close', klass: 'place' },
  { tok: 't5', id: 'here', display: 'Cathedral Close', klass: 'place' },
  { tok: 't6', id: 'corpse:sera', display: 'Sera', klass: 'corpse' },
];

describe('brief 76 — fact-gate repair splice', () => {
  it('lands a clean repair reply verbatim (no ",." and no dropped "and")', async () => {
    const reply = 'Jax got their bearings in the ruin, taking in what still stood, where the way out lay, and what the pocket showed.';
    const refs: TokenUseRef[] = [{ tok: 't6', id: 'corpse:sera', use: 'actor' }];
    const out = await applyFactGate({
      prose: 'Sera stood still in the middle of the Close and looked. Nothing moved.',
      sheet: sheet(),
      refs,
      refEnum,
      pcName: 'Jax',
      repair: async () => reply,
    });
    expect(out.prose).not.toMatch(/,\./);
    expect(out.prose).toContain(reply);
  });

  it('keeps a repair reply that still names the faulted id off the page (no head-clause fragment)', async () => {
    const reply =
      'Sera walked the quiet stretch of back streets between the stone outline of a building that was gone and Cathedral Close, thirty minutes passing with nobody met on the road, the close still ahead.';
    const refs: TokenUseRef[] = [{ tok: 't6', id: 'corpse:sera', use: 'actor' }];
    const out = await applyFactGate({
      prose: 'Sera stood on the back streets, the ground between the ruins and Cathedral Close. A cold wind pulled at their clothes.',
      sheet: sheet(),
      refs,
      refEnum,
      pcName: 'Jax',
      repair: async () => reply,
    });
    expect(out.prose).not.toMatch(/that was gone A cold/);
    expect(out.prose).toMatch(/^A cold wind pulled at their clothes\.$/);
  });
});
