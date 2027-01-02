/**
 * 100-turn soak pass 14. Keep usable drafts, stop canned Talk clobber, and close leftover leaks.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import { isTalkTurn } from '../game/actionResolution';
import { parsePlayerIntent } from '../game/intentParser';
import {
  buildCompletedEventPacket,
  checkPacketInvariants,
  proseBreaksMechanicalTruth,
  proseReversesTravel,
  resolveActionIdFromState,
} from '../game/completedEventPacket';
import { buildFactSheet } from '../game/factSheet';
import { isInternalMemoryNote, stripGeneratorTags } from '../game/npcRecords';
import { STORYTELLER_RETRY_MESSAGE } from '../game/openingWriterNotes';
import { settleStatPoints } from '../game/rules/abilityPoints';
import { commitTravel } from '../game/travelJourney';
import {
  runWriterTurn,
  runWriterTurnWithFightRetry,
  sealPostWriterProse,
  writerDraftProblems,
} from '../game/writerTurn';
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
    turn: 58,
    character: { ...base.character, name: 'Jax', level: 2, statAllocations: [] },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'present', noise: 'quiet', present: ['Hale', 'Kellan Hart', 'Lisle Tew'], props: [], lastBeat: '', updatedTurn: 58 },
    npcMemories: [
      { npcId: 'hale', npcName: 'Hale', disposition: 'neutral', facts: ['The stair stays open after dusk.'], lastSeenTurn: 58, location: 'Floor 2 Stair', met: true },
      { npcId: 'kellan', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['The ash door stays barred after dusk.'], lastSeenTurn: 58, location: 'Ash Hall', met: true },
      { npcId: 'lisle', npcName: 'Lisle Tew', disposition: 'neutral', facts: ['The chapel keeps its side door shut.'], lastSeenTurn: 58, location: 'Ash Hall', met: true },
    ],
  } as GameState;
}

const CLIMB = 'climb toward the next floor, look for the Floor Warden';
const CHARGE = 'charge the toughest monster';
const HUNT = 'push deeper, hunt the next monster';
const ATTACK = 'ready weapon, attack nearest hostile';
const SPEND = 'spend stat points on Constitution';
const REST = 'rest and keep watch';
const CANNED = /I am here at .+ and I can speak plainly|No one here answered/i;

describe('1 — a usable LitRPG draft never becomes the storyteller retry page', () => {
  it('climb and charge keep the HTTP 200 page even when Talk was mis-tagged', async () => {
    const state = baseState('litrpg', 'soak100n-retry');
    const climb = 'Jax climbed toward the next floor and looked for the Floor Warden. The stair stayed narrow.';
    const charge = 'Jax charged the toughest monster on the landing. The blow landed clean.';
    expect(isTalkTurn(CLIMB, { kind: 'talk', label: 'Talk', targets: [] })).toBe(false);
    expect(isTalkTurn(CHARGE, { kind: 'talk', label: 'Talk', targets: [] })).toBe(false);
    expect(writerDraftProblems(climb, { ...draftCheck(state, CLIMB), intent: { kind: 'talk', label: 'Talk', targets: [] } })).toEqual([]);
    const keptClimb = await runWriterTurnWithFightRetry({
      firstRaw: climb,
      packet: buildCompletedEventPacket(state, CLIMB, { typed: true }),
      check: { ...draftCheck(state, CLIMB), intent: { kind: 'talk', label: 'Talk', targets: [] } },
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(keptClimb.prose).toMatch(/climbed toward the next floor/i);
    expect(keptClimb.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(keptClimb.prose).not.toMatch(CANNED);
    expect(keptClimb.prose.trim().length).toBeGreaterThan(24);

    const keptCharge = await runWriterTurnWithFightRetry({
      firstRaw: charge,
      packet: buildCompletedEventPacket(state, CHARGE, { typed: true }),
      check: { ...draftCheck(state, CHARGE), intent: { kind: 'talk', label: 'Talk', targets: [] } },
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(keptCharge.prose).toMatch(/charged the toughest monster/i);
    expect(keptCharge.prose).not.toMatch(CANNED);
    expect(sealPostWriterProse(state, climb, CLIMB).prose).toMatch(/Floor Warden/);
    expect(sealPostWriterProse(state, '', CLIMB).prose).not.toMatch(CANNED);
    expect(sealPostWriterProse(state, '', CLIMB).prose).not.toMatch(/moment held without a new claim|question landed/i);
  });
});

describe('2 — Talk fallbacks never clobber a real turn or pick the wrong NPC', () => {
  it('non-Talk turns stay physical, and Talk binds the addressed speaker', () => {
    const state = baseState('rpg', 'soak100n-talk');
    for (const line of [HUNT, ATTACK, SPEND, REST, CLIMB, CHARGE]) {
      expect(isTalkTurn(line, { kind: 'talk', label: 'Talk', targets: [] })).toBe(false);
      const sealed = sealPostWriterProse(state, '', line).prose;
      expect(sealed).not.toMatch(CANNED);
      expect(sealed).not.toMatch(/waited\. .*said/i);
    }

    const asked = 'Ask Kellan Hart where the ash door leads.';
    const wrong = 'Lisle Tew said, "The chapel keeps its side door shut." The hall stayed quiet.';
    expect(isTalkTurn(asked, parsePlayerIntent(asked, state))).toBe(true);
    const sealedAsk = sealPostWriterProse(state, 'The hall stayed quiet.', asked).prose;
    expect(sealedAsk).toMatch(/Kellan Hart/i);
    expect(sealedAsk).not.toMatch(/Lisle Tew said/i);
    expect(sealedAsk).not.toMatch(/I am still here at/i);
    expect(sealedAsk).not.toMatch(CANNED);

    const promise = 'Kellan Hart said, "Here\'s what I can tell you," and looked away. The hall stayed quiet.';
    expect(writerDraftProblems(promise, draftCheck(state, asked)).join(' ')).toMatch(/promise|answer|talk|quote/i);
    const sealedPromise = sealPostWriterProse(state, promise, asked).prose;
    expect(sealedPromise).toMatch(/Kellan Hart said/i);
    expect(sealedPromise).not.toMatch(CANNED);
    expect(sealPostWriterProse(state, wrong, asked).prose).not.toMatch(CANNED);
  });
});

describe('3 — Read tells strip generator tags', () => {
  it('Flavour seed and Datasworn never reach the tell', () => {
    expect(isInternalMemoryNote('Flavour seed (Datasworn): Cowardly.')).toBe(true);
    expect(stripGeneratorTags('Flavour seed (Datasworn): Cowardly.')).toBe('Cowardly.');
    const state = {
      ...baseState('dnd', 'soak100n-tell'),
      currentLocation: 'Greyhollow Inn',
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 10, outcome: 'success' },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Baroness Mirelle'], props: [], lastBeat: '', updatedTurn: 37 },
      npcMemories: [{
        npcId: 'mirelle',
        npcName: 'Baroness Mirelle',
        disposition: 'neutral',
        facts: ['Flavour seed (Datasworn): Cowardly.'],
        lastSeenTurn: 37,
        location: 'Greyhollow Inn',
        met: true,
      }],
    } as GameState;
    const leak = 'Baroness Mirelle showed a clear tell: Flavour seed (Datasworn): Cowardly. The inn stayed quiet.';
    expect(writerDraftProblems(leak, draftCheck(state, 'Read Baroness Mirelle', 'Insight succeeded.')).join(' ')).toMatch(/memory|Flavour|Datasworn|tell/i);
    const sealed = sealPostWriterProse(state, leak, 'Read Baroness Mirelle').prose;
    expect(sealed).not.toMatch(/Flavour seed|Datasworn|Bible roster|showed a clear tell/i);
    expect(sealed).not.toMatch(/caught one clear observation|caught nothing new/i);
  });
});

describe('4 — travel, stacks, Constitution, and self-vouch stay honest', () => {
  it('travel resolves off-pad, arrival is fresh, and origin is not the destination', () => {
    const dest = 'Stone Doors of the Side Chapel';
    const start = {
      ...baseState('rpg', 'soak100n-travel'),
      currentLocation: 'Ash Hall',
      turn: 64,
      places: [{ id: 'ash', name: 'Ash Hall' }, { id: 'chapel', name: dest }],
      offeredPad: {
        turn: 64,
        choices: [`Travel toward ${dest}`],
        chips: [{ label: `Travel toward ${dest}`, actionId: `exit:${dest}:travel`, kind: 'exit', slotCategory: 'move' }],
      },
      log: [{ id: 'gm-64', turn: 64, role: 'gm', content: 'The hall stayed quiet while Jax waited by the ash door.', timestamp: 1 }],
    } as GameState;
    const travel = commitTravel(start, `Travel toward ${dest}`);
    expect(travel.state.currentLocation).toBe(dest);
    const cleared = { ...travel.state, offeredPad: null, turn: 65, circling: { stale: {}, lastProgressTurn: 65, prevPlace: 'Ash Hall', lastLocation: dest, movedTurn: 65 } } as GameState;
    expect(resolveActionIdFromState(cleared, `Travel toward ${dest}`)).toBe(`exit:${dest}:travel`);
    expect(resolveActionIdFromState(cleared, `exit:${dest}:travel`)).toBe(`exit:${dest}:travel`);
    const packet = buildCompletedEventPacket(cleared, `Travel toward ${dest}`, {
      typed: false,
      priorState: start,
      travel: { arrived: true, underway: false, outcome: 'arrived' },
    });
    expect(packet.actionId).toBe(`exit:${dest}:travel`);
    expect(checkPacketInvariants(cleared, packet)).toBeNull();

    const reprint = runWriterTurn({
      firstRaw: 'The hall stayed quiet while Jax waited by the ash door.',
      packet: { ...packet, alreadyShownStoryTurnId: 'gm-64' },
      check: draftCheck({ ...cleared, log: start.log }, `Travel toward ${dest}`, 'Arrived.'),
    });
    expect(reprint.prose).toMatch(/arrived at Stone Doors of the Side Chapel/i);
    expect(reprint.prose).not.toMatch(/hall stayed quiet while Jax waited/);

    const road = {
      ...baseState('litrpg', 'soak100n-origin'),
      currentLocation: 'On the road between places',
      previousLocationSheet: { name: 'Wind Scaffold' },
      circling: { stale: {}, lastProgressTurn: 24, prevPlace: 'Wind Scaffold', lastLocation: 'On the road between places', movedTurn: 24 },
      journey: { from: 'Wind Scaffold', to: 'Spire Coin Exchange', origin: 'Wind Scaffold', ground: 'road', terrain: 'road', legsTotal: 2, legsDone: 1, hoursPerLeg: 1, startedTurn: 24 },
      turn: 24,
    } as GameState;
    const leak = 'Jax set out from Spire Coin Exchange toward the Exchange. The road stayed open.';
    expect(proseReversesTravel(road, leak)).toBe(true);
    expect(sealPostWriterProse(road, leak, 'Travel toward Spire Coin Exchange').prose).not.toMatch(/set out from Spire Coin Exchange/);
  });

  it('the sheet keeps stack counts, Constitution spend lands, and the Baroness cannot vouch to herself', () => {
    const bag = {
      ...baseState('litrpg', 'soak100n-bag'),
      inventory: [{ id: 'draught', name: 'Minor Healing Draught', quantity: 3, rarity: 'Common' as const }],
    } as GameState;
    const sheet = buildFactSheet(bag, buildCompletedEventPacket(bag, 'Look around'), 'Look around');
    expect(sheet.gear.carrying.join(' ')).toMatch(/Minor Healing Draught x3/);
    const under = 'Jax checked the satchel and saw they only had one Minor Healing Draught. The stair stayed narrow.';
    expect(proseBreaksMechanicalTruth(bag, bag, under)).toBe(true);
    expect(sealPostWriterProse(bag, under, 'Look around').prose).not.toMatch(/only had one Minor Healing Draught/);

    const spend = baseState('litrpg', 'soak100n-con');
    const settled = settleStatPoints(spend, SPEND);
    expect(settled.settled).toBe(true);
    expect(settled.state.character.attributes.CON).toBe((spend.character.attributes.CON ?? 0) + 1);
    const leftover = settleStatPoints({ ...spend, activeEncounter: { name: 'Void-Touched Scavenger' } as GameState['activeEncounter'] }, SPEND);
    expect(leftover.settled).toBe(true);
    expect(leftover.state.character.attributes.CON).toBe((spend.character.attributes.CON ?? 0) + 1);

    const baroness = {
      ...baseState('dnd', 'soak100n-vouch'),
      currentLocation: 'Greyhollow Inn',
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Baroness Mirelle'], props: [], lastBeat: '', updatedTurn: 84 },
      npcMemories: [{ npcId: 'mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['The hall stays open after dusk.'], lastSeenTurn: 84, location: 'Greyhollow Inn', met: true }],
    } as GameState;
    const ask = 'Ask Baroness Mirelle to vouch for Jax with the Baroness';
    const self = 'Baroness Mirelle said, "I\'ll vouch for you." The inn stayed quiet.';
    expect(writerDraftProblems(self, draftCheck(baroness, ask)).join(' ')).toMatch(/voice|vouch|themselves/i);
    expect(sealPostWriterProse(baroness, self, ask).prose).not.toMatch(/I'll vouch for you/);
  });
});
