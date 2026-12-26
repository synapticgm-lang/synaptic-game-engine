/**
 * 100-turn soak pass 16. Road leaders leave after victory, panel spends land, and leftover leaks stay off.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import { isLedgerReadAction } from '../game/completedEventPacket';
import { proseBreaksMechanicalTruth, prosePraisesUngroundedCraft, proseReversesTravel, scrubInventedPersonNames } from '../game/completedEventPacket';
import { peopleHere } from '../game/scenePresence';
import { presentNpcRecords } from '../game/npcRecords';
import { settleStatPoints, unspentStatPoints } from '../game/rules/abilityPoints';
import { resolveTypedFreeText } from '../game/typedFreeText';
import { roadLeaderIntroduced, roadMeetingRef, settleRoadMeeting } from '../game/travelJourney';
import { collectSceneAffordances } from '../game/sceneAffordances';
import { STORYTELLER_RETRY_MESSAGE } from '../game/openingWriterNotes';
import {
  runWriterTurnWithFightRetry,
  sealPostWriterProse,
  writerDraftProblems,
} from '../game/writerTurn';
import { buildCompletedEventPacket, formatWriterFacingEvent } from '../game/completedEventPacket';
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
    campaignBibleId: mode === 'dnd' ? 'cursed-keep' : mode === 'rpg' ? 'embercourt-oath' : 'summoned-pact',
    currentLocation: mode === 'dnd' ? 'Greyhollow Inn' : mode === 'rpg' ? 'Ash Hall' : 'Floor 2 Stair',
    turn: 64,
    character: {
      ...base.character,
      name: 'Jax',
      level: 2,
      statAllocations: [],
      attributes: { STR: 14, DEX: 12, CON: 14, INT: 12, WIS: 10, CHA: 10 },
    },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hale', 'Kellan Hart', 'Bertil'], props: [], lastBeat: '', updatedTurn: 64 },
    npcMemories: [
      { npcId: 'hale', npcName: 'Hale', disposition: 'neutral', facts: ['The stair stays open after dusk.'], lastSeenTurn: 64, location: 'Floor 2 Stair', met: true },
      { npcId: 'kellan', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['The ash door stays barred after dusk.'], lastSeenTurn: 64, location: 'Ash Hall', met: true },
      { npcId: 'bertil', npcName: 'Bertil', disposition: 'neutral', facts: ['The moot stays closed until dusk.'], lastSeenTurn: 64, location: 'Greyhollow Inn', met: true },
    ],
  } as GameState;
}

const T64 = 'I check my System panel for unspent stat points and put them into Constitution, then check my new HP.';

describe('1 — a beaten anonymous thug leader leaves the living cast', () => {
  it('victory drops Elric Frost and Wymark Elder, and the writer is not handed an unintroduced name', () => {
    const road = {
      ...baseState('litrpg', 'soak100p-thugs'),
      currentLocation: 'the road',
      turn: 78,
      journey: {
        from: 'Floor 1 Antechamber',
        to: 'Spire Gate Plaza',
        legsDone: 1,
        legsTotal: 3,
        encounter: { kind: 'thugs', level: 2, stretch: 1, dangerous: false, count: 4, name: 'Elric Frost' },
      },
      npcMemories: [
        { npcId: 'elric', npcName: 'Elric Frost', disposition: 'hostile', facts: [], lastSeenTurn: 77, location: 'the road', met: true },
      ],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Elric Frost', 'the thugs'], props: [], lastBeat: '', updatedTurn: 78 },
      log: [{ turn: 77, role: 'gm', content: 'A man and four thugs stepped onto the road.', timestamp: 1 }],
    } as GameState;
    expect(roadLeaderIntroduced(road, 'Elric Frost')).toBe(false);
    const won = settleRoadMeeting(road, 'victory');
    expect(won.defeatedFoes?.some((n) => /Elric Frost/i.test(n))).toBe(true);
    expect(peopleHere(won).join(' ')).not.toMatch(/Elric Frost/);
    expect(presentNpcRecords(won).map((m) => m.npcName).join(' ')).not.toMatch(/Elric Frost/);
    const beaten = { ...won, turn: 78, journey: { ...won.journey!, encounter: { ...won.journey!.encounter!, closedTurn: 78, engaged: true } } } as GameState;
    const ref = roadMeetingRef(beaten);
    expect(ref?.display ?? '').not.toMatch(/Elric Frost/);
    expect(ref?.note ?? '').not.toMatch(/Elric Frost/);
    const sealed = sealPostWriterProse(beaten, 'Elric Frost watched from a few paces away, arms crossed. The road stayed quiet.', 'Look around').prose;
    expect(sealed).not.toMatch(/Elric Frost/);

    const elder = {
      ...road,
      turn: 96,
      journey: { ...road.journey!, encounter: { kind: 'thugs', level: 2, stretch: 2, dangerous: false, count: 3, name: 'Wymark Elder' } },
      npcMemories: [{ npcId: 'wymark', npcName: 'Wymark Elder', disposition: 'hostile', facts: [], lastSeenTurn: 95, location: 'the road', met: true }],
      log: [{ turn: 95, role: 'gm', content: 'A man stepped out with his crew.', timestamp: 1 }],
    } as GameState;
    const elderWon = settleRoadMeeting(elder, 'victory');
    expect(peopleHere(elderWon).join(' ')).not.toMatch(/Wymark Elder/);
    expect(sealPostWriterProse(elderWon, 'Wymark Elder kept his distance as he watched the last of his crew fall. The road stayed quiet.', 'Look around').prose).not.toMatch(/Wymark Elder/);
  });
});

describe('2 — a panel line that spends Constitution actually spends', () => {
  it('the live T64 sentence spends the waiting point and keeps the remaining count exact', () => {
    const state = baseState('litrpg', 'soak100p-con');
    expect(unspentStatPoints(state)).toBe(1);
    expect(isLedgerReadAction(T64)).toBe(false);
    const typed = resolveTypedFreeText(state, T64);
    expect(typed.receipts.join(' ')).not.toMatch(/^done: system readout$/);
    const settledOnce = settleStatPoints(typed.state ?? state, T64);
    expect(settledOnce.state.character.attributes.CON).toBe(15);
    expect(unspentStatPoints(settledOnce.state)).toBe(0);
    const settled = settleStatPoints(state, T64);
    expect(settled.settled).toBe(true);
    expect(settled.state.character.attributes.CON).toBe(15);
    expect(settled.fact ?? '').toMatch(/1 unspent|0 unspent|CON/i);

    const two = {
      ...state,
      character: { ...state.character, level: 3, statAllocations: [] },
    } as GameState;
    expect(unspentStatPoints(two)).toBe(2);
    const once = settleStatPoints(two, 'spend stat points on Strength');
    expect(once.state.character.attributes.STR).toBe(15);
    expect(unspentStatPoints(once.state)).toBe(1);
    expect(once.fact ?? '').toMatch(/1 unspent stat point remains/);
    expect(proseBreaksMechanicalTruth(two, once.state, 'The free points dropped to zero.')).toBe(true);
  });
});

describe('3 — a usable HTTP 200 draft never becomes Try again', () => {
  it('offer-repair and Talk keep a sealed page and a usable draft', async () => {
    const road = {
      ...baseState('rpg', 'soak100p-retry'),
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Col Elder', 'Kellan Hart'], props: [], lastBeat: '', updatedTurn: 31 },
      npcMemories: [
        { npcId: 'col', npcName: 'Col Elder', disposition: 'neutral', facts: ['The hall forge stays cold until dusk.'], lastSeenTurn: 31, location: 'Ash Hall', met: true },
        { npcId: 'kellan', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['The ash door stays barred after dusk.'], lastSeenTurn: 31, location: 'Ash Hall', met: true },
      ],
    } as GameState;
    const offer = 'Jax offered to repair the dull blade for Col Elder. The hall stayed quiet.';
    const keptOffer = await runWriterTurnWithFightRetry({
      firstRaw: offer,
      packet: buildCompletedEventPacket(road, 'Offer to repair a dull blade for Col Elder', { typed: true }),
      check: draftCheck(road, 'Offer to repair a dull blade for Col Elder'),
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(keptOffer.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(keptOffer.prose.trim().length).toBeGreaterThan(24);
    expect(sealPostWriterProse(road, offer, 'Offer to repair a dull blade for Col Elder').prose.trim().length).toBeGreaterThan(24);

    const talk = 'Kellan Hart said, "The ash door leads down to the chapel stair." The hall stayed quiet.';
    const keptTalk = await runWriterTurnWithFightRetry({
      firstRaw: talk,
      packet: buildCompletedEventPacket(road, 'Talk to Kellan Hart', { typed: true }),
      check: draftCheck(road, 'Talk to Kellan Hart'),
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(keptTalk.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(keptTalk.prose).toMatch(/ash door stays barred after dusk/i);
    expect(keptTalk.prose).not.toMatch(/chapel stair/i);
  });
});

describe('4 — the player is never an NPC, and stranger repair stays grammatical', () => {
  it('Talk to Jax never appears, and The stranger is never prefixed onto a known name or noun phrase', () => {
    const road = {
      ...baseState('rpg', 'soak100p-jax'),
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Jax', 'Kellan Hart'], props: [], lastBeat: '', updatedTurn: 49 },
      npcMemories: [
        { npcId: 'jax', npcName: 'Jax', disposition: 'neutral', facts: [], lastSeenTurn: 49, location: 'Ash Hall', met: true },
        { npcId: 'kellan', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['The ash door stays barred after dusk.'], lastSeenTurn: 49, location: 'Ash Hall', met: true },
        { npcId: 'alden', npcName: 'Alden Hollin', disposition: 'neutral', facts: [], lastSeenTurn: 49, location: 'Ash Hall', met: true },
      ],
    } as GameState;
    expect(peopleHere(road).map((n) => n.toLowerCase())).not.toContain('jax');
    expect(presentNpcRecords(road).map((m) => m.npcName.toLowerCase())).not.toContain('jax');
    expect(collectSceneAffordances(road).map((c) => c.label).join(' ')).not.toMatch(/Talk to Jax|Read Jax/);

    const doors = scrubInventedPersonNames(road, 'Mira Vale, the heavy stone doors of the side chapel stood partly open.');
    expect(doors).not.toMatch(/The stranger,/);
    expect(doors).toMatch(/heavy stone doors/i);
    const alden = scrubInventedPersonNames(road, 'Mira Vale, Alden Hollin nodded once.');
    expect(alden).not.toMatch(/The stranger,/);
    expect(alden).toMatch(/Alden Hollin nodded once/);
  });
});

describe('5 — an NPC never speaks the player\'s own line', () => {
  it('offer, teach, word, and vouch lines stay out of NPC mouths', () => {
    const road = baseState('rpg', 'soak100p-echo');
    const cases: Array<[string, string]> = [
      ['Offer to trade labor for a lesson.', 'Col Elder said, "I\'ll trade labor for lesson, if you\'ll have me." The hall stayed quiet.'],
      ['Court oaths don\'t interest me. I want to learn smithing. Will you teach me, or won\'t you?', 'Kellan Hart said, "Court oaths don\'t interest me. I want to learn smithing. Will you teach me, or won\'t you?" The hall stayed quiet.'],
      ['Your word is safe with me. I just need to know who I\'m looking for.', 'Bertil said, "Your word is safe with me. I just need to know who I\'m looking for." The inn stayed quiet.'],
      ['I appreciate the help earlier. Would you be willing to put in a word for me?', 'Kellan Hart said, "I appreciate the help earlier. Would you be willing to put in a word for me?" The hall stayed quiet.'],
    ];
    for (const [asked, line] of cases) {
      expect(writerDraftProblems(line, draftCheck(road, asked)).join(' ')).toMatch(/voice|player|question|line/i);
      const sealed = sealPostWriterProse(road, `${line} Kellan Hart said, "The ash door stays barred after dusk."`, asked).prose;
      expect(sealed).not.toMatch(/trade labor for lesson|Will you teach me|who I'm looking for|put in a word for me/i);
    }
  });
});

describe('6 — Read tells, travel, forge praise, and time of day stay grounded', () => {
  it('raw manner fragments, dangling said, reversed arrival, forge praise, and clock drift leave the page', () => {
    const table = {
      ...baseState('dnd', 'soak100p-read'),
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 10, outcome: 'success' },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Baroness Mirelle'], props: [], lastBeat: '', updatedTurn: 17, timeOfDay: 'dawn' },
      npcMemories: [{ npcId: 'mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['Manner: informant'], lastSeenTurn: 17, location: 'Greyhollow Inn', met: true }],
    } as GameState;
    const leak = 'Baroness Mirelle showed a clear tell: a informant manner. The inn stayed quiet.';
    expect(writerDraftProblems(leak, draftCheck(table, 'Read Baroness Mirelle', 'Insight succeeded.')).join(' ')).toMatch(/read|manner|tell/i);
    expect(sealPostWriterProse(table, leak, 'Read Baroness Mirelle').prose).not.toMatch(/a informant manner|cowardly manner/i);
    expect(sealPostWriterProse(table, 'Baroness Mirelle said, "a cowardly manner." The inn stayed quiet.', 'Talk to Baroness Mirelle').prose).not.toMatch(/cowardly manner/i);
    expect(sealPostWriterProse(table, 'Baroness Mirelle said, softly past the ford\'s green stones. The inn stayed quiet.', 'Talk to Baroness Mirelle').prose).not.toMatch(/said,\s*softly past/i);

    const first = sealPostWriterProse(table, 'The inn stayed quiet.', 'Read Baroness Mirelle').prose;
    expect(first).not.toMatch(/kept one shoulder turned away, a plain tell that the talk was not finished|a informant manner|cowardly manner/i);
    const bare = {
      ...table,
      npcMemories: [{ npcId: 'mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: [], lastSeenTurn: 17, location: 'Greyhollow Inn', met: true }],
    } as GameState;
    const bareFirst = sealPostWriterProse(bare, 'The inn stayed quiet.', 'Read Baroness Mirelle').prose;
    const bareSecond = sealPostWriterProse({ ...bare, turn: 18 } as GameState, 'The inn stayed quiet.', 'Read Baroness Mirelle').prose;
    expect(bareFirst).not.toMatch(/kept one shoulder turned away, a plain tell that the talk was not finished/);
    expect(bareSecond).not.toMatch(/kept one shoulder turned away, a pause before answering|held the pause a beat longer/i);

    const travel = {
      ...baseState('litrpg', 'soak100p-travel'),
      currentLocation: 'Spire Gate Plaza',
      previousLocationSheet: { name: 'Floor 1 Antechamber' },
      circling: { movedTurn: 51, prevPlace: 'Floor 1 Antechamber' },
      turn: 51,
      journey: { from: 'Floor 1 Antechamber', to: 'Spire Gate Plaza', origin: 'Floor 1 Antechamber', legsDone: 3, legsTotal: 3 },
    } as GameState;
    const reversed = 'Jax left the noise of Spire Gate Plaza behind. The plaza opened ahead.';
    expect(proseReversesTravel(travel, reversed)).toBe(true);
    expect(sealPostWriterProse(travel, reversed, 'Walk on').prose).not.toMatch(/left the noise of Spire Gate Plaza behind/i);

    const forge = baseState('rpg', 'soak100p-forge');
    const praise = 'Lisle said, "You\'ve got steady hands and you treat hot metal with respect." The hall stayed quiet.';
    expect(prosePraisesUngroundedCraft(forge, praise)).toBe(true);
    expect(sealPostWriterProse(forge, praise, 'Talk to Lisle').prose).not.toMatch(/steady hands|hot metal/i);

    const dawn = { ...table, sceneFacts: { ...table.sceneFacts!, timeOfDay: 'dawn' } } as GameState;
    expect(formatWriterFacingEvent(buildCompletedEventPacket(dawn, 'Look around'))).toMatch(/TIME: it is dawn/);
    expect(sealPostWriterProse(dawn, 'The day\'s light began to fade over the inn. The yard stayed quiet.', 'Look around').prose).not.toMatch(/day's light began to fade/i);
    const night = { ...table, sceneFacts: { ...table.sceneFacts!, timeOfDay: 'night' } } as GameState;
    expect(sealPostWriterProse(night, 'Clouds moved to block the low sun. The yard stayed quiet.', 'Look around').prose).not.toMatch(/low sun/i);
    const morning = { ...table, sceneFacts: { ...table.sceneFacts!, timeOfDay: 'morning' } } as GameState;
    expect(sealPostWriterProse(morning, 'The day was getting late. The yard stayed quiet.', 'Look around').prose).not.toMatch(/day was getting late/i);
  });
});
