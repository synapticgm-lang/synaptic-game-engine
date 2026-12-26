/**
 * 100-turn soak pass 8. Four structural leaks from the straight-through 300-turn read of dfa63690.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { buildCompletedEventPacket, formatWriterFacingEvent } from './completedEventPacket';
import { isNonPersonNameToken } from './chromeAuthority';
import { canHarvestAsNamedPerson } from './entityRegistry';
import { harvestNarrativePeople } from './narrativeHarvest';
import { peopleHere } from './scenePresence';
import { presentNpcRecords } from './npcRecords';
import { closedUniverseFallbackChips } from './padUniverse';
import { finalSceneOptions } from './finalOptions';
import { STORYTELLER_RETRY_MESSAGE } from './openingWriterNotes';
import {
  runWriterTurnWithFightRetry,
  sealPostWriterProse,
  writerDraftProblems,
} from './writerTurn';
import { parsePlayerIntent } from './intentParser';
import type { GameState } from './types';

function draftCheck(state: GameState, playerInput: string) {
  return {
    state,
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact: `${playerInput}.`,
    previousGm: '',
  };
}

function talkState(who: string): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, `soak100h-talk-${who}`) as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Ash Hall',
    turn: 55,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'present', noise: 'quiet', present: [who], props: [], lastBeat: '', updatedTurn: 55 },
    npcMemories: [{
      npcId: who.toLowerCase().replace(/\s+/g, '-'),
      npcName: who,
      disposition: 'neutral',
      facts: [],
      lastSeenTurn: 55,
      location: 'Ash Hall',
      met: true,
    }],
  } as GameState;
}

function searchState(): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, 'soak100h-search') as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'summoned-pact',
    currentLocation: 'Greyhollow Inn',
    turn: 20,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 20 },
    inventory: [],
  } as GameState;
}

function neitherState(): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, 'soak100h-neither') as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Market stalls',
    turn: 63,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: {
      crowd: 'present',
      noise: 'quiet',
      present: ['Neither', 'Hale Oakley'],
      props: [],
      lastBeat: '',
      updatedTurn: 63,
    },
    npcMemories: [
      {
        npcId: 'neither',
        npcName: 'Neither',
        disposition: 'neutral',
        facts: [],
        lastSeenTurn: 63,
        location: 'Market stalls',
        met: true,
        present: true,
      },
      {
        npcId: 'hale-oakley',
        npcName: 'Hale Oakley',
        disposition: 'neutral',
        facts: [],
        lastSeenTurn: 63,
        location: 'Market stalls',
        met: true,
        present: true,
      },
    ],
  } as GameState;
}

function forgeState(): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, 'soak100h-forge') as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Ash Hall',
    turn: 40,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Kellan Hart'], props: [], lastBeat: '', updatedTurn: 40 },
    inventory: [],
    npcMemories: [{
      npcId: 'kellan-hart',
      npcName: 'Kellan Hart',
      disposition: 'neutral',
      facts: [],
      lastSeenTurn: 40,
      location: 'Ash Hall',
      met: true,
    }],
  } as GameState;
}

describe('1 — a usable HTTP 200 draft never becomes the storyteller retry page', () => {
  it('Talk to Nessa Tew and Search the area keep a non-empty page when rewrite returns nothing', async () => {
    const talk = talkState('Nessa Tew');
    const talkPage = 'Nessa Tew looked up from the bench. "The ledger is under the bench," she said. The hall stayed quiet.';
    const talkTurn = await runWriterTurnWithFightRetry({
      firstRaw: talkPage,
      packet: buildCompletedEventPacket(talk, 'Talk to Nessa Tew'),
      check: draftCheck(talk, 'Talk to Nessa Tew'),
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(talkTurn.prose.trim().length).toBeGreaterThan(24);
    expect(talkTurn.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(talkTurn.prose).toMatch(/Nessa Tew/);
    expect(talkTurn.prose).not.toMatch(/ledger is under the bench/);

    const search = searchState();
    const searchPage = 'Jax searched the quiet room and found only dust along the wall. The inn stayed still.';
    const searchTurn = await runWriterTurnWithFightRetry({
      firstRaw: searchPage,
      packet: buildCompletedEventPacket(search, 'Search the area'),
      check: draftCheck(search, 'Search the area'),
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(searchTurn.prose.trim().length).toBeGreaterThan(24);
    expect(searchTurn.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(searchTurn.prose).toMatch(/dust along the wall/);
  });

  it('Pass 7 leaks recover on the page instead of emptying a usable draft', async () => {
    const search = searchState();
    const leaked = 'Jax kept their eyes on the tall @Street. Hale Oakley Oakley waited by the gate. The game window showed a mark. The boards fell away. The boards fell away behind them.';
    const turn = await runWriterTurnWithFightRetry({
      firstRaw: leaked,
      packet: buildCompletedEventPacket(search, 'Search the area'),
      check: draftCheck(search, 'Search the area'),
      rewrite: async () => leaked,
      repair: async () => '',
    });
    expect(turn.prose.trim().length).toBeGreaterThan(24);
    expect(turn.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(turn.prose).not.toContain('@Street');
    expect(turn.prose).not.toMatch(/Oakley Oakley/);
    expect(turn.prose).not.toMatch(/game window/i);
  });
});

describe('2 — a function word never becomes a person or a person chip', () => {
  it('Neither stays a quantifier, not a Read / Talk / Ask target', () => {
    const state = neitherState();
    const page = 'Neither side gave ground. Hale Oakley watched the stalls.';
    expect(isNonPersonNameToken('Neither')).toBe(true);
    expect(isNonPersonNameToken('Either')).toBe(true);
    expect(isNonPersonNameToken('Someone')).toBe(true);
    expect(canHarvestAsNamedPerson('Neither', 'cursed-keep', ['Neither', 'Hale Oakley'])).toBe(false);
    const harvested = harvestNarrativePeople(state, page, 63);
    expect(harvested.people.map((n) => n.toLowerCase())).not.toContain('neither');
    expect((harvested.state.sceneFacts?.present ?? []).map((n) => n.toLowerCase())).not.toContain('neither');
    expect(peopleHere(state).map((n) => n.toLowerCase())).not.toContain('neither');
    expect(presentNpcRecords(state).map((m) => m.npcName.toLowerCase())).not.toContain('neither');
    const chips = [
      ...closedUniverseFallbackChips(state).map((c) => c.label),
      ...finalSceneOptions(state, []),
    ];
    expect(chips.some((label) => /\bNeither\b/.test(label))).toBe(false);
    expect(peopleHere(state)).toContain('Hale Oakley');
  });
});

describe('3 — a repeated clause anywhere on the page is dropped, and a broken connector is cleaned', () => {
  it('non-adjacent repeats and a dangling and-fragment fail, then the sealed page is whole', () => {
    const state = talkState('Edda Marl');
    const crops = 'The crops are black from the bottom up. Edda waited by the gate. The stall stayed quiet. The lane stayed dry. The crops are black from the bottom up. As for trust, I trust my own eyes.';
    const boards = 'The boards of the Ranking Board were behind them. Jax checked the rail. The hall stayed still. Dust hung in the air. The boards of the Ranking Board fell away behind them.';
    const fragment = 'The scrap was tucked there long ago and forgotten. and said nothing.';
    expect(writerDraftProblems(crops, draftCheck(state, 'Talk to Edda Marl')).join(' ')).toMatch(/repeat|echo|duplicate/i);
    expect(writerDraftProblems(boards, draftCheck(state, 'Look around')).join(' ')).toMatch(/repeat|echo|duplicate/i);
    expect(writerDraftProblems(fragment, draftCheck(state, 'Look around')).join(' ')).toMatch(/fragment|connector|and said/i);
    const sealedCrops = sealPostWriterProse(state, crops, 'Look around').prose;
    const sealedBoards = sealPostWriterProse(state, boards, 'Look around').prose;
    const sealedFragment = sealPostWriterProse(state, fragment, 'Look around').prose;
    expect((sealedCrops.match(/black from the bottom up/gi) ?? []).length).toBe(1);
    expect((sealedBoards.match(/Ranking Board/gi) ?? []).length).toBe(1);
    expect(sealedFragment).not.toMatch(/\.\s+and said nothing/i);
    expect(sealedFragment).toMatch(/forgotten/);
  });
});

describe('4 — a craft or offer of an unheld item is grounded in inventory and the room', () => {
  it('selling a forged knife or forging at an anvil is refused when Jax has neither', () => {
    const state = forgeState();
    const sell = 'I offer to sell or trade the knife I forged to Kellan';
    const forge = 'I forge an iron knife blade at the anvil';
    const sellFacing = formatWriterFacingEvent(buildCompletedEventPacket(state, sell));
    const forgeFacing = formatWriterFacingEvent(buildCompletedEventPacket(state, forge));
    expect(sellFacing).toMatch(/DO NOT invent items or tools/i);
    expect(sellFacing).toMatch(/no forged knife/i);
    expect(forgeFacing).toMatch(/DO NOT invent items or tools/i);
    expect(forgeFacing).toMatch(/anvil/i);
    expect(writerDraftProblems(
      'Jax hammered the horseshoe at the anvil and held up the finished knife. Kellan watched the sparks.',
      draftCheck(state, forge),
    ).join(' ')).toMatch(/invent|knife|anvil|forge|item/i);
  });
});
