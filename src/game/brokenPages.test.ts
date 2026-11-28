/**
 * Broken / truncated pages (28 Nov live reads): arrival+fragment join, mid-cut salvage,
 * doubled name after token paint, lowercase mid-sentence start.
 * Structural — not pinned to one seed's prose.
 */
import { describe, expect, it } from 'vitest';
import { type LedgerRef } from './completedEventPacket';
import {
  acceptTokenOrLedgerStory,
  isCompleteStoryPage,
  paintTokensOrDrop,
  salvageTokenJsonProse,
} from './tokenProse';
import { renderWriterDraft, withMoveDestination } from './writerTurn';
import type { GameState } from './types';

const personRefs: LedgerRef[] = [
  { tok: 't1', id: 'npc:piers', display: 'Piers Barrow', klass: 'person' },
];

function movedState(name: string, place: string, turn = 4): GameState {
  return {
    turn,
    character: { name },
    currentLocation: place,
    circling: { movedTurn: turn },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { present: [] },
    inventory: [],
    log: [],
  } as unknown as GameState;
}

describe('broken pages: incomplete writes are not book pages', () => {
  it('isCompleteStoryPage rejects name-only scraps and lowercase mid-sentence starts', () => {
    expect(isCompleteStoryPage('Avice Wainwright')).toBe(false);
    expect(isCompleteStoryPage('Avice Wainwright.')).toBe(false);
    expect(
      isCompleteStoryPage(
        'stopped when she saw the newcomer standing in the yard; she looked them up and down once.',
      ),
    ).toBe(false);
    expect(
      isCompleteStoryPage(
        'Piers Barrow looked the newcomer over once and then pointed up the road toward the waystation gate.',
      ),
    ).toBe(true);
  });

  it('withMoveDestination does not glue arrival onto a name-only fragment', () => {
    const state = movedState('Avice Wainwright', 'Greyhollow Church');
    expect(withMoveDestination(state, 'Avice Wainwright')).toBe('Avice Wainwright');
    expect(withMoveDestination(state, 'Avice Wainwright')).not.toMatch(/reached.*Avice Wainwright$/);
  });

  it('withMoveDestination still stamps arrival onto a real page that never names the place', () => {
    const state = movedState('Avice Wainwright', 'Greyhollow Church');
    const body =
      'The nave was quiet. Dust hung in the coloured light from the high windows, and no one stepped forward to greet them.';
    const out = withMoveDestination(state, body);
    expect(out.startsWith('Avice Wainwright reached Greyhollow Church.')).toBe(true);
    expect(out).toContain('The nave was quiet.');
  });

  it('salvageTokenJsonProse does not paint an unclosed mid-cut text field as a finished sentence', () => {
    const cut =
      '{"refs":[{"tok":"@t1","id":"npc:x","use":"actor"}],"lines":[{"fn":"action","text":"The newcomer stayed where they were on the stone floor and said they would take Brother Tam cl';
    expect(salvageTokenJsonProse(cut, personRefs)).toBe('');
    expect(salvageTokenJsonProse(cut, personRefs)).not.toMatch(/cl\./);
  });

  it('paintTokensOrDrop collapses Name, @tN into one mention (no doubled name)', () => {
    const show = (t: string) => (t === 't1' ? 'Piers Barrow' : undefined);
    expect(paintTokensOrDrop('Piers Barrow, @t1 looked the newcomer over once.', show)).toBe(
      'Piers Barrow looked the newcomer over once.',
    );
    const raw =
      '{"refs":[{"tok":"@t1","id":"npc:piers","use":"actor"}],"lines":[{"fn":"action","text":"Piers Barrow, @t1 looked the newcomer over once."}]}';
    expect(salvageTokenJsonProse(raw, personRefs)).toBe('Piers Barrow looked the newcomer over once.');
  });

  it('renderWriterDraft returns empty for a lowercase mid-sentence scrap (Try again owner)', () => {
    const state = movedState('Jax', 'Yarnkirk Camp', 2);
    const draft = renderWriterDraft(
      'stopped when she saw the newcomer standing in the yard; she looked them up and down once.',
      state,
    );
    expect(draft.prose).toBe('');
  });

  it('acceptTokenOrLedgerStory refuses a name-only partial as a page', () => {
    const state = movedState('Avice Wainwright', 'Greyhollow Church');
    const raw =
      '{"refs":[{"tok":"@t1","id":"pc:avice","use":"actor"}],"lines":[{"fn":"action","text":"@t1"}]}';
    const refs: LedgerRef[] = [{ tok: 't1', id: 'pc:avice', display: 'Avice Wainwright', klass: 'person' }];
    // Force enum via packet-less state; accept uses compileRefEnum from state.
    void refs;
    const accepted = acceptTokenOrLedgerStory(raw, state, undefined, {
      lenient: true,
      noLedgerFallback: true,
    });
    expect(accepted.prose === '' || !isCompleteStoryPage(accepted.prose)).toBe(true);
  });
});
