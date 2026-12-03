/**
 * Brief 82 R1 — a place named on a no-move beat is a mention, not a move (John, 3 Dec, Q2).
 * Recorded real-writer body: 82v real default LitRPG summoned-pact 56000 T8 "Reach into the pocket"
 * (`82v-real-prose-default.md` turn 8, Call 1). The hook "Ahead, @t2 stood quiet …" binds Contract Hall as `place`
 * on a road beat that does not move; the gate cut it as "move while the beat says no move" and the turn ended on Try again.
 */
import { describe, expect, it } from 'vitest';
import { applyFactGate } from '../../game/factGate';
import type { FactSheet } from '../../game/factSheet';
import type { LedgerRef, TokenUseRef } from '../../game/completedEventPacket';

/** 82v-real-prose-default.md litrpg turn 8 REF ENUM. */
const REF_ENUM: LedgerRef[] = [
  { tok: 't1', id: 'place:cathedral-close', display: 'Cathedral Close', klass: 'place' },
  { tok: 't2', id: 'place:contract-hall', display: 'Contract Hall', klass: 'place' },
  { tok: 't3', id: 'here', display: 'the back streets', klass: 'place' },
  { tok: 't4', id: 'kit:the-clothes-you-had-on-when-the-light-to', display: 'clothes', klass: 'kit' },
];
/** Call 1 raw body refs. */
const REFS: TokenUseRef[] = [{ tok: 't2', id: 'place:contract-hall', use: 'place' }];
/** Call 1 raw body lines, as painted. */
const PAGE =
  'Jax reached into the pocket and felt the same empty space as before. Nothing had changed inside it since the last time they looked. Ahead, Contract Hall stood quiet in the morning light, its doors still shut.';

function sheet(): FactSheet {
  return {
    turn: 8,
    place: { name: 'the back streets', exits: ['Cathedral Close', 'Contract Hall'], features: [] },
    present: [],
    openLedger: [],
    gear: { worn: ['clothes'], carrying: [], inHand: 'nothing' },
    beat: {
      verb: 'inspect',
      outcome: 'inspected',
      engineResult: 'Jax checked the pocket.',
      steps: [
        {
          outcome: 'moved',
          detail: 'No move this turn: still on the back streets between Cathedral Close and Contract Hall. Do not narrate leaving or arriving.',
        },
      ],
    },
    player: { typed: 'Reach into the pocket', claimsNotTrue: [] },
    quests: [],
    recent: [],
    settingsSlot: null,
  };
}

describe('brief 82 R1 — a mention of a place on a no-move beat is not a move', () => {
  it('must-fail-first: 82v default LitRPG 56000 T8 keeps "Ahead, Contract Hall stood quiet …"', async () => {
    let repairs = 0;
    const out = await applyFactGate({
      prose: PAGE,
      sheet: sheet(),
      refs: REFS,
      refEnum: REF_ENUM,
      pcName: 'Jax',
      repair: async () => {
        repairs += 1;
        return '';
      },
    });
    expect(out.spans.filter((s) => /no move/i.test(s.reason))).toEqual([]);
    expect(repairs).toBe(0);
    expect(out.prose).toContain('Ahead, Contract Hall stood quiet in the morning light, its doors still shut.');
  });
});
