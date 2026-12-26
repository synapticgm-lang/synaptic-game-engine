/**
 * 100-turn soak pass 10. Three remaining engine bugs from the straight-through 300-turn read of 66599895.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { buildCompletedEventPacket } from './completedEventPacket';
import { STORYTELLER_RETRY_MESSAGE } from './openingWriterNotes';
import {
  runWriterTurnWithFightRetry,
  sealPostWriterProse,
  writerDraftProblems,
} from './writerTurn';
import { parsePlayerIntent } from './intentParser';
import type { GameState } from './types';

function draftCheck(state: GameState, playerInput: string, engineFact = `${playerInput}.`) {
  return {
    state,
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact,
    previousGm: '',
  };
}

function eddaState(): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, 'soak100j-edda') as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Greyhollow Inn',
    turn: 97,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Edda Marl'], props: [], lastBeat: '', updatedTurn: 97 },
    npcMemories: [{
      npcId: 'edda-marl',
      npcName: 'Edda Marl',
      disposition: 'neutral',
      facts: [],
      lastSeenTurn: 97,
      location: 'Greyhollow Inn',
      met: true,
    }],
  } as GameState;
}

function litrpgState(): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, 'soak100j-litrpg') as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'summoned-pact',
    currentLocation: 'Spire Gate Plaza',
    turn: 10,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 10 },
  } as GameState;
}

function fleeState(): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, 'soak100j-flee') as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Overgrown Station',
    turn: 71,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 71 },
    activeEncounter: { name: 'Tincture Thug', hp: 6, maxHp: 6 },
    inventory: [{ id: 'shortsword', name: 'Worn Iron Shortsword', quantity: 1 }],
  } as GameState;
}

function forgePraiseState(): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, 'soak100j-forge') as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Ash Hall',
    turn: 85,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: ['Col'], props: [], lastBeat: '', updatedTurn: 85 },
    inventory: [],
    npcMemories: [{
      npcId: 'col',
      npcName: 'Col',
      disposition: 'neutral',
      facts: [],
      lastSeenTurn: 85,
      location: 'Ash Hall',
      met: true,
    }],
  } as GameState;
}

describe('1 — an NPC cannot act on themselves', () => {
  it('Edda Marl stepped up to Edda Marl fails the draft', () => {
    const state = eddaState();
    const prose = 'Edda Marl stepped up to Edda Marl and looked at Edda Marl. The inn stayed quiet.';
    const looked = 'Then Edda Marl looked at Edda Marl across the table. Jax waited.';
    const spoke = 'At the bar Edda Marl spoke to Edda Marl and then sat down. The fire held.';
    expect(writerDraftProblems(prose, draftCheck(state, 'Look around')).join(' ')).toMatch(/actor|self|Edda|subject/i);
    expect(writerDraftProblems(looked, draftCheck(state, 'Look around')).join(' ')).toMatch(/actor|self|Edda|subject/i);
    expect(writerDraftProblems(spoke, draftCheck(state, 'Look around')).join(' ')).toMatch(/actor|self|Edda|subject/i);
  });
});

describe('2 — a lowercase fragment and a missing space after a stop are cleaned', () => {
  it('to take. the board and hand.Climber fail, then the sealed page is whole', () => {
    const state = litrpgState();
    const fragment = 'Jax reached out to take. the board and said nothing. The plaza stayed open.';
    const glued = "Jax lifted a hand.Climber's mark showed on the stone. The gate stayed shut.";
    expect(writerDraftProblems(fragment, draftCheck(state, 'Look around')).join(' ')).toMatch(/fragment|lowercase|board|malformed/i);
    expect(writerDraftProblems(glued, draftCheck(state, 'Look around')).join(' ')).toMatch(/space|period|stop|Climber|malformed/i);
    const sealedFragment = sealPostWriterProse(state, fragment, 'Look around').prose;
    const sealedGlued = sealPostWriterProse(state, glued, 'Look around').prose;
    expect(sealedFragment).not.toMatch(/\.\s+the board/i);
    expect(sealedGlued).toMatch(/hand\. Climber/);
    expect(sealedGlued).not.toMatch(/hand\.Climber/);
  });
});

describe('3 — a flee turn cannot swing, and an NPC cannot praise ungrounded work', () => {
  it('Try to flee rejects a sword swing, and Col cannot praise a forged piece Jax never made', async () => {
    const flee = fleeState();
    const swing = 'Jax swung the Worn Iron Shortsword at Tincture Thug. The thug stumbled back and ran off.';
    expect(writerDraftProblems(swing, draftCheck(flee, 'Try to flee', 'Jax fled. Outcome: escaped.')).join(' ')).toMatch(/flee|swing|struck|escape|ran off/i);
    const kept = await runWriterTurnWithFightRetry({
      firstRaw: 'Jax broke away from Tincture Thug and left the station. The platform stayed empty.',
      packet: buildCompletedEventPacket(flee, 'Try to flee'),
      check: draftCheck(flee, 'Try to flee', 'Jax fled. Outcome: escaped.'),
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(kept.prose.trim().length).toBeGreaterThan(24);
    expect(kept.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(kept.prose).toMatch(/broke away/);

    const praise = forgePraiseState();
    const piece = 'Col held the forged piece and said the temper\'s uneven. Jax waited by the bare bench.';
    const joins = 'Col looked at the work you showed me and said your joins hold. The hall stayed quiet.';
    expect(writerDraftProblems(piece, draftCheck(praise, 'Look around')).join(' ')).toMatch(/forged|work|temper|joins|invent|item/i);
    expect(writerDraftProblems(joins, draftCheck(praise, 'Look around')).join(' ')).toMatch(/forged|work|temper|joins|invent|item/i);
  });
});
