/**
 * Pass 41 — craft denials and non-craft turns stay clear, a coherent second draft
 * publishes, and a prepended ledger line keeps its own sentence. Offline only.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import { buildCompletedEventPacket, proseBreaksMechanicalTruth, proseInventsUngroundedCraft } from '../game/completedEventPacket';
import { proseClaimsUngroundedWork } from '../game/claimedWork';
import { composeSettledPage } from '../game/turnPrimaryEvent';
import { finalizeWriterPage, runWriterTurnWithFightRetry } from '../game/writerTurn';
import { parsePlayerIntent } from '../game/intentParser';
import { storyHasBody } from '../game/turnAsk';
import type { GameState } from '../game/types';

const LEAK = 'Keep only what the scene already established, nothing more.';

function rpgHall(turn: number): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, 'p41-rpg') as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    currentLocation: 'Ash Hall',
    turn,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [{ id: 'ash-hall', name: 'Ash Hall', description: 'A cold stone hall.', kind: 'town' }],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Rhea Fenwick'], props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: [
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
    ],
  } as GameState;
}

function litrpgRoad(turn: number): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, 'p41-lit') as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    currentLocation: 'Floor 1 Antechamber',
    turn,
    character: { ...base.character, name: 'Jax', level: 2 },
    inventory: [{ id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true }],
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    journey: { from: 'Floor 1 Antechamber', to: 'Spire Gate Plaza', origin: 'Floor 1 Antechamber', legsDone: 0, legsTotal: 3, underway: true },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: turn, weather: 'rain', indoor: false },
  } as unknown as GameState;
}

async function publishSecond(state: GameState, line: string, second: string): Promise<string> {
  const done = await runWriterTurnWithFightRetry({
    firstRaw: LEAK,
    packet: state.completedEvent!,
    check: {
      state,
      playerInput: line,
      intent: parsePlayerIntent(line, state),
      engineFact: state.completedEvent?.engineResult ?? line,
      previousGm: '',
    },
    rewrite: async () => second,
  });
  return done.prose;
}

describe('Pass 41 — craft denials, second drafts, and ledger breaks', () => {
  it('lets a fire denial and a travel arrival pass the craft check', () => {
    const hall = rpgHall(27);
    const line = 'I forge a simple iron nail.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const state = { ...hall, completedEvent: packet };
    const denial = 'Rhea Fenwick said, "You need fire for that, and there\'s none in this room." Jax set the unused iron down.';
    expect(proseClaimsUngroundedWork(state, line, denial)).toBe(false);
    expect(proseInventsUngroundedCraft(state, line, denial)).toBe(false);
    const page = finalizeWriterPage(state, denial, line);
    expect(page).toMatch(/there's none in this room/);
    expect(page).toMatch(/Jax set the unused iron down/);

    const narration = 'There was no fire hot enough for iron here, and no forge either. Rhea Fenwick shook her head.';
    expect(proseInventsUngroundedCraft(state, line, narration)).toBe(false);
    expect(finalizeWriterPage(state, narration, line)).toMatch(/no fire hot enough for iron here/);

    const road = litrpgRoad(54);
    const travel = 'Walk on';
    const travelPacket = buildCompletedEventPacket(road, travel, { typed: true });
    const travelState = { ...road, completedEvent: travelPacket };
    const thugs = 'Jax set out toward Spire Gate Plaza, blade at his side. Four thugs stepped out of the rain and blocked the road.';
    expect(proseClaimsUngroundedWork(travelState, travel, thugs)).toBe(false);
    expect(proseInventsUngroundedCraft(travelState, travel, thugs)).toBe(false);
    expect(proseBreaksMechanicalTruth(road, travelState, thugs)).toBe(false);
    const traveled = finalizeWriterPage(travelState, thugs, travel);
    expect(traveled).toMatch(/Four thugs stepped out of the rain/);
    expect(traveled).toMatch(/blocked the road/);
  });

  it('publishes a coherent second draft instead of a one-line receipt', async () => {
    const hall = rpgHall(34);
    const col = {
      ...hall,
      currentLocation: 'Greyhollow',
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Col Elder'], props: [], lastBeat: '', updatedTurn: 34 },
      npcMemories: [
        { npcId: 'col-elder', npcName: 'Col Elder', disposition: 'neutral', facts: [], lastSeenTurn: 34, location: 'Greyhollow', met: true },
      ],
    } as GameState;
    const ask = 'Ask Col Elder about the mill road';
    const askPacket = buildCompletedEventPacket(col, ask, { typed: true });
    const refusal = 'Col Elder said, "I will not walk that road with you. The carts can wait until the ford is clear." The square stayed quiet.';
    const refused = await publishSecond({ ...col, completedEvent: askPacket }, ask, refusal);
    expect(refused).toMatch(/I will not walk that road with you/);
    expect(refused).not.toMatch(/I am listening/);
    expect(refused.trim()).not.toBe('Col Elder said, "I am listening."');
    expect(storyHasBody(refused)).toBe(true);

    const road = litrpgRoad(54);
    const travel = 'Walk on';
    const travelPacket = buildCompletedEventPacket(road, travel, { typed: true });
    const thugs = 'Jax set out toward Spire Gate Plaza, blade at his side. Four thugs stepped out of the rain and blocked the road.';
    const arrived = await publishSecond({ ...road, completedEvent: travelPacket }, travel, thugs);
    expect(arrived).toMatch(/Four thugs stepped out of the rain/);
    expect(arrived.trim()).not.toBe('Jax set out toward Spire Gate Plaza.');
    expect(storyHasBody(arrived)).toBe(true);

    const call = 'Call out';
    const callPacket = buildCompletedEventPacket(road, call, { typed: true });
    const called = 'Jax called out into the rain. No one answered from the plaza road.';
    const shouted = await publishSecond({ ...road, completedEvent: callPacket }, call, called);
    expect(shouted).toMatch(/called out into the rain/);
    expect(shouted).toMatch(/No one answered/);
    expect(shouted.trim()).not.toBe('Jax called out.');
    expect(storyHasBody(shouted)).toBe(true);
  });

  it('ends a prepended ledger line and separates it from the writer scene', () => {
    const hall = rpgHall(26);
    const cue = 'Rhea Fenwick took your offer of help with: the mill road';
    const packet = buildCompletedEventPacket(hall, 'Offer to help Rhea Fenwick', { typed: true, questCues: [cue] });
    const writer = 'Rhea Fenwick said, "Then we start at the mill." The hall stayed quiet.';
    const page = composeSettledPage({
      ...hall,
      completedEvent: {
        ...packet,
        settledTurn: {
          ...packet.settledTurn!,
          pageSlots: [cue],
          required: [cue],
          fact: cue,
          speech: { ...packet.settledTurn!.speech!, answers: [] },
        },
      },
    }, writer);
    expect(page).toMatch(/the mill road\. Rhea Fenwick said/);
    expect(page).not.toMatch(/the mill road Rhea Fenwick/);
    expect(page).toMatch(/Then we start at the mill/);
  });
});
