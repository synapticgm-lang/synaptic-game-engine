/**
 * 100-turn soak pass 13. Memory notes, name scrubbing, travel origin, and speaker truth.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import { inventedPersonName, proseBreaksMechanicalTruth, proseReversesTravel } from '../game/completedEventPacket';
import { syncSheetToMovedHere } from '../game/locationMemory';
import { sealPostWriterProse, writerDraftProblems } from '../game/writerTurn';
import { parsePlayerIntent } from '../game/intentParser';
import type { GameState } from '../game/types';

function draftCheck(state: GameState, playerInput: string, engineFact = `${playerInput}.`, priorState?: GameState) {
  return {
    state,
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact,
    previousGm: '',
    priorState,
  };
}

function baseState(mode: 'litrpg' | 'rpg' | 'dnd', seed: string): GameState {
  const base = createInitialState('Jax', mode, undefined, seed) as GameState;
  return {
    ...base,
    engineMode: mode,
    campaignBibleId: mode === 'dnd' ? 'cursed-keep' : 'summoned-pact',
    currentLocation: mode === 'dnd' ? 'Greyhollow Inn' : 'Spire Gate Plaza',
    turn: 12,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Faye Hart'], props: [], lastBeat: '', updatedTurn: 12 },
    npcMemories: [{
      npcId: 'faye-hart',
      npcName: 'Faye Hart',
      disposition: 'neutral',
      facts: ['Lowgate keeps its gate shut after dusk.'],
      lastSeenTurn: 12,
      location: mode === 'dnd' ? 'Greyhollow Inn' : 'Spire Gate Plaza',
      met: true,
    }],
  } as GameState;
}

describe('1 — internal memory notes never become speech or tells', () => {
  it('Talk and Read fallbacks refuse bookkeeping notes', () => {
    const state = {
      ...baseState('rpg', 'soak100m-memory'),
      currentLocation: 'Ash Hall',
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Nessa Tew'], props: [], lastBeat: '', updatedTurn: 12 },
      npcMemories: [{
        npcId: 'nessa-tew',
        npcName: 'Nessa Tew',
        disposition: 'neutral',
        facts: ['Introduced in play T2', 'Seen in play T14', 'Treated kindly (T58)', 'Talked / asked (T3)', 'Bible roster: informant.'],
        lastSeenTurn: 12,
        location: 'Ash Hall',
        met: true,
      }],
    } as GameState;
    const spoken = 'Nessa Tew said, "Introduced in play T2." The hall stayed quiet.';
    expect(writerDraftProblems(spoken, draftCheck(state, 'Talk to Nessa Tew')).join(' ')).toMatch(/memory|Introduced|talk|answer/i);
    const sealedTalk = sealPostWriterProse(state, spoken, 'Talk to Nessa Tew').prose;
    expect(sealedTalk).not.toMatch(/Introduced in play|Seen in play|Treated kindly|Talked \/ asked|Bible roster|T2|T14|T58|T3/);
    expect(sealedTalk).not.toMatch(/I am still here at/i);
    expect(sealedTalk.trim().length).toBeGreaterThan(12);

    const tell = 'Nessa Tew showed a clear tell: Bible roster: informant. The hall stayed quiet.';
    expect(writerDraftProblems(tell, draftCheck({
      ...state,
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 10, outcome: 'success' },
    }, 'Read Nessa Tew', 'Insight succeeded.')).join(' ')).toMatch(/memory|Bible|read|tell/i);
    const sealedRead = sealPostWriterProse({
      ...state,
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 10, outcome: 'success' },
    }, tell, 'Read Nessa Tew').prose;
    expect(sealedRead).not.toMatch(/Bible roster|Introduced in play|Seen in play|Treated kindly|Talked \/ asked|showed a clear tell/i);
    expect(sealedRead.trim().length).toBeGreaterThan(12);
  });
});

describe('2 — the name scrubber keeps items and places, and still catches Elric Frost', () => {
  it('Worn Iron Shortsword and Side Chapel stay intact, and Elric Frost is replaced', () => {
    const state = {
      ...baseState('litrpg', 'soak100m-cast'),
      inventory: [{ id: 'sword', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common' as const }],
      places: [{ id: 'side-chapel', name: 'Side Chapel' }],
    } as GameState;
    const swing = 'Jax swung the Worn Iron Shortsword at the air. The plaza stayed open.';
    expect(inventedPersonName(state, swing)).toBe('');
    expect(sealPostWriterProse(state, swing, 'Look around').prose).toMatch(/Worn Iron Shortsword/);
    expect(sealPostWriterProse(state, swing, 'Look around').prose).not.toMatch(/the the/);

    const chapel = 'Jax walked toward the Side Chapel of the keep. The stones stayed cold.';
    expect(inventedPersonName(state, chapel)).toBe('');
    expect(sealPostWriterProse(state, chapel, 'Look around').prose).toMatch(/Side Chapel/);
    expect(sealPostWriterProse(state, chapel, 'Look around').prose).not.toMatch(/the the other figure/);

    const blocked = 'Elric Frost blocked the way forward. The roadside stayed quiet.';
    const watched = 'Elric Frost watched from the roadside, arms crossed. Jax waited.';
    const fromFrost = 'They watched from Elric Frost. The lane stayed narrow.';
    expect(inventedPersonName(state, blocked)).toBe('Elric Frost');
    expect(inventedPersonName(state, watched)).toBe('Elric Frost');
    expect(inventedPersonName(state, fromFrost)).toBe('Elric Frost');
    expect(inventedPersonName({ ...state, places: [{ name: 'Frost' }] } as GameState, blocked)).toBe('Elric Frost');
    expect(writerDraftProblems(blocked, draftCheck(state, 'Look around')).join(' ')).toMatch(/Elric|cast/i);
    expect(sealPostWriterProse(state, blocked, 'Look around').prose).not.toMatch(/Elric Frost/);
    expect(sealPostWriterProse(state, watched, 'Look around').prose).not.toMatch(/Elric Frost/);
    expect(sealPostWriterProse(state, fromFrost, 'Look around').prose).not.toMatch(/Elric Frost/);
  });
});

describe('3 — travel origin stays distinct from the destination', () => {
  it('from === to, a wrong origin, and an adjective departure fail and seal clean', () => {
    const moved = syncSheetToMovedHere({
      ...baseState('litrpg', 'soak100m-sheet'),
      currentLocation: 'Ranking Board',
      locationSheet: { name: 'Ranking Board', interactables: [], exits: [], presentNpcIds: [] },
    } as GameState, 'Spire Gate Plaza');
    expect(moved.previousLocationSheet?.name).toBe('Spire Gate Plaza');

    const same = {
      ...baseState('litrpg', 'soak100m-same'),
      currentLocation: 'Ranking Board',
      previousLocationSheet: { name: 'Spire Gate Plaza' },
      circling: { stale: {}, lastProgressTurn: 8, prevPlace: 'Spire Gate Plaza', lastLocation: 'Ranking Board', movedTurn: 8 },
      turn: 8,
    } as GameState;
    const loop = 'They set out from Ranking Board, aiming for the Ranking Board. The hall stayed quiet.';
    expect(proseReversesTravel(same, loop)).toBe(true);
    expect(writerDraftProblems(loop, draftCheck(same, 'Walk on', 'Arrived at Ranking Board.')).join(' ')).toMatch(/travel|Ranking|direction/i);
    expect(sealPostWriterProse(same, loop, 'Walk on').prose).not.toMatch(/set out from Ranking Board, aiming for the Ranking Board/);

    const wrong = {
      ...same,
      turn: 46,
      currentLocation: 'Floor 1 Antechamber',
      previousLocationSheet: { name: 'Spire Gate Plaza' },
      circling: { stale: {}, lastProgressTurn: 46, prevPlace: 'Spire Gate Plaza', lastLocation: 'Floor 1 Antechamber', movedTurn: 46 },
    } as GameState;
    const origin = 'They set out from Floor 1 Antechamber. The hall stayed dark.';
    expect(proseReversesTravel(wrong, origin)).toBe(true);
    expect(sealPostWriterProse(wrong, origin, 'Walk on').prose).not.toMatch(/set out from Floor 1 Antechamber/);

    const stayed = {
      ...baseState('litrpg', 'soak100m-plaza'),
      turn: 49,
      currentLocation: 'the back streets',
      previousLocationSheet: { name: 'Spire Gate Plaza' },
      circling: { stale: {}, lastProgressTurn: 49, prevPlace: 'Spire Gate Plaza', lastLocation: 'the back streets', movedTurn: 40 },
    } as GameState;
    const plaza = 'Jax left the lit-up Plaza. The lane stayed narrow.';
    expect(proseReversesTravel(stayed, plaza)).toBe(true);
    expect(sealPostWriterProse(stayed, plaza, 'Look around').prose).not.toMatch(/left the lit-up Plaza/);
  });
});

describe('4 — speaker, mechanical truth, meta, and failed persuasion stay locked', () => {
  it('self-address, a player question, a false bag claim, a new player, and a failed vouch fail and seal clean', () => {
    const talk = {
      ...baseState('rpg', 'soak100m-voice'),
      currentLocation: 'Ash Hall',
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Dara Hollin', 'Col Elder'], props: [], lastBeat: '', updatedTurn: 99 },
      npcMemories: [
        { npcId: 'dara', npcName: 'Dara Hollin', disposition: 'neutral', facts: ['The forge stays hot after dusk.'], lastSeenTurn: 99, location: 'Ash Hall', met: true },
        { npcId: 'col', npcName: 'Col Elder', disposition: 'neutral', facts: ['The shop stays open until dusk.'], lastSeenTurn: 82, location: 'Ash Hall', met: true },
      ],
    } as GameState;
    const question = 'Dara Hollin said, "Am I a blacksmith yet?" The forge stayed hot.';
    expect(writerDraftProblems(question, draftCheck(talk, 'Talk to Dara Hollin Am I a blacksmith yet?')).join(' ')).toMatch(/voice|question|player/i);
    expect(sealPostWriterProse(talk, question, 'Talk to Dara Hollin Am I a blacksmith yet?').prose).not.toMatch(/Am I a blacksmith yet/);

    const self = 'Col Elder said, "The shop\'s still waiting, Col. I\'ll mind it." The hall stayed quiet.';
    expect(writerDraftProblems(self, draftCheck(talk, 'Talk to Col Elder')).join(' ')).toMatch(/voice|Col|themselves/i);
    expect(sealPostWriterProse(talk, self, 'Talk to Col Elder').prose).not.toMatch(/waiting, Col/);

    const floor = {
      ...baseState('litrpg', 'soak100m-floor'),
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hale'], props: [], lastBeat: '', updatedTurn: 99 },
      npcMemories: [{ npcId: 'hale', npcName: 'Hale', disposition: 'neutral', facts: ['The stair stays open after dusk.'], lastSeenTurn: 99, location: 'Spire Gate Plaza', met: true }],
    } as GameState;
    const hale = 'Hale said, "What floor am I on? What is left to beat?" The plaza stayed open.';
    expect(writerDraftProblems(hale, draftCheck(floor, 'Talk to Hale What floor am I on?')).join(' ')).toMatch(/voice|question|player/i);
    expect(sealPostWriterProse(floor, hale, 'Talk to Hale What floor am I on?').prose).not.toMatch(/What floor am I on/);

    const faye = baseState('dnd', 'soak100m-faye');
    const greet = 'Faye Hart said, "Good to see you again, Faye." The inn stayed quiet.';
    expect(sealPostWriterProse(faye, greet, 'Talk to Faye Hart').prose).not.toMatch(/again, Faye/);

    const baroness = {
      ...baseState('dnd', 'soak100m-baroness'),
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Baroness Mirelle'], props: [], lastBeat: '', updatedTurn: 84 },
      npcMemories: [{ npcId: 'mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['The hall stays open after dusk.'], lastSeenTurn: 84, location: 'Greyhollow Inn', met: true }],
    } as GameState;
    const vouchSelf = 'Baroness Mirelle said, "I will tell her you are earnest." The inn stayed quiet.';
    expect(writerDraftProblems(vouchSelf, draftCheck(baroness, 'Talk to Baroness Mirelle')).join(' ')).toMatch(/voice|themselves|tell her/i);
    expect(sealPostWriterProse(baroness, vouchSelf, 'Talk to Baroness Mirelle').prose).not.toMatch(/tell her you are earnest/);

    const points = {
      ...baseState('litrpg', 'soak100m-points'),
      character: { ...baseState('litrpg', 'soak100m-points').character, name: 'Jax', level: 2, statAllocations: [] },
    } as GameState;
    const none = 'No new points waited there. Jax checked the board.';
    expect(proseBreaksMechanicalTruth(points, points, none)).toBe(true);
    expect(sealPostWriterProse(points, none, 'Look around').prose).not.toMatch(/No new points waited/);

    const vial = {
      ...baseState('litrpg', 'soak100m-vial'),
      inventory: [{ id: 'draught', name: 'Minor Healing Draught', quantity: 3, rarity: 'Common' as const }],
    } as GameState;
    const empty = 'Jax touched the small glass vial at their belt. It was empty. The plaza stayed open.';
    expect(proseBreaksMechanicalTruth(vial, vial, empty)).toBe(true);
    expect(sealPostWriterProse(vial, empty, 'Look around').prose).not.toMatch(/It was empty/);

    const craft = {
      ...baseState('rpg', 'soak100m-craft'),
      currentLocation: 'Ash Hall',
    } as GameState;
    const praise = 'Dara said, "That\'s a decent job." The forge stayed hot.';
    expect(proseBreaksMechanicalTruth(craft, craft, praise)).toBe(true);
    expect(sealPostWriterProse(craft, praise, 'Look around').prose).not.toMatch(/decent job/);

    const social = {
      ...baseState('dnd', 'soak100m-social'),
      lastCheckResult: { label: 'Persuasion', d20s: [4], kept: 4, advState: 'normal', mods: [], total: 4, dc: 12, outcome: 'failure' },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Bertil'], props: [], lastBeat: '', updatedTurn: 34 },
      npcMemories: [{ npcId: 'bertil', npcName: 'Bertil', disposition: 'neutral', facts: ['The moot stays closed until dusk.'], lastSeenTurn: 34, location: 'Greyhollow Inn', met: true }],
    } as GameState;
    const agree = 'Bertil said, "I\'ll put in a word at the Moot." The inn stayed quiet.';
    expect(writerDraftProblems(agree, draftCheck(social, 'Talk to Bertil', 'Persuasion check failed.')).join(' ')).toMatch(/social|persuasion|vouch|word/i);
    expect(sealPostWriterProse(social, agree, 'Talk to Bertil').prose).not.toMatch(/put in a word/);

    const meta = 'Kellan Hart said, "There are whispers about a new player." The hall stayed quiet.';
    expect(writerDraftProblems(meta, draftCheck(talk, 'Talk to Kellan Hart')).join(' ')).toMatch(/meta|player/i);
    expect(sealPostWriterProse(talk, meta, 'Talk to Kellan Hart').prose).not.toMatch(/new player/);
  });
});
