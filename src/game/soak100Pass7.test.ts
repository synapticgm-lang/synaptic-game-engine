/**
 * 100-turn soak pass 7. Five remaining leaks from the straight-through 300-turn read of 4ecb49b1.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { buildCompletedEventPacket, formatWriterFacingEvent } from './completedEventPacket';
import { canHarvestAsNamedPerson } from './entityRegistry';
import { harvestNarrativePeople } from './narrativeHarvest';
import {
  recoverSilenceBesideQuotePage,
  sealPostWriterProse,
  writerDraftProblems,
  validateWriterDraft,
  finalizeWriterPage,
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

function talkState(who: string, others: string[] = []): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, `soak100g-talk-${who}`) as GameState;
  const present = [who, ...others];
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Ash Hall',
    turn: 6,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'present', noise: 'quiet', present, props: [], lastBeat: '', updatedTurn: 6 },
    npcMemories: present.map((name) => ({
      npcId: name.toLowerCase().replace(/\s+/g, '-'),
      npcName: name,
      disposition: 'neutral' as const,
      facts: [],
      lastSeenTurn: 6,
      location: 'Ash Hall',
      met: true,
    })),
  } as GameState;
}

function lookState(): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, 'soak100g-look') as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Market stalls',
    turn: 21,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: {
      crowd: 'present',
      noise: 'quiet',
      present: ['Hale Oakley'],
      props: [],
      lastBeat: '',
      updatedTurn: 21,
    },
    npcMemories: [{
      npcId: 'hale-oakley',
      npcName: 'Hale Oakley',
      disposition: 'neutral',
      facts: [],
      lastSeenTurn: 21,
      location: 'Market stalls',
      met: true,
    }],
  } as GameState;
}

describe('1 — stray @word leaks and a doubled surname never reach the page', () => {
  it('flags @Street and Oakley Oakley, then the sealed page strips both', () => {
    const state = lookState();
    const atStreet = 'Jax kept their eyes on the tall @Street. The stalls stayed quiet.';
    const atMilestone = 'By the @milestone, a stranger in a hooded cloak stood. The road stayed empty.';
    const doubled = "Hale Oakley Oakley's voice carried across the stalls. The gate stayed shut.";
    expect(writerDraftProblems(atStreet, draftCheck(state, 'Look around')).join(' ')).toMatch(/@|stray|token/i);
    expect(writerDraftProblems(atMilestone, draftCheck(state, 'Look around')).join(' ')).toMatch(/@|stray|token/i);
    expect(writerDraftProblems(doubled, draftCheck(state, 'Look around')).join(' ')).toMatch(/doubled|surname|echo|Oakley/i);
    const sealed = sealPostWriterProse(state, `${atStreet} ${doubled}`, 'Look around').prose;
    expect(sealed).toMatch(/tall Street/);
    expect(sealed).not.toContain('@Street');
    expect(sealed).not.toMatch(/Oakley Oakley/);
  });
});

describe('2 — a common noun is never harvested or accepted as a person', () => {
  it('Purses stays a stall good, not a speaker', () => {
    const state = lookState();
    const page = 'Purses tilted their head toward the stalls. Purses stood a little apart.';
    expect(canHarvestAsNamedPerson('Purses', 'cursed-keep', ['Hale Oakley'])).toBe(false);
    expect(writerDraftProblems(page, draftCheck(state, 'Look around')).join(' ')).toMatch(/common noun|Purses|person/i);
    const harvested = harvestNarrativePeople(state, page, 79);
    expect(harvested.people.map((n) => n.toLowerCase())).not.toContain('purses');
    expect((harvested.state.sceneFacts?.present ?? []).map((n) => n.toLowerCase())).not.toContain('purses');
    expect(canHarvestAsNamedPerson('Hale Oakley', 'cursed-keep', ['Hale Oakley'])).toBe(true);
  });
});

describe('3 — a repeated quote or near-duplicate sentence is caught', () => {
  it('the whole-list tail and the sliding-eyes reprint fail, and the sealed page drops the echo', () => {
    const state = talkState('Edda Marl');
    const quoteEcho = 'Edda Marl said, "As for trust, I trust Edda Marl. That\'s the whole list." As for trust, I trust Edda Marl. That\'s the whole list.';
    const eyesEcho = 'Faye turned, her eyes sliding past Jax toward the buildings. Faye\'s eyes slid past Jax toward the buildings.';
    expect(writerDraftProblems(quoteEcho, draftCheck(state, 'Talk to Edda Marl')).join(' ')).toMatch(/repeat|echo|duplicate/i);
    expect(writerDraftProblems(eyesEcho, draftCheck(state, 'Look around')).join(' ')).toMatch(/repeat|echo|duplicate/i);
    const sealedQuote = sealPostWriterProse(state, quoteEcho, 'Talk to Edda Marl').prose;
    const sealedEyes = sealPostWriterProse(state, eyesEcho, 'Look around').prose;
    expect((sealedQuote.match(/whole list/gi) ?? []).length).toBeLessThanOrEqual(1);
    expect(sealedQuote).toMatch(/do not know|no established|Edda Marl/i);
    expect((sealedEyes.match(/toward the buildings/gi) ?? []).length).toBeLessThanOrEqual(1);
  });
});

describe('4 — meta-game phrases fail the draft and the writer prompt forbids them', () => {
  it('the game showed, the game window, and the player cannot stand in the story', () => {
    const state = lookState();
    const showed = 'The game showed a red mark on the stall. Jax waited by the gate.';
    const window = 'A line crossed the game window and faded. The hall stayed quiet.';
    const player = 'The hammer strike the player meant to make did not land. Jax stepped back.';
    expect(writerDraftProblems(showed, draftCheck(state, 'Look around')).join(' ')).toMatch(/meta|game window|out-of-world|the player/i);
    expect(writerDraftProblems(window, draftCheck(state, 'Look around')).join(' ')).toMatch(/meta|game window|out-of-world/i);
    expect(writerDraftProblems(player, draftCheck(state, 'Look around')).join(' ')).toMatch(/meta|the player|out-of-world/i);
    const packet = buildCompletedEventPacket(state, 'Look around');
    const facing = formatWriterFacingEvent(packet);
    expect(facing).toMatch(/TURN RECORD/);
    expect(facing).not.toMatch(/game window/i);
  });
});

describe('5 — the addressed NPC must speak, and a landed answer cannot be denied', () => {
  it('Talk to Rhea needs Rhea\'s quote, a bystander cannot answer for Dara, and a denied answer is stripped', () => {
    const rhea = talkState('Rhea');
    const mute = 'Rhea looked at the floor before they finally said what was plainly unsaid only for a moment. The hall stayed quiet.';
    const rheaPacket = buildCompletedEventPacket(rhea, 'Talk to Rhea');
    expect(validateWriterDraft(mute, draftCheck({ ...rhea, completedEvent: rheaPacket }, 'Talk to Rhea')).map((issue) => issue.detail).join(' ')).toMatch(/answer|speak|silent|unsaid|quote/i);

    const dara = talkState('Dara', ['Rhea']);
    const bystander = 'Dara watched the door. Rhea said, "Answer her." The hall stayed quiet.';
    expect(writerDraftProblems(bystander, draftCheck(dara, 'Talk to Dara')).join(' ')).toMatch(/Dara|addressed|answer|speak/i);

    const heleda = talkState('Heleda');
    const denied = 'Heleda said, "The ford is watched." The answer did not come. Jax waited by the stall.';
    const heledaPacket = buildCompletedEventPacket(heleda, 'Talk to Heleda');
    expect(validateWriterDraft(denied, draftCheck({ ...heleda, completedEvent: heledaPacket }, 'Talk to Heleda')).some((issue) => issue.mandatory)).toBe(true);
    expect(recoverSilenceBesideQuotePage(denied)).toBe(denied);
    expect(finalizeWriterPage({ ...heleda, completedEvent: heledaPacket }, denied, 'Talk to Heleda')).toMatch(/Heleda/);
    expect(finalizeWriterPage({ ...heleda, completedEvent: heledaPacket }, denied, 'Talk to Heleda')).not.toMatch(/answer did not come/i);
    expect(finalizeWriterPage({ ...heleda, completedEvent: heledaPacket }, denied, 'Talk to Heleda')).toMatch(/ford is watched/i);
  });
});
