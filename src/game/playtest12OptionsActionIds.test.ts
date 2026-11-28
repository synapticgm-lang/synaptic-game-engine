/**
 * Brief 12 — options are { actionId, label }; writer wording kept when the id is legal.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import {
  boundEngineChip,
  engineChipActionKey,
  engineChips,
} from './choicePipeline';
import {
  bindWriterOptions,
  shapePlayerOptionsAsRecords,
} from './playerOptions';
import {
  bindOpeningOptions,
  legalOpeningOptions,
  shapeOpeningPads,
} from './liveOpening';
import { attachOpeningInstance, type OpeningHookSnapshot } from './openingInstance';
import type { GameState, LogEntry, PlayerOption } from './types';

const OPENING_HOOK: OpeningHookSnapshot = {
  place: { id: '12-ash-trail', kind: 'trail' },
  cast: [
    { id: '12-cast-oren', role: 'priest', pronouns: 'he/him', durability: 'durable' },
    { id: '12-cast-kessa', role: 'tracker', pronouns: 'she/her', durability: 'durable' },
  ],
  offer: {
    items: [
      { id: '12-water', label: 'waterskin', carryable: true },
      { id: '12-scarf', label: 'scarf', carryable: true },
    ],
  },
  rite: { steps: [{ id: '12-rite-name', label: 'Give a name' }] },
  beatOrder: ['wake', 'offer'],
  location: 'the ash-heat of Cinderwake Trail',
  pressingNeed: 'The Pellane scouts want an answer.',
  page1: 'Heat rises off the ash of Cinderwake Trail.',
};

function litrpgHub(): GameState {
  const state = createInitialState('The Summoned Pact', 'litrpg');
  state.campaignBibleId = 'summoned-pact';
  state.currentLocation = 'Lowmarket';
  state.openingEstablishment = {
    ...(state.openingEstablishment ?? { pending: [], answers: {}, complete: false }),
    complete: true,
    pending: [],
    sceneWritten: true,
  };
  state.sceneFacts = {
    crowd: 'present',
    noise: 'voices',
    present: ['Lowmarket Fence'],
    props: ['stall', 'awning'],
    lastBeat: 'fence signals',
    updatedTurn: 4,
    indoor: false,
  };
  state.turn = 4;
  const story = 'Stalls, scales, and Earth junk under awnings. A fence watches the alley.';
  state.log = [
    { id: 'g1', turn: 4, role: 'gm', content: story, timestamp: 1 },
  ] as LogEntry[];
  return state;
}

describe('brief 12 options carry actionId + writer label', () => {
  it('PlayerOption is actionId plus label', () => {
    const opt: PlayerOption = { actionId: 'INTENT_WAIT|', label: 'Wait quietly' };
    expect(opt.actionId).toBeTruthy();
    expect(opt.label).toBe('Wait quietly');
  });

  it('keeps writer wording when the bound action id is legal', () => {
    const state = litrpgHub();
    const story = state.log[0]!.content;
    const chips = engineChips(state, story);
    const waitBuilder = chips.find((c) => engineChipActionKey(c.label).startsWith('INTENT_WAIT'));
    expect(waitBuilder).toBeTruthy();

    const writer = 'Wait quietly';
    const bound = boundEngineChip(writer, state, story);
    expect(bound?.action).toBe(waitBuilder!.action);

    const opts = bindWriterOptions(state, [writer, 'Map the first undercroft door'], story);
    expect(opts).toEqual([{ actionId: waitBuilder!.action, label: writer }]);
    expect(opts[0]!.label).not.toBe(waitBuilder!.label);
  });

  it('shapePlayerOptionsAsRecords never swaps a legal writer label for the engine chip label', () => {
    const state = litrpgHub();
    const story = state.log[0]!.content;
    const chips = engineChips(state, story);
    const waitBuilder = chips.find((c) => engineChipActionKey(c.label).startsWith('INTENT_WAIT'));
    expect(waitBuilder).toBeTruthy();

    const writer = 'Wait quietly';
    const shaped = shapePlayerOptionsAsRecords(state, [writer], story);
    const wait = shaped.find((o) => o.actionId === waitBuilder!.action);
    expect(wait?.label).toBe(writer);
  });

  it('opening options bind to legal opening action ids without phrase fallback pads', () => {
    const base = {
      ...createInitialState('The Summoned Pact', 'litrpg'),
      seed: '12-open',
      campaignBibleId: 'summoned-pact',
    };
    const state = attachOpeningInstance(base, OPENING_HOOK, OPENING_HOOK.page1);
    const legal = legalOpeningOptions(state);
    expect(legal.length).toBeGreaterThan(0);
    expect(legal.every((o) => o.actionId && o.label)).toBe(true);

    const accept = legal.find((o) => o.actionId === 'opening:accept');
    const refuse = legal.find((o) => o.actionId === 'opening:refuse');
    expect(accept || refuse).toBeTruthy();

    const writerWording = accept
      ? [{ actionId: 'opening:accept', label: 'Step in and take the work' }]
      : [{ actionId: 'opening:refuse', label: 'I keep what I brought' }];
    const bound = bindOpeningOptions(state, writerWording);
    const hit = bound.find((o) => o.actionId === writerWording[0]!.actionId);
    expect(hit?.label).toBe(writerWording[0]!.label);

    // No prose-regex invent (crates / loft / loading dock).
    const pads = shapeOpeningPads(state, 'Crates stack by the loft on the loading dock.', writerWording);
    expect(pads.some((p) => /crates|loft|loading dock/i.test(p))).toBe(false);
  });
});
