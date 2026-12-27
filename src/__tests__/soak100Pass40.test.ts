/**
 * Pass 40 — a coherent writer scene publishes, and writer self-talk stays off the page.
 * Offline only.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { finalizeWriterPage, runWriterTurnWithFightRetry } from '../game/writerTurn';
import { parsePlayerIntent } from '../game/intentParser';
import { storyHasBody } from '../game/turnAsk';
import type { GameState } from '../game/types';

function tabletop(turn: number): GameState {
  const s0 = createInitialState(undefined, 'dnd');
  const applied = applyTabletopSheet({
    ...s0,
    seed: 'p40-dnd',
    engineMode: 'dnd',
    turn,
    houseRules: { ...DEFAULT_HOUSE_RULES, choiceCountLimit: 3 },
  }, resolveSheet({
    classId: 'rogue',
    speciesId: 'halfling',
    backgroundId: 'criminal',
    method: 'point-buy',
    baseScores: { STR: 8, DEX: 15, CON: 14, INT: 10, WIS: 12, CHA: 10 },
    kitId: 'A',
    source: 'build',
  }));
  return {
    ...applied,
    companions: [],
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    firstFightGateDone: true,
    character: { ...applied.character, name: 'Jax' },
    currentLocation: 'Greyhollow Inn',
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hale Jessop'], props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: [
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
    ],
  } as GameState;
}

function rpg(turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, 'p40-rpg') as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: 'Greyhollow',
    turn,
    character: { ...base.character, name: 'Jax', hp: 24, maxHp: 24 },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Dara Hollin'], props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: [
      { npcId: 'dara-hollin', npcName: 'Dara Hollin', disposition: 'neutral', facts: ['Dara keeps the mill road.'], lastSeenTurn: turn, location: 'Greyhollow', met: true },
    ],
    ...over,
  } as GameState;
}

async function publish(state: GameState, line: string, writer: string): Promise<string> {
  const done = await runWriterTurnWithFightRetry({
    firstRaw: writer,
    packet: state.completedEvent!,
    check: {
      state,
      playerInput: line,
      intent: parsePlayerIntent(line, state),
      engineFact: state.completedEvent?.engineResult ?? line,
      previousGm: '',
    },
    rewrite: async () => '',
  });
  return done.prose;
}

describe('Pass 40 — valid writer scenes publish', () => {
  it('keeps an in-character refusal instead of the listening stub', async () => {
    const base = tabletop(34);
    const line = 'Persuade Hale Jessop';
    const writer = 'Hale Jessop said, "I will not do that today. Show me one thing that is true about the blight, and then we can talk." The inn stayed quiet.';
    const failed = {
      ...base,
      lastCheckResult: { label: 'Persuasion', d20s: [4], kept: 4, advState: 'normal' as const, mods: [], total: 6, dc: 12, outcome: 'failure' as const },
    } as GameState;
    const packet = buildCompletedEventPacket(failed, line, { typed: true, engineResult: 'Persuasion: 6 vs DC 12 — failure' });
    const page = await publish({ ...failed, completedEvent: packet }, line, writer);
    expect(page).toMatch(/I will not do that today/);
    expect(page).toMatch(/about the blight/);
    expect(page).not.toMatch(/I am listening/);
    expect(storyHasBody(page)).toBe(true);

    const asked = 'Ask Hale Jessop about the blight';
    const askPacket = buildCompletedEventPacket(base, asked, { typed: true });
    const askedPage = await publish({ ...base, completedEvent: askPacket }, asked, writer);
    expect(askedPage).toMatch(/I will not do that today/);
    expect(askedPage).not.toMatch(/I am listening/);
  });

  it('does not discard a finalized quest-offer scene for the bare ledger line', async () => {
    const state = rpg(60);
    const line = 'Offer to help Dara Hollin';
    const cue = 'Dara Hollin took your offer of help with: the mill road';
    const writer = 'Dara said, "Then it\'s a wager, plain and simple. Bring the carts through and I will count the help done." The square stayed busy around them.';
    const packet = buildCompletedEventPacket(state, line, { typed: true, questCues: [cue] });
    const sealedState = { ...state, completedEvent: packet };
    const sealed = finalizeWriterPage(sealedState, writer, line);
    expect(sealed).toMatch(/it's a wager, plain and simple/);
    const page = await publish(sealedState, line, writer);
    expect(page).toMatch(/it's a wager, plain and simple/);
    expect(page).toMatch(/Dara said/);
    expect(page.trim()).not.toBe(`${cue}.`);
    expect(storyHasBody(page)).toBe(true);
  });

  it('keeps an in-scene forge refusal instead of the bare receipt', async () => {
    const state = rpg(27, {
      currentLocation: 'Ash Hall',
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Rhea Fenwick'], props: [], lastBeat: '', updatedTurn: 27 },
      npcMemories: [
        { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: ['Rhea keeps the hall cold.'], lastSeenTurn: 27, location: 'Ash Hall', met: true },
      ],
    });
    const line = 'I forge a simple iron nail.';
    const writer = 'Rhea Fenwick said, "There is no forge in this hall. I cannot make a nail from cold iron." Jax set the unused iron down.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const page = await publish({ ...state, completedEvent: packet }, line, writer);
    expect(page).toMatch(/There is no forge in this hall/);
    expect(page).toMatch(/Jax set the unused iron down/);
    expect(page.trim()).not.toBe('No simple iron nail was forged. There is no forge here.');
    expect(storyHasBody(page)).toBe(true);
  });

  it('strips leaked writer instructions and self-talk before publish', async () => {
    const state = {
      ...tabletop(85),
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Ysolde Oakley', 'Zora Underhill', 'Heleda Thatch'], props: [], lastBeat: '', updatedTurn: 85 },
      npcMemories: [
        { npcId: 'ysolde', npcName: 'Ysolde Oakley', disposition: 'neutral', facts: [], lastSeenTurn: 85, location: 'Greyhollow Inn', met: true },
        { npcId: 'zora', npcName: 'Zora Underhill', disposition: 'neutral', facts: [], lastSeenTurn: 85, location: 'Greyhollow Inn', met: true },
      ],
    } as GameState;
    const line = 'Talk to Ysolde Oakley';
    const leaked = '\'Keep only what the scene already established, nothing more — I\'ll say the sword stayed in their hand...\' Ysolde Oakley said. The hall stayed quiet. I\'ll speak for Ysolde Oakley, Heleda Thatch.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const page = finalizeWriterPage({ ...state, completedEvent: packet }, leaked, line);
    expect(page).not.toMatch(/Keep only what the scene already established/i);
    expect(page).not.toMatch(/I'll speak for/i);
    expect(page).not.toMatch(/I'll say the sword stayed/i);

    const told = 'Zora Underhill said, "The ford is watched." I already told Zora Underhill? No.';
    const toldState = {
      ...state,
      sceneFacts: { ...state.sceneFacts!, present: ['Zora Underhill'] },
    } as GameState;
    const toldPacket = buildCompletedEventPacket(toldState, 'Talk to Zora Underhill', { typed: true });
    const toldSealed = { ...toldState, completedEvent: toldPacket };
    const toldPage = finalizeWriterPage(toldSealed, told, 'Talk to Zora Underhill');
    expect(toldPage).toMatch(/The ford is watched/);
    expect(toldPage).not.toMatch(/I already told Zora Underhill\? No/i);
    const publishedTold = await runWriterTurnWithFightRetry({
      firstRaw: told,
      packet: toldPacket,
      check: {
        state: toldSealed,
        playerInput: 'Talk to Zora Underhill',
        intent: parsePlayerIntent('Talk to Zora Underhill', toldSealed),
        engineFact: toldPacket.engineResult ?? 'Talk to Zora Underhill',
        previousGm: '',
      },
      rewrite: async () => 'Zora Underhill said, "The ford is watched."',
    });
    expect(publishedTold.prose).toMatch(/The ford is watched/);
    expect(publishedTold.prose).not.toMatch(/I already told Zora Underhill/i);
  });
});
