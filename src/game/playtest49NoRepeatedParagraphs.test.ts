/**
 * Brief 49 — a new GM bubble is a new beat, not the last paragraph again.
 * H10: turn-id already-shown on the packet; no overlap warden.
 * Sanity only; live person-read is acceptance.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import {
  buildCompletedEventPacket,
  formatWriterFacingEvent,
  isAlreadyShownStoryReprint,
} from './completedEventPacket';
import { emptySceneFacts } from './sceneFacts';
import { renderWriterDraft, runWriterTurn } from './writerTurn';
import type { GameState, LogEntry } from './types';

const LOOK = { kind: 'observe', label: 'Look', targets: [] } as never;

/** Long enough to pass the completeness gate if the reprint reject were missing.
 * No novel Title-Case names — renderWriterDraft must keep the body byte-stable for the exact-id check. */
const PRIOR_STORY =
  'The back streets were dark. A notice board hung nailed to the wall there. '
  + 'Rain slicked the stones underfoot and the lane stayed narrow. '
  + 'A shutter knocked once against its frame and went still. '
  + 'Somewhere ahead a dog barked twice and then fell quiet.';

function withPriorGm(state: GameState, content: string, id = 'gm-prior-49'): GameState {
  const row: LogEntry = {
    id,
    turn: Math.max(1, (state.turn ?? 1) - 1),
    role: 'gm',
    content,
    timestamp: 1,
  };
  return {
    ...state,
    turn: state.turn ?? 8,
    openingEstablishment: {
      ...(state.openingEstablishment ?? { pending: [], answers: {}, complete: true }),
      complete: true,
      pending: [],
      sceneWritten: true,
    },
    sceneFacts: { ...emptySceneFacts(state.turn ?? 8), present: [] },
    log: [...(state.log ?? []), row],
  };
}

describe('brief 49 — no repeated paragraphs', () => {
  it('writer packet names the last committed story turn id as already-shown', () => {
    const state = withPriorGm(createInitialState(undefined, 'litrpg') as GameState, PRIOR_STORY);
    const packet = buildCompletedEventPacket(state, 'Look around');
    expect(packet.alreadyShownStoryTurnId).toBe('gm-prior-49');
    expect(packet.alreadyShownStoryTurn).toBe(Math.max(1, (state.turn ?? 1) - 1));

    const facing = formatWriterFacingEvent(packet);
    expect(facing).toMatch(/ALREADY SHOWN STORY:\s*gm-prior-49/);
    expect(facing).toMatch(/do not reprint/i);
  });

  it('unchanged outcome tells the writer to say so honestly instead of pasting the prior beat', () => {
    const state = withPriorGm(createInitialState(undefined, 'rpg') as GameState, PRIOR_STORY);
    const built = buildCompletedEventPacket(state, 'Wait');
    const packet = { ...built, outcome: 'unchanged' as const };
    const facing = formatWriterFacingEvent(packet);
    expect(facing).toMatch(/Committed facts did not change/i);
    expect(facing).toMatch(/do not paste the previous beat/i);
  });

  it('exact reprint of the already-shown story is rejected (empty), not accepted as a new bubble', () => {
    const state = withPriorGm(createInitialState(undefined, 'dnd') as GameState, PRIOR_STORY);
    const packet = buildCompletedEventPacket(state, 'Look around');
    expect(isAlreadyShownStoryReprint(PRIOR_STORY, state, packet)).toBe(true);
    expect(isAlreadyShownStoryReprint('A new beat opens on the square with fresh rain.', state, packet)).toBe(false);

    expect(renderWriterDraft(PRIOR_STORY, state, packet).prose.replace(/\s+/g, ' ').trim()).toBe(
      PRIOR_STORY.replace(/\s+/g, ' ').trim(),
    );

    const turn = runWriterTurn({
      firstRaw: PRIOR_STORY,
      packet,
      check: {
        state,
        playerInput: 'Look around',
        intent: LOOK,
        engineFact: '',
        previousGm: PRIOR_STORY,
      },
    });
    // Accept path must not ship the prior paragraph as a new GM bubble.
    expect(turn.outcome).toBe('empty');
    expect(turn.prose).toBe('');
  });
});
