/**
 * Brief 51 — Search commits found-ids or found-nothing; writer may only bind those ids.
 * Sanity only; live person-read is acceptance. No weapon/goblin word lists.
 */
import { describe, expect, it } from 'vitest';
import { applyFactGate, boundIdFaults } from './factGate';
import type { FactSheet } from './factSheet';
import type { LedgerRef, TokenUseRef } from './completedEventPacket';
import { openSeededLootable } from './looseItems';
import { buildNewGameState, stampOpening } from './fateAutoplay';
import { searchFoundWriterLine } from './writerTurn';
import type { GameState } from './types';

function sheet(partial?: Partial<FactSheet>): FactSheet {
  return {
    turn: 4,
    place: { name: 'Greyhollow Inn', exits: ['street'], features: ['hearth'] },
    present: [{ name: 'Simon Parker' }],
    openLedger: [],
    gear: { worn: [], carrying: [], inHand: 'nothing' },
    beat: {
      verb: 'search',
      outcome: 'searched',
      engineResult: 'Search: you searched Greyhollow Inn and found nothing.',
      steps: [{ outcome: 'searched', detail: 'Search the area.' }],
    },
    player: { typed: 'Search the area', claimsNotTrue: [] },
    quests: [],
    recent: [],
    settingsSlot: null,
    searchFound: { ids: [], nothing: true },
    ...partial,
  };
}

function enumOf(...rows: Array<Pick<LedgerRef, 'id' | 'display' | 'klass'>>): LedgerRef[] {
  return rows.map((r, i) => ({ tok: `t${i + 1}`, id: r.id, display: r.display, klass: r.klass }));
}

function atInn(turn: number): GameState {
  const { state } = buildNewGameState({
    bibleId: 'cursed-keep',
    characterName: 'Simon Parker',
    seed: 51,
    personality: 'chilled',
  });
  const s = stampOpening(state);
  return {
    ...s,
    turn,
    engineMode: 'dnd',
    currentLocation: 'Greyhollow Inn',
    journey: undefined,
    activeEncounter: undefined,
    activeDungeon: undefined,
    places: [
      ...(s.places ?? []),
      { id: 'place:greyhollow-inn', name: 'Greyhollow Inn' },
      { id: 'place:lowmarket', name: 'Lowmarket' },
    ],
  } as GameState;
}

describe('brief 51 search commits found-ids', () => {
  it('commits found-nothing before prose on a quiet-room Search', () => {
    const before = atInn(4);
    const out = openSeededLootable(before, 'Search the area');
    expect(out.state.sceneFacts?.searchFoundNothing).toBe(true);
    expect(out.state.sceneFacts?.searchFoundIds ?? []).toEqual([]);
    expect(out.receipts.some((r) => /^Search:/i.test(r))).toBe(true);
    expect(searchFoundWriterLine(out.state)).toMatch(/FOUND:\s*nothing/i);
  });

  it('drops a bound person id that Search did not find (goblin class)', async () => {
    const refEnum = enumOf(
      { id: 'here', display: 'Greyhollow Inn', klass: 'place' },
      { id: 'present:simon-parker', display: 'Simon Parker', klass: 'person' },
    );
    const refs: TokenUseRef[] = [
      { tok: 't1', id: 'here', use: 'place' },
      { tok: 't2', id: 'present:goblin-warrior', use: 'actor' },
    ];
    const out = await applyFactGate({
      prose:
        'Near the cold hearth, the goblin warrior watched Simon Parker from across the floor.',
      sheet: sheet(),
      refs,
      refEnum,
      pcName: 'Simon Parker',
    });
    expect(out.prose).not.toMatch(/goblin/i);
    expect(out.spans.some((s) => s.verdict === 'new/wrong')).toBe(true);
  });

  it('drops a bound kit id that Search did not find (longsword class)', () => {
    const refEnum = enumOf(
      { id: 'here', display: 'Greyhollow Inn', klass: 'place' },
      { id: 'present:simon-parker', display: 'Simon Parker', klass: 'person' },
      // Enum-only invent: klass carried would otherwise satisfy gearIds from the enum row.
      { id: 'kit:longsword', display: 'longsword', klass: 'carried' },
    );
    const refs: TokenUseRef[] = [{ tok: 't1', id: 'kit:longsword', use: 'prop_used' }];
    const faults = boundIdFaults(refs, sheet(), refEnum);
    expect(faults.some((f) => /search did not find/i.test(f.reason))).toBe(true);
  });

  it('keeps held kit prop_used on a found-nothing Search (not a find invent)', () => {
    const refEnum = enumOf(
      { id: 'here', display: 'Greyhollow Inn', klass: 'place' },
      { id: 'kit:iron-knife', display: 'iron knife', klass: 'carried' },
    );
    const refs: TokenUseRef[] = [{ tok: 't1', id: 'kit:iron-knife', use: 'prop_used' }];
    const faults = boundIdFaults(
      refs,
      sheet({ gear: { worn: [], carrying: ['iron knife'], inHand: 'nothing' } }),
      refEnum,
    );
    expect(faults).toEqual([]);
  });

  it('keeps a kit id that Search committed as found', async () => {
    const refEnum = enumOf(
      { id: 'here', display: 'The Weighing Cup', klass: 'place' },
      { id: 'kit:jerkin', display: 'jerkin', klass: 'carried' },
    );
    const refs: TokenUseRef[] = [{ tok: 't1', id: 'kit:jerkin', use: 'prop_used' }];
    const out = await applyFactGate({
      prose: 'You brush ash aside and lift the jerkin free of the boards.',
      sheet: sheet({
        place: { name: 'The Weighing Cup', exits: ['street'], features: ['boards'] },
        gear: { worn: [], carrying: ['jerkin'], inHand: 'nothing' },
        beat: {
          verb: 'search',
          outcome: 'searched',
          engineResult: 'Search: you searched The Weighing Cup and found jerkin.',
          steps: [],
        },
        searchFound: { ids: ['kit:jerkin'], nothing: false },
        granted: ['jerkin'],
      }),
      refs,
      refEnum,
      pcName: 'Jax',
    });
    expect(out.prose).toMatch(/jerkin/i);
    expect(out.spans.filter((s) => s.verdict === 'new/wrong')).toEqual([]);
  });

  it('a Search aimed at another place commits found-nothing here (no loot invent)', () => {
    const before = atInn(4);
    const invBefore = (before.inventory ?? []).map((i) => i.name).sort();
    const out = openSeededLootable(before, 'Search Lowmarket for signs');
    expect(out.state.sceneFacts?.searchFoundNothing).toBe(true);
    expect(out.state.sceneFacts?.searchFoundIds ?? []).toEqual([]);
    const invAfter = (out.state.inventory ?? []).map((i) => i.name).sort();
    expect(invAfter).toEqual(invBefore);
    expect(out.receipts.join('\n')).toMatch(/Search:/i);
    expect(searchFoundWriterLine(out.state)).toMatch(/FOUND:\s*nothing/i);
  });
});
